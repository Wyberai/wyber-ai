// Slicehaus: square pies, long ferment. Dough is made days ahead, so each night
// has a fixed number of pies; pre-orders claim them by time slot, limited
// specials sell out, and the dough plan tells the baker what to mix.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pies(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'baking', per_night INTEGER);
CREATE TABLE IF NOT EXISTS nights(date TEXT PRIMARY KEY, dough INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, lines TEXT NOT NULL, pies INTEGER NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', paid TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'slicehaus', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3148), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Slicehaus', currency: 'USD', slots: '17:30, 18:00, 18:30, 19:00, 19:30, 20:00', perSlot: '8', ferment: '3', dough: '40' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM pies').length) for (const [n, a, p, s, l] of [['Red', 'Tomato, mozzarella, basil', 1600, 'baking', null], ['Vodka', 'Vodka sauce, stracciatella', 1900, 'favourite', null], ['Pepperoni honey', 'Cups and hot honey', 2100, 'favourite', null], ['White', 'Ricotta, lemon, black pepper', 1800, 'baking', null], ['Leek and nduja', 'While the leeks are good', 2300, 'limited', 6]]) run('INSERT INTO pies VALUES(?,?,?,?,?,?)', id(), n, a, p, s, l)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'slots', 'perSlot', 'ferment', 'dough'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const slotList = () => setting('slots').split(',').map((s) => s.trim()).filter((s) => /^\d\d:\d\d$/.test(s))

  const doughFor = (date) => get('SELECT dough FROM nights WHERE date=?', date)?.dough ?? Number(setting('dough'))
  const sold = (date) => get("SELECT COALESCE(SUM(pies),0) n FROM orders WHERE date=? AND state<>'cancelled'", date).n
  const soldOf = (pid, date) => all("SELECT lines FROM orders WHERE date=? AND state<>'cancelled'", date).flatMap((o) => JSON.parse(o.lines)).filter((l) => l.pie === pid).reduce((s, l) => s + l.qty, 0)
  const inSlot = (date, slot) => get("SELECT COALESCE(SUM(pies),0) n FROM orders WHERE date=? AND slot=? AND state<>'cancelled'", date, slot).n
  const slotsOn = (date) => slotList().filter((s) => date > today() || s > clock()).map((slot) => ({ slot, room: Math.max(0, Number(setting('perSlot')) - inSlot(date, slot)) }))
  const nightsAhead = () => Array.from({ length: 7 }, (_, i) => addDays(today(), i)).map((date) => ({ date, left: Math.max(0, doughFor(date) - sold(date)), slots: slotsOn(date) })).filter((n) => doughFor(n.date) > 0)
  const pies = () => all("SELECT * FROM pies WHERE state<>'off' ORDER BY price")

  const order = (b) => tx(() => { const date = day(b.date); must(date >= today() && date <= addDays(today(), 7), 'Order up to a week ahead'); const s = slotsOn(date).find((x) => x.slot === b.slot); must(s, 'That time has gone', 409); const want = Object.entries(b.pies ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose a pie'); const lines = []; let count = 0, total = 0; for (const [pid, q] of want) { const p = get("SELECT * FROM pies WHERE id=? AND state<>'off'", pid); must(p, 'That pie is off', 409); const qty = int(q, 'Pies', 1, 20); if (p.per_night !== null) { const left = p.per_night - soldOf(p.id, date); must(qty <= left, left > 0 ? `Only ${left} ${p.name} left that night` : `${p.name} has sold out that night`, 409) } lines.push({ pie: p.id, name: p.name, qty }); count += qty; total += qty * p.price } must(count <= doughFor(date) - sold(date), 'Not enough dough left that night', 409); must(count <= s.room, `The ${s.slot} oven has room for ${s.room}`, 409); const token = id() + id(), ref = 'SH' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('INSERT INTO orders(id,token,ref,date,slot,name,email,lines,pies,total) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, ref, date, s.slot, str(b.name, 'Name', 60), to, JSON.stringify(lines), count, total); notify(to, `${ref}: ${date} at ${s.slot}`, `/?order=${token}`); emit('order.placed', { ref, pies: count }); return { token, ref, total } })
  const byId = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const NEXT = { ordered: 'in the oven', 'in the oven': 'boxed', boxed: 'collected' }
  const advance = (oid, user) => tx(() => { const o = byId(oid), to = NEXT[o.state]; must(to && o.date === today(), 'Not for now', 409); must(to !== 'collected' || o.paid, 'Take payment first', 409); run('UPDATE orders SET state=? WHERE id=?', to, o.id); audit(user.name, `${o.ref} ${to}`) })
  // What to mix today: the dough that has to be ready in `ferment` days.
  const doughPlan = () => Array.from({ length: 7 }, (_, i) => addDays(today(), i)).map((bake) => ({ mix_on: addDays(bake, -Number(setting('ferment'))), bake_on: bake, balls: doughFor(bake), ordered: sold(bake), locked: addDays(bake, -Number(setting('ferment'))) < today() }))
  const setDough = (b, user) => tx(() => { const date = day(b.date), n = int(b.dough, 'Dough balls', 0, 500); must(date >= today(), 'That night has gone'); must(addDays(date, -Number(setting('ferment'))) >= today() || n <= doughFor(date), `Too late to mix more for ${date}: dough needs ${setting('ferment')} days`, 409); must(n >= sold(date), `${sold(date)} pies are already ordered`, 409); run('INSERT INTO nights VALUES(?,?) ON CONFLICT(date) DO UPDATE SET dough=excluded.dough', date, n); audit(user.name, `dough ${date} ${n}`) })

  route('GET', '/api/oven', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), dough: doughFor(date), sold: sold(date), orders: all("SELECT * FROM orders WHERE date=? AND state<>'cancelled' ORDER BY slot, ref", date).map(({ token, lines, ...o }) => ({ ...o, lines: JSON.parse(lines) })), plan: doughPlan(), pies: all('SELECT * FROM pies ORDER BY price') } })
  route('POST', '/api/orders/:id/next', 'staff', ({ params, user }) => advance(params.id, user))
  route('POST', '/api/orders/:id/paid', 'staff', ({ params, user }) => { const o = byId(params.id); must(!o.paid && o.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id); audit(user.name, `${o.ref} paid`) })
  route('POST', '/api/nights', 'staff', ({ body, user }) => setDough(body, user))
  route('POST', '/api/pies', 'owner', ({ body }) => { must(['baking', 'favourite', 'limited', 'off'].includes(body.state), 'State'); const per = body.per_night === '' || body.per_night === undefined || body.per_night === null ? null : int(body.per_night, 'A night', 0, 500); must(body.state !== 'limited' || per !== null, 'Say how many a night'); run('INSERT INTO pies VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, state=excluded.state, per_night=excluded.per_night', id(), str(body.name, 'Pie', 60), str(body.about, 'On it', 120), int(body.price, 'Price', 0, 1e6), body.state, per) })

  route('GET', '/api/public/menu', 'anyone', ({ query }) => { const nights = nightsAhead(); const date = query.date ? day(query.date) : nights.find((n) => n.left > 0)?.date ?? today(); return { shop: setting('shop'), currency: setting('currency'), date, nights: nights.map((n) => ({ date: n.date, left: n.left })), slots: slotsOn(date), ferment: Number(setting('ferment')), pies: pies().map((p) => ({ id: p.id, name: p.name, about: p.about, price: p.price, state: p.state, left: p.per_night === null ? null : Math.max(0, p.per_night - soldOf(p.id, date)) })) } })
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('pie:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, date: o.date, slot: o.slot, state: o.state, total: o.total, paid: !!o.paid, lines: JSON.parse(o.lines).map(({ pie, ...l }) => l), canCancel: o.state === 'ordered' && !o.paid && o.date > today() })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { const o = byToken(params.token); must(view(o).canCancel, 'Too late to cancel online', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'pies_left', description: 'Pies still available each night this week', inputSchema: object({}), run: () => nightsAhead().map((n) => ({ date: n.date, left: n.left })) },
    { name: 'dough_plan', description: 'What to mix and when, with pies already ordered', inputSchema: object({}), run: () => doughPlan() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Slicehaus is running: http://localhost:${await build().listen()}`)
