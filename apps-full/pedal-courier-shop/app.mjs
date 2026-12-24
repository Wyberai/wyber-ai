// Pedal Courier Shop: send across town by bike. Zone pricing with weight and
// urgency, a surge when riders are stretched, riders with a phone page, a
// signed-for delivery by name, and a public tracking link.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS zones(name TEXT PRIMARY KEY, ring INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS riders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, cargo INTEGER NOT NULL DEFAULT 0, on_shift INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, from_zone TEXT NOT NULL, from_addr TEXT NOT NULL, to_zone TEXT NOT NULL, to_addr TEXT NOT NULL, to_name TEXT NOT NULL, kg INTEGER NOT NULL, speed TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, price INTEGER NOT NULL, surge INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', rider TEXT, due TEXT NOT NULL, picked TEXT, delivered TEXT, signed TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', billed INTEGER NOT NULL DEFAULT 0);
`
const SPEEDS = { standard: [240, 1], express: [90, 1.6], direct: [45, 2.4] }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pedal-courier-shop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3186), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Pedal Courier Shop', currency: 'USD', base: '600', perRing: '300', heavy: '400', surgePercent: '30', surgeAt: '3', paused: '0' })
      if (!all('SELECT 1 FROM zones').length) for (const [n, r] of [['Centre', 0], ['Docks', 1], ['Market', 1], ['University', 2], ['Hillside', 3]]) run('INSERT INTO zones VALUES(?,?)', n, r)
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM riders').length) for (const [n, c] of [['Iris', 0], ['Tomo', 1], ['Bel', 0]]) run('INSERT INTO riders(id,token,name,cargo,on_shift) VALUES(?,?,?,?,1)', id(), id() + id(), n, c)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'base', 'perRing', 'heavy', 'surgePercent', 'surgeAt', 'paused'] })
  const today = () => isoDay(now())
  const live = () => get("SELECT COUNT(*) n FROM runs WHERE state IN ('waiting','assigned','carried')").n
  const shift = () => get('SELECT COUNT(*) n FROM riders WHERE on_shift=1').n
  const stage = () => (setting('paused') === '1' || !shift() ? 'paused' : live() >= shift() * Number(setting('surgeAt')) ? 'surge' : 'available')
  const zone = (n) => { const z = get('SELECT * FROM zones WHERE name=?', String(n)); must(z, 'We do not cover that zone'); return z }
  const quote = (b) => { const a = zone(b.from_zone), z = zone(b.to_zone), kg = int(b.kg, 'Weight kg', 1, 60), speed = SPEEDS[b.speed]; must(speed, 'Pick a speed'); const surge = stage() === 'surge' ? Number(setting('surgePercent')) : 0; const rings = Math.abs(a.ring - z.ring) + (a.name === z.name ? 0 : 1); const price = Math.round((Number(setting('base')) + rings * Number(setting('perRing')) + (kg > 8 ? Number(setting('heavy')) : 0)) * speed[1] * (1 + surge / 100)); return { price, surge, kg, speed: b.speed, mins: speed[0], cargo: kg > 8 } }

  const send = (b) => tx(() => { must(stage() !== 'paused', 'We are not taking runs right now', 409); const q = quote(b); must(b.price === undefined || Number(b.price) >= q.price, 'The price has changed: check the new quote', 409); const n = get('SELECT COUNT(*) n FROM runs').n, ref = 'PC' + (1001 + n), token = id() + id(), to = email(b.email), due = new Date(now().getTime() + q.mins * 60000).toISOString(); run('INSERT INTO runs(id,token,ref,from_zone,from_addr,to_zone,to_addr,to_name,kg,speed,name,email,price,surge,due,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, b.from_zone, str(b.from_addr, 'Pick-up address', 120), b.to_zone, str(b.to_addr, 'Drop-off address', 120), str(b.to_name, 'Who receives it', 60), q.kg, q.speed, str(b.name, 'Your name', 60), to, q.price, q.surge, due, text(b.note, 200)); notify(to, `${ref} booked`, `Track it: /?track=${token}`); emit('run.booked', { ref, price: q.price }); return { token, ref, price: q.price } })
  const one = (rid) => { const r = get('SELECT * FROM runs WHERE id=?', String(rid)); must(r, 'Run not found', 404); return r }
  const rider = (rid) => { const r = get('SELECT * FROM riders WHERE id=?', String(rid)); must(r, 'Rider not found', 404); return r }
  const assign = (rid, b, user) => tx(() => { const x = one(rid), r = rider(b.rider); must(['waiting', 'assigned'].includes(x.state), 'It is already on a bike', 409); must(r.on_shift, `${r.name} is off shift`, 409); must(x.kg <= 8 || r.cargo, 'That needs a cargo bike', 409); run("UPDATE runs SET rider=?, state='assigned' WHERE id=?", r.id, x.id); audit(user.name, `${x.ref} to ${r.name}`) })
  const step = (r, b) => tx(() => { const x = one(b.run); must(x.rider === r.id, 'Not your run', 404); if (b.action === 'pick') { must(x.state === 'assigned', 'Nothing to pick up', 409); run("UPDATE runs SET state='carried', picked=? WHERE id=?", now().toISOString(), x.id); notify(x.email, `${x.ref} is on the bike`, `/?track=${x.token}`) } else if (b.action === 'deliver') { must(x.state === 'carried', 'Pick it up first', 409); const signed = str(b.signed, 'Who signed for it', 60); run("UPDATE runs SET state='delivered', delivered=?, signed=? WHERE id=?", now().toISOString(), signed, x.id); notify(x.email, `${x.ref} delivered`, `Signed for by ${signed}.`); emit('run.delivered', { ref: x.ref }) } else { must(b.action === 'fail' && ['assigned', 'carried'].includes(x.state), 'Unknown action', 409); run("UPDATE runs SET state='failed', note=? WHERE id=?", str(b.why, 'Why', 200), x.id); notify(x.email, `${x.ref} could not be delivered`, b.why) } })
  const late = (r) => !['delivered', 'cancelled', 'failed'].includes(r.state) && r.due < now().toISOString()

  route('GET', '/api/dispatch', 'staff', () => ({ currency: setting('currency'), stage: stage(), runs: all("SELECT * FROM runs ORDER BY state NOT IN ('waiting','assigned','carried'), due LIMIT 200").map(({ token, ...r }) => ({ ...r, late: late(r) })), riders: all('SELECT * FROM riders ORDER BY name').map((r) => ({ ...r, carrying: get("SELECT COUNT(*) n FROM runs WHERE rider=? AND state IN ('assigned','carried')", r.id).n, done: get("SELECT COUNT(*) n FROM runs WHERE rider=? AND state='delivered' AND delivered>=?", r.id, today()).n })), zones: all('SELECT * FROM zones ORDER BY ring, name'), unbilled: get("SELECT COALESCE(SUM(price),0) n FROM runs WHERE state='delivered' AND billed=0").n }))
  route('POST', '/api/runs/:id/assign', 'staff', ({ params, body, user }) => assign(params.id, body, user))
  route('POST', '/api/runs/:id/billed', 'staff', ({ params, user }) => { must(run("UPDATE runs SET billed=1 WHERE id=? AND state='delivered' AND billed=0", params.id).changes, 'Nothing to bill', 409); audit(user.name, 'run billed') })
  route('POST', '/api/riders/:id/shift', 'staff', ({ params, body }) => { const r = rider(params.id); run('UPDATE riders SET on_shift=? WHERE id=?', body.on ? 1 : 0, r.id); if (!body.on) run("UPDATE runs SET rider=NULL, state='waiting' WHERE rider=? AND state='assigned'", r.id) })
  route('POST', '/api/riders', 'owner', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM riders WHERE name=?', name), 'Already a rider', 409); run('INSERT INTO riders(id,token,name,cargo,on_shift) VALUES(?,?,?,?,1)', id(), id() + id(), name, body.cargo ? 1 : 0) })
  route('POST', '/api/zones', 'owner', ({ body }) => { run('INSERT INTO zones VALUES(?,?) ON CONFLICT(name) DO UPDATE SET ring=excluded.ring', str(body.name, 'Zone', 30), int(body.ring, 'Ring', 0, 10)) })

  route('GET', '/api/public/info', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), stage: stage(), zones: all('SELECT name FROM zones ORDER BY ring, name').map((z) => z.name), speeds: Object.fromEntries(Object.entries(SPEEDS).map(([k, v]) => [k, v[0]])) }))
  route('POST', '/api/public/quote', 'anyone', ({ body, req }) => { limit('bikeq:' + req.socket.remoteAddress, 60); return { ...quote(body), stage: stage() } })
  route('POST', '/api/public/send', 'anyone', ({ body, req }) => { limit('bike:' + req.socket.remoteAddress, 10); return send(body) })
  const byToken = (t) => { const r = get('SELECT * FROM runs WHERE token=?', t); must(r, 'Run not found', 404); return r }
  const view = (r) => ({ company: setting('company'), currency: setting('currency'), ref: r.ref, state: r.state, from: r.from_zone, to: r.to_zone, to_name: r.to_name, speed: r.speed, price: r.price, due: r.due, delivered: r.delivered, signed: r.signed, rider: r.rider ? get('SELECT name FROM riders WHERE id=?', r.rider)?.name : null, late: late(r), reason: r.state === 'failed' ? r.note : '' })
  route('GET', '/api/public/track/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/track/:token/cancel', 'anyone', ({ params }) => { const r = byToken(params.token); must(['waiting', 'assigned'].includes(r.state), 'It has been picked up', 409); run("UPDATE runs SET state='cancelled', rider=NULL WHERE id=?", r.id); audit('customer', `${r.ref} cancelled`); return view(byToken(params.token)) })
  const riding = (t) => { const r = get('SELECT * FROM riders WHERE token=?', t); must(r, 'That link does not work', 404); return r }
  const bag = (r) => ({ company: setting('company'), name: r.name, runs: all("SELECT id, ref, state, from_addr, from_zone, to_addr, to_zone, to_name, kg, due, note FROM runs WHERE rider=? AND state IN ('assigned','carried') ORDER BY due", r.id) })
  route('GET', '/api/public/rider/:token', 'anyone', ({ params }) => bag(riding(params.token)))
  route('POST', '/api/public/rider/:token', 'anyone', ({ params, body, req }) => { limit('rider:' + req.socket.remoteAddress, 60); step(riding(params.token), body); return bag(riding(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'quote', description: 'Price a bike delivery between two zones', inputSchema: object({ from_zone: { type: 'string' }, to_zone: { type: 'string' }, kg: { type: 'number' }, speed: { type: 'string' } }, ['from_zone', 'to_zone', 'kg', 'speed']), run: (a) => ({ ...quote(a), stage: stage() }) },
    { name: 'late_runs', description: 'Deliveries past their promised time', inputSchema: object({}), run: () => all("SELECT ref, state, due, from_zone, to_zone FROM runs WHERE state IN ('waiting','assigned','carried') AND due<?", now().toISOString()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pedal Courier Shop is running: http://localhost:${await build().listen()}`)
