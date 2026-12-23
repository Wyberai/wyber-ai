// Couriery: dispatch. Priced bookings, a board by rider, a rider's own phone view,
// proof of delivery, failed attempts, and tracking the sender can follow.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS riders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, vehicle TEXT NOT NULL, capacity INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS runs(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, pickup TEXT NOT NULL, dropoff TEXT NOT NULL, contact TEXT NOT NULL, email TEXT NOT NULL, zones INTEGER NOT NULL, grams INTEGER NOT NULL, urgent INTEGER NOT NULL, price INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'booked', rider TEXT, due INTEGER NOT NULL, received TEXT, delivered INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, run INTEGER NOT NULL REFERENCES runs(n), what TEXT NOT NULL, at INTEGER NOT NULL);
`
export const price = ({ zones, grams, urgent }, s) => { const base = Number(s.base) + Number(s.perZone) * (zones - 1) + Number(s.perKg) * Math.max(0, Math.ceil(grams / 1000) - 2); return urgent ? Math.round(base * 1.5) : base }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'couriery', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3068), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Swiftline Couriers', currency: 'USD', base: '800', perZone: '400', perKg: '100' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, settings, notify } = common(app, { editable: ['company', 'currency', 'base', 'perZone', 'perKg'] })

  const job = (n) => { const x = get('SELECT * FROM runs WHERE n=?', Number(n)); must(x, 'Run not found', 404); return x }
  const rider = (r) => { const x = get('SELECT * FROM riders WHERE id=? AND active=1', String(r)); must(x, 'Choose a rider'); return x }
  const note = (n, what) => run('INSERT INTO events VALUES(?,?,?,?)', id(), n, what, now().getTime())
  const load = (rid, skip = 0) => get("SELECT COALESCE(SUM(grams),0) g FROM runs WHERE rider=? AND n<>? AND stage IN ('assigned','collected')", rid, skip).g
  const fields = (b) => ({ pickup: str(b.pickup, 'Collect from', 200), dropoff: str(b.dropoff, 'Deliver to', 200), contact: str(b.contact, 'Contact', 120), zones: int(b.zones, 'Zones', 1, 10), grams: int(b.grams, 'Weight in grams', 1, 100000), urgent: b.urgent ? 1 : 0 })
  const book = (b) => tx(() => {
    const f = fields(b), to = email(b.email), token = id() + id()
    const due = now().getTime() + (f.urgent ? 90 : 240) * 60000
    const cost = price(f, settings())
    const n = Number(run('INSERT INTO runs(token,pickup,dropoff,contact,email,zones,grams,urgent,price,due,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', token, f.pickup, f.dropoff, f.contact, to, f.zones, f.grams, f.urgent, cost, due, now().getTime()).lastInsertRowid)
    note(n, 'Booked'); notify(to, `Run ${n} booked`, `Track it: /?track=${token}`); emit('run.booked', { number: n, urgent: !!f.urgent })
    return { number: n, token, price: cost }
  })
  const assign = (n, rid, user) => tx(() => { const j = job(n); must(['booked', 'assigned'].includes(j.stage), 'Already collected', 409); const r = rider(rid); must(load(r.id, j.n) + j.grams <= r.capacity, `That is more than the ${r.vehicle.toLowerCase()} can carry`, 409); run("UPDATE runs SET rider=?, stage='assigned' WHERE n=?", r.id, j.n); note(j.n, `Assigned to ${r.name}`); audit(user.name, `run ${j.n} to ${r.name}`) })
  const unassign = (n) => { const j = job(n); must(j.stage === 'assigned', 'Not waiting with a rider', 409); run("UPDATE runs SET rider=NULL, stage='booked' WHERE n=?", j.n); note(j.n, 'Returned to the queue') }
  const collect = (n) => { const j = job(n); must(j.stage === 'assigned', 'Not waiting to be collected', 409); run("UPDATE runs SET stage='collected' WHERE n=?", j.n); note(j.n, 'Collected') }
  // Delivered needs the name of whoever took it.
  const deliver = (n, received) => tx(() => { const j = job(n); must(j.stage === 'collected', 'Collect it first', 409); const who = str(received, 'Who received it', 120); run("UPDATE runs SET stage='delivered', received=?, delivered=? WHERE n=?", who, now().getTime(), j.n); note(j.n, `Delivered to ${who}`); notify(j.email, `Run ${j.n} delivered`, `Received by ${who}.`); emit('run.delivered', { number: j.n }) })
  const fail = (n, reason) => tx(() => { const j = job(n); must(j.stage === 'collected', 'Not on board', 409); const why = str(reason, 'What happened', 300); note(j.n, 'Delivery failed: ' + why); notify(j.email, `Run ${j.n} could not be delivered`, why) })
  const cancel = (n) => { const j = job(n); must(['booked', 'assigned'].includes(j.stage), 'Already on its way', 409); run("UPDATE runs SET stage='cancelled' WHERE n=?", j.n); note(j.n, 'Cancelled') }
  const shape = (j) => ({ ...j, late: ['booked', 'assigned', 'collected'].includes(j.stage) && j.due < now().getTime(), riderName: j.rider ? get('SELECT name FROM riders WHERE id=?', j.rider)?.name : null })
  const board = () => ({ open: all("SELECT * FROM runs WHERE stage IN ('booked','assigned','collected') ORDER BY urgent DESC, due").map(shape), riders: all('SELECT * FROM riders WHERE active=1 ORDER BY name').map((r) => ({ ...r, load: load(r.id) })), done: all("SELECT * FROM runs WHERE stage IN ('delivered','cancelled') ORDER BY n DESC LIMIT 30").map(shape) })
  const takings = () => { const start = new Date(now()); start.setHours(0, 0, 0, 0); const x = get("SELECT COUNT(*) n, COALESCE(SUM(price),0) v, COALESCE(SUM(delivered<=due),0) ontime FROM runs WHERE stage='delivered' AND delivered>=?", start.getTime()); return { delivered: x.n, value: x.v, onTime: x.n ? Math.round(x.ontime / x.n * 100) : null } }

  route('GET', '/api/board', 'staff', () => ({ ...board(), today: takings() }))
  route('GET', '/api/runs/:n', 'staff', ({ params }) => { const j = job(params.n); return { ...shape(j), events: all('SELECT what, at FROM events WHERE run=? ORDER BY at, rowid', j.n) } })
  route('POST', '/api/runs', 'staff', ({ body }) => { const r = book(body); return { number: r.number, price: r.price } })
  route('POST', '/api/runs/:n/assign', 'staff', ({ params, body, user }) => assign(params.n, body.rider, user))
  route('POST', '/api/runs/:n/unassign', 'staff', ({ params }) => unassign(params.n))
  route('POST', '/api/runs/:n/cancel', 'staff', ({ params }) => cancel(params.n))
  route('POST', '/api/runs/:n/collect', 'staff', ({ params }) => collect(params.n))
  route('POST', '/api/runs/:n/deliver', 'staff', ({ params, body }) => deliver(params.n, body.received))
  route('POST', '/api/riders', 'owner', ({ body }) => { run('INSERT INTO riders(id,token,name,vehicle,capacity) VALUES(?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), str(body.vehicle, 'Vehicle', 40), int(body.capacity, 'Capacity in grams', 1000, 5000000)) })
  route('POST', '/api/riders/:id/remove', 'owner', ({ params, user }) => tx(() => { const r = rider(params.id); must(!load(r.id), 'They still have runs', 409); run('UPDATE riders SET active=0, token=? WHERE id=?', id() + id(), r.id); audit(user.name, `removed ${r.name}`) }))

  // A rider's link shows only their own runs.
  const byRider = (t) => { const r = get('SELECT * FROM riders WHERE token=? AND active=1', t); must(r, 'That link does not work', 404); return r }
  const mine = (r) => ({ name: r.name, runs: all("SELECT n, pickup, dropoff, contact, stage, urgent, due FROM runs WHERE rider=? AND stage IN ('assigned','collected') ORDER BY urgent DESC, due", r.id) })
  route('GET', '/api/public/rider/:token', 'anyone', ({ params }) => mine(byRider(params.token)))
  route('POST', '/api/public/rider/:token', 'anyone', ({ params, body, req }) => { limit('rider:' + req.socket.remoteAddress, 120); const r = byRider(params.token); const j = job(body.run); must(j.rider === r.id, 'Not your run', 404); if (body.action === 'collect') collect(j.n); else if (body.action === 'deliver') deliver(j.n, body.received); else { must(body.action === 'fail', 'Unknown action'); fail(j.n, body.reason) } return mine(r) })
  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), currency: setting('currency') }))
  route('POST', '/api/public/quote', 'anyone', ({ body }) => ({ price: price(fields({ pickup: 'x', dropoff: 'x', contact: 'x', ...body }), settings()) }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 5); const r = book(body); return { number: r.number, price: r.price, token: r.token } })
  route('GET', '/api/public/track/:token', 'anyone', ({ params }) => { const j = get('SELECT * FROM runs WHERE token=?', params.token); must(j, 'That link does not work', 404); return { company: setting('company'), number: j.n, stage: j.stage, dropoff: j.dropoff, due: j.due, received: j.received, events: all('SELECT what, at FROM events WHERE run=? ORDER BY at, rowid', j.n) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_runs', description: 'Runs not yet delivered, with rider and lateness', inputSchema: object({}), run: () => board().open.map((j) => ({ number: j.n, stage: j.stage, from: j.pickup, to: j.dropoff, rider: j.riderName, urgent: !!j.urgent, late: j.late })) },
    { name: 'today', description: 'Delivered today, value (cents) and on-time percentage', inputSchema: object({}), run: () => takings() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Couriery is running: http://localhost:${await build().listen()}`)
