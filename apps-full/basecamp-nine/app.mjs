// Basecamp Nine: expedition operator. Trips with places and a minimum to run,
// deposits, permits and waivers per client, a kit list and kit issued and back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, name TEXT NOT NULL, start TEXT NOT NULL, days INTEGER NOT NULL, places INTEGER NOT NULL, minimum INTEGER NOT NULL, price INTEGER NOT NULL, deposit INTEGER NOT NULL, permits TEXT NOT NULL, kit TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'selling');
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, trip TEXT NOT NULL REFERENCES trips(id), name TEXT NOT NULL, email TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', waiver TEXT, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'held', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS permits(client TEXT NOT NULL REFERENCES clients(id), name TEXT NOT NULL, ref TEXT NOT NULL, expires TEXT NOT NULL, PRIMARY KEY(client, name));
CREATE TABLE IF NOT EXISTS gear(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, owned INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS issued(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id), gear TEXT NOT NULL REFERENCES gear(id), out TEXT NOT NULL, back TEXT, condition TEXT NOT NULL DEFAULT '');
`
const list = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'basecamp-nine', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3064), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Basecamp Nine', currency: 'USD', waiver: 'I understand that mountain travel carries real risk, that I have declared anything a guide should know, and that I will follow instructions on the hill.' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'waiver'] })
  const today = () => isoDay(now())

  const trip = (t) => { const x = get('SELECT * FROM trips WHERE id=?', String(t)); must(x, 'Trip not found', 404); return { ...x, permits: JSON.parse(x.permits), kit: JSON.parse(x.kit), end: addDays(x.start, x.days - 1) } }
  const client = (c) => { const x = get('SELECT * FROM clients WHERE id=?', String(c)); must(x, 'Client not found', 404); return x }
  const taken = (tid) => get("SELECT COUNT(*) n FROM clients WHERE trip=? AND state<>'cancelled'", tid).n
  // What stands between a client and setting off.
  const missing = (c, t) => {
    const out = []
    if (!c.waiver) out.push('waiver not signed')
    if (!c.contact) out.push('no emergency contact')
    if (c.paid < t.price) out.push('balance unpaid')
    for (const p of t.permits) { const have = get('SELECT expires FROM permits WHERE client=? AND name=?', c.id, p); if (!have) out.push(`no ${p}`); else if (have.expires < t.end) out.push(`${p} expires too soon`) }
    return out
  }
  const people = (t) => all("SELECT * FROM clients WHERE trip=? AND state<>'cancelled' ORDER BY created, rowid", t.id).map((c) => ({ ...c, missing: missing(c, t), permits: all('SELECT name, ref, expires FROM permits WHERE client=?', c.id), kit: all('SELECT i.id, g.name, i.out, i.back, i.condition FROM issued i JOIN gear g ON g.id=i.gear WHERE client=? ORDER BY g.name', c.id) }))
  const shape = (t) => { const p = people(t); const n = p.filter((c) => c.state === 'confirmed').length; return { ...t, taken: p.length, confirmed: n, needed: Math.max(0, t.minimum - n), ready: p.filter((c) => !c.missing.length).length, income: p.reduce((a, c) => a + c.paid, 0) } }
  const trips = () => all('SELECT id FROM trips ORDER BY start').map((x) => shape(trip(x.id)))
  const settle = (tid) => { const t = trip(tid); if (t.stage === 'selling' && get("SELECT COUNT(*) n FROM clients WHERE trip=? AND state='confirmed'", tid).n >= t.minimum) { run("UPDATE trips SET stage='guaranteed' WHERE id=?", tid); emit('trip.guaranteed', { trip: t.name }); for (const c of all("SELECT email, token FROM clients WHERE trip=? AND state<>'cancelled'", tid)) notify(c.email, `${t.name} is going ahead`, `Get ready: /?me=${c.token}`) } }
  const join_ = (tid, b) => tx(() => {
    const t = trip(tid)
    must(['selling', 'guaranteed'].includes(t.stage) && t.start > today(), 'This trip is not taking bookings', 409)
    must(taken(t.id) < t.places, 'The trip is full', 409)
    const to = email(b.email), name = str(b.name, 'Name', 120)
    must(!get("SELECT 1 FROM clients WHERE trip=? AND email=? AND name=? AND state<>'cancelled'", t.id, to, name), 'Already booked on this trip', 409)
    const cid = id(), token = id() + id()
    run('INSERT INTO clients(id,token,trip,name,email,created) VALUES(?,?,?,?,?,?)', cid, token, t.id, name, to, now().getTime())
    notify(to, `Your place on ${t.name}`, `Pay the deposit to confirm it: /?me=${token}`)
    return { id: cid, token }
  })
  const pay = (cid, amount, user) => tx(() => { const c = client(cid), t = trip(c.trip); must(c.state !== 'cancelled', 'They cancelled', 409); const n = int(amount, 'Amount', 1, 1e10); must(c.paid + n <= t.price, 'That is more than is owed', 409); run('UPDATE clients SET paid=?, state=? WHERE id=?', c.paid + n, c.paid + n >= t.deposit ? 'confirmed' : c.state, c.id); audit(user.name, `received ${(n / 100).toFixed(2)} from ${c.name}`); settle(t.id) })
  const stage = (tid, to, user) => tx(() => {
    const t = trip(tid)
    if (to === 'returned') { must(t.stage === 'guaranteed' && t.end <= today(), 'The trip has not finished', 409); const out = get('SELECT COUNT(*) n FROM issued i JOIN clients c ON c.id=i.client WHERE c.trip=? AND i.back IS NULL', t.id).n; must(!out, `${out} item(s) of kit are still out`, 409) }
    else { must(to === 'cancelled' && ['selling', 'guaranteed'].includes(t.stage), 'Cannot change to that', 409); for (const c of all("SELECT email FROM clients WHERE trip=? AND state<>'cancelled'", t.id)) notify(c.email, `${t.name} is cancelled`, 'We will be in touch about your money.') }
    run('UPDATE trips SET stage=? WHERE id=?', to, t.id); audit(user.name, `${t.name}: ${to}`)
  })
  const issue = (cid, gid) => tx(() => { const c = client(cid); must(c.state === 'confirmed', 'Confirm their place first', 409); const g = get('SELECT * FROM gear WHERE id=?', String(gid)); must(g, 'Kit not found', 404); must(get('SELECT COUNT(*) n FROM issued WHERE gear=? AND back IS NULL', g.id).n < g.owned, `No ${g.name} left in the store`, 409); run('INSERT INTO issued(id,client,gear,out) VALUES(?,?,?,?)', id(), c.id, g.id, today()) })

  route('GET', '/api/trips', 'staff', trips)
  route('GET', '/api/trips/:id', 'staff', ({ params }) => { const t = trip(params.id); return { ...shape(t), clients: people(t), gear: all('SELECT g.*, g.owned-(SELECT COUNT(*) FROM issued WHERE gear=g.id AND back IS NULL) free FROM gear g ORDER BY name') } })
  route('POST', '/api/trips', 'owner', ({ body }) => { const start = day(body.start); must(start > today(), 'Choose a future date'); const places = int(body.places, 'Places', 1, 200), minimum = int(body.minimum, 'Minimum to run', 1, 200), price = int(body.price, 'Price', 0, 1e10), deposit = int(body.deposit, 'Deposit', 0, 1e10); must(minimum <= places, 'The minimum exceeds the places'); must(deposit <= price, 'The deposit exceeds the price'); const tid = id(); run('INSERT INTO trips(id,name,start,days,places,minimum,price,deposit,permits,kit) VALUES(?,?,?,?,?,?,?,?,?,?)', tid, str(body.name, 'Name', 120), start, int(body.days, 'Days', 1, 120), places, minimum, price, deposit, JSON.stringify(list(body.permits)), JSON.stringify(list(body.kit))); return { id: tid } })
  route('POST', '/api/trips/:id/clients', 'staff', ({ params, body }) => ({ id: join_(params.id, body).id }))
  route('POST', '/api/trips/:id/stage', 'owner', ({ params, body, user }) => stage(params.id, body.stage, user))
  route('POST', '/api/clients/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/clients/:id/permit', 'staff', ({ params, body }) => { const c = client(params.id); must(trip(c.trip).permits.includes(body.name), 'That permit is not needed for this trip'); run('INSERT INTO permits VALUES(?,?,?,?) ON CONFLICT(client,name) DO UPDATE SET ref=excluded.ref, expires=excluded.expires', c.id, body.name, str(body.ref, 'Reference', 60), day(body.expires)) })
  route('POST', '/api/clients/:id/cancel', 'staff', ({ params, user }) => tx(() => { const c = client(params.id); must(c.state !== 'cancelled', 'Already cancelled', 409); must(!get('SELECT 1 FROM issued WHERE client=? AND back IS NULL', c.id), 'Take their kit back first', 409); run("UPDATE clients SET state='cancelled' WHERE id=?", c.id); audit(user.name, `${c.name} cancelled`) }))
  route('POST', '/api/clients/:id/kit', 'staff', ({ params, body }) => issue(params.id, body.gearId))
  route('POST', '/api/kit/:id/back', 'staff', ({ params, body }) => { const r = run('UPDATE issued SET back=?, condition=? WHERE id=? AND back IS NULL', today(), str(body.condition, 'Condition', 200), params.id); must(r.changes, 'Nothing to return', 409) })
  route('POST', '/api/gear', 'owner', ({ body }) => { run('INSERT INTO gear VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET owned=excluded.owned', id(), str(body.name, 'Item', 80), int(body.owned, 'Number owned', 0, 10000)) })

  route('GET', '/api/public/trips', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), trips: trips().filter((t) => ['selling', 'guaranteed'].includes(t.stage) && t.start > today()).map((t) => ({ id: t.id, name: t.name, start: t.start, days: t.days, price: t.price, deposit: t.deposit, left: t.places - t.taken, stage: t.stage, needed: t.needed })) }))
  route('POST', '/api/public/trips/:id/book', 'anyone', ({ params, body, req }) => { limit('book:' + req.socket.remoteAddress, 5); join_(params.id, body); return { ok: true } })
  const byToken = (t) => { const c = get('SELECT * FROM clients WHERE token=?', t); must(c, 'That link does not work', 404); return c }
  const mine = (c) => { const t = trip(c.trip); return { company: setting('company'), currency: setting('currency'), waiverText: setting('waiver'), name: c.name, state: c.state, trip: t.name, start: t.start, days: t.days, stage: t.stage, price: t.price, deposit: t.deposit, paid: c.paid, contact: c.contact, waiver: c.waiver, missing: missing(c, t), permits: t.permits, kit: t.kit } }
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const c = byToken(params.token); must(c.state !== 'cancelled', 'This booking was cancelled', 409); const contact = str(body.contact, 'Emergency contact', 200); run('UPDATE clients SET contact=? WHERE id=?', contact, c.id); if (body.signature) { must(!c.waiver, 'Already signed', 409); run('UPDATE clients SET waiver=? WHERE id=?', `${str(body.signature, 'Your name', 120)} · ${today()}`, c.id) } return mine(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'trips', description: 'Trips with places taken, confirmed and ready to go', inputSchema: object({}), run: () => trips() },
    { name: 'readiness', description: 'Each client on a trip and what is still missing', inputSchema: object({ tripId: s }, ['tripId']), run: (a) => people(trip(a.tripId)).map((c) => ({ name: c.name, state: c.state, missing: c.missing })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Basecamp Nine is running: http://localhost:${await build().listen()}`)
