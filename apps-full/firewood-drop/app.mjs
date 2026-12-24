// Firewood Drop: seasoned logs, stacked for you. Wood is kept in batches with a
// moisture reading; only batches dry enough can be sold, stock is per batch,
// delivery days have a truck capacity by zone, and drops are signed off.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS woods(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY, wood TEXT NOT NULL, code TEXT UNIQUE NOT NULL, split TEXT NOT NULL, loads INTEGER NOT NULL, moisture REAL, tested TEXT);
CREATE TABLE IF NOT EXISTS zones(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, weekday INTEGER NOT NULL, fee INTEGER NOT NULL, capacity INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, batch TEXT NOT NULL, loads INTEGER NOT NULL, zone TEXT NOT NULL, date TEXT NOT NULL, stack INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, where_to TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', paid TEXT, signed TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'firewood-drop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3159), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { yard: 'Firewood Drop', currency: 'USD', maxMoisture: '20', stackFee: '2500' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM woods').length) {
        const woods = [['Oak', 'Slow and hot', 14500, 'OAK-25', 12, 17.5], ['Ash', 'Easy to light, burns clean', 13000, 'ASH-25', 8, 18], ['Birch', 'Bright flame', 11500, 'BIR-26', 10, 27]]
        for (const [n, a, p, code, loads, m] of woods) { const wid = id(); run('INSERT INTO woods VALUES(?,?,?,?)', wid, n, a, p); run('INSERT INTO batches VALUES(?,?,?,?,?,?,?)', id(), wid, code, '2026-05-01', loads, m, '2026-12-01') }
        for (const [n, w, f, c] of [['Valley', 2, 1000, 6], ['Hilltops', 5, 2000, 4]]) run('INSERT INTO zones VALUES(?,?,?,?,?)', id(), n, w, f, c)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['yard', 'currency', 'maxMoisture', 'stackFee'] })
  const today = () => isoDay(now())
  const max = () => Number(setting('maxMoisture'))
  // Only wood with a reading at or under the limit counts as ready to burn.
  const stage = (b) => (b.loads <= 0 ? 'sold out' : b.moisture === null || b.moisture > max() ? 'drying' : 'in yard')
  const batches = () => all('SELECT b.*, w.name wood FROM batches b JOIN woods w ON w.id=b.wood ORDER BY w.name, b.split').map((b) => ({ ...b, stage: stage(b) }))
  const ready = (woodId) => all('SELECT * FROM batches WHERE wood=? AND loads>0 AND moisture<=? ORDER BY split', woodId, max())
  const booked = (zone, date) => get("SELECT COALESCE(SUM(loads),0) n FROM orders WHERE zone=? AND date=? AND state<>'cancelled'", zone, date).n
  const dates = (z) => { const out = []; for (let i = 2; i <= 42 && out.length < 5; i++) { const d = addDays(today(), i); if (new Date(d + 'T12:00:00Z').getUTCDay() === z.weekday) out.push({ date: d, left: Math.max(0, z.capacity - booked(z.id, d)) }) } return out }

  const order = (b) => tx(() => { const w = get('SELECT * FROM woods WHERE id=?', String(b.wood)); must(w, 'Wood not found', 404); const z = get('SELECT * FROM zones WHERE id=?', String(b.zone)); must(z, 'We do not deliver there', 404); const loads = int(b.loads, 'Loads', 1, 6); const slot = dates(z).find((d) => d.date === b.date); must(slot, 'Choose one of our delivery days', 409); must(slot.left >= loads, slot.left ? `Only ${slot.left} load(s) of room on the truck that day` : 'The truck is full that day', 409); const batch = ready(w.id).find((x) => x.loads >= loads); must(batch, `Not enough seasoned ${w.name} in one batch for that`, 409); const stack = b.stack ? 1 : 0, total = loads * w.price + z.fee + (stack ? loads * Number(setting('stackFee')) : 0); const token = id() + id(), ref = 'FD' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('UPDATE batches SET loads=loads-? WHERE id=?', loads, batch.id); run('INSERT INTO orders(id,token,ref,batch,loads,zone,date,stack,name,email,phone,address,where_to,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, batch.id, loads, z.id, slot.date, stack, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), text(b.where_to, 200), total); notify(to, `${ref}: ${w.name} on ${slot.date}`, `/?order=${token}`); emit('order.placed', { ref, date: slot.date }); return { token, ref, total } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const info = (o) => { const b = get('SELECT b.*, w.name wood FROM batches b JOIN woods w ON w.id=b.wood WHERE b.id=?', o.batch); return { wood: b.wood, batch: b.code, moisture: b.moisture, zone_name: get('SELECT name FROM zones WHERE id=?', o.zone).name } }
  const deliver = (oid, b, user) => tx(() => { const o = one(oid); must(o.state === 'ordered', `It is ${o.state}`, 409); must(o.date <= today(), 'Not due yet', 409); const signed = str(b.signed, 'Who took delivery (or "left as asked")', 80); run("UPDATE orders SET state='delivered', signed=?, paid=COALESCE(paid, ?) WHERE id=?", signed, b.paid ? today() : null, o.id); audit(user.name, `${o.ref} delivered`); emit('order.delivered', { ref: o.ref }) })
  const cancel = (o, who) => tx(() => { must(o.state === 'ordered', `It is ${o.state}`, 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); run('UPDATE batches SET loads=loads+? WHERE id=?', o.loads, o.batch); notify(o.email, `${o.ref} cancelled`, 'Your wood has gone back to the yard.'); audit(who, `${o.ref} cancelled`) })

  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), maxMoisture: max(), woods: all('SELECT * FROM woods ORDER BY name'), batches: batches(), zones: all('SELECT * FROM zones ORDER BY weekday').map((z) => ({ ...z, dates: dates(z) })), orders: all("SELECT * FROM orders WHERE state='ordered' OR date>=? ORDER BY state<>'ordered', date, zone", addDays(today(), -14)).map(({ token, ...o }) => ({ ...o, ...info(o) })) }))
  route('POST', '/api/orders/:id/delivered', 'staff', ({ params, body, user }) => deliver(params.id, body, user))
  route('POST', '/api/orders/:id/paid', 'staff', ({ params, user }) => { const o = one(params.id); must(!o.paid && o.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id); audit(user.name, `${o.ref} paid`) })
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => cancel(one(params.id), user.name))
  route('POST', '/api/batches/:id/test', 'staff', ({ params, body, user }) => { const m = Number(body.moisture); must(Number.isFinite(m) && m > 0 && m < 100, 'Moisture as a percentage'); const r = run('UPDATE batches SET moisture=?, tested=? WHERE id=?', Math.round(m * 10) / 10, today(), params.id); must(r.changes, 'Batch not found', 404); audit(user.name, `moisture ${m}%`) })
  route('POST', '/api/batches', 'staff', ({ body }) => { must(get('SELECT 1 FROM woods WHERE id=?', String(body.wood)), 'Wood not found', 404); const code = str(body.code, 'Batch code', 20).toUpperCase(); must(!get('SELECT 1 FROM batches WHERE code=?', code), 'That code is used', 409); run('INSERT INTO batches(id,wood,code,split,loads) VALUES(?,?,?,?,?)', id(), String(body.wood), code, day(body.split, 'Split on'), int(body.loads, 'Loads', 1, 1000)) })
  route('POST', '/api/woods', 'owner', ({ body }) => { run('INSERT INTO woods VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price', id(), str(body.name, 'Wood', 40), str(body.about, 'About', 160), int(body.price, 'Price a load', 0, 1e7)) })
  route('POST', '/api/zones', 'owner', ({ body }) => { run('INSERT INTO zones VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET weekday=excluded.weekday, fee=excluded.fee, capacity=excluded.capacity', id(), str(body.name, 'Zone', 40), int(body.weekday, 'Weekday', 0, 6), int(body.fee, 'Delivery fee', 0, 1e6), int(body.capacity, 'Loads a day', 1, 100)) })

  route('GET', '/api/public/wood', 'anyone', () => ({ yard: setting('yard'), currency: setting('currency'), maxMoisture: max(), stackFee: Number(setting('stackFee')), woods: all('SELECT * FROM woods ORDER BY price').map((w) => { const r = ready(w.id); const any = get('SELECT COALESCE(SUM(loads),0) n FROM batches WHERE wood=?', w.id).n; return { ...w, stage: r.length ? 'in yard' : any ? 'drying' : 'sold out', most: Math.min(6, Math.max(0, ...r.map((x) => x.loads))), moisture: r[0]?.moisture ?? null, tested: r[0]?.tested ?? null } }), zones: all('SELECT * FROM zones ORDER BY weekday').map((z) => ({ id: z.id, name: z.name, fee: z.fee, dates: dates(z) })) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('wood:' + req.socket.remoteAddress, 8); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => { const i = info(o); return { yard: setting('yard'), currency: setting('currency'), ref: o.ref, wood: i.wood, batch: i.batch, moisture: i.moisture, loads: o.loads, date: o.date, state: o.state, total: o.total, paid: !!o.paid, stack: !!o.stack, address: o.address, canCancel: o.state === 'ordered' && !o.paid && o.date > addDays(today(), 1) } }
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { const o = byToken(params.token); must(view(o).canCancel, 'Too close to delivery: please ring', 409); cancel(o, 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'stock', description: 'Batches with loads, moisture and whether ready to sell', inputSchema: object({}), run: () => batches().map((b) => ({ wood: b.wood, batch: b.code, loads: b.loads, moisture: b.moisture, stage: b.stage })) },
    { name: 'truck', description: 'Loads booked and room left per delivery day', inputSchema: object({}), run: () => all('SELECT * FROM zones').map((z) => ({ zone: z.name, days: dates(z) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Firewood Drop is running: http://localhost:${await build().listen()}`)
