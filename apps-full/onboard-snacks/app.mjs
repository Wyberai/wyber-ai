// Onboard Snacks: trolley sales on the line. A trolley loaded for a journey,
// orders by seat from the crew or the passenger's own phone, stock that counts
// down, and a reconciliation when the trolley comes back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS menu(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, service TEXT NOT NULL, date TEXT NOT NULL, opened INTEGER NOT NULL, closed INTEGER, cash INTEGER);
CREATE TABLE IF NOT EXISTS loads(trip TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE, item TEXT NOT NULL REFERENCES menu(id), loaded INTEGER NOT NULL, sold INTEGER NOT NULL DEFAULT 0, returned INTEGER, PRIMARY KEY(trip, item));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, trip TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE, seat TEXT NOT NULL, lines TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL, paid TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, ref TEXT UNIQUE);
`
const NEXT = { ordered: 'making', making: 'served' }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'onboard-snacks', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3297), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { line: 'Onboard Snacks', currency: 'USD' }); if (!get('SELECT 1 FROM menu LIMIT 1')) for (const [n, p] of [['Tea', 220], ['Coffee', 280], ['Water', 150], ['Crisps', 130], ['Shortbread', 160], ['Cheese sandwich', 420]]) run('INSERT INTO menu(id,name,price) VALUES(?,?,?)', id(), n, p) } })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['line', 'currency'] })
  const menu = () => all('SELECT * FROM menu WHERE active=1 ORDER BY rowid')
  const current = () => get('SELECT * FROM trips WHERE closed IS NULL LIMIT 1')
  const stock = (tid) => all('SELECT m.id, m.name, m.price, l.loaded, l.sold, l.returned, l.loaded-l.sold AS "left" FROM loads l JOIN menu m ON m.id=l.item WHERE l.trip=? ORDER BY m.rowid', tid)
  const orders = (tid) => all('SELECT * FROM orders WHERE trip=? ORDER BY at DESC, rowid DESC', tid).map(({ token, ...o }) => ({ ...o, lines: JSON.parse(o.lines), stage: o.state }))
  // Stock is taken when the order is made, so the trolley can never be sold
  // past empty; cancelling puts it back.
  const order = (trip, b, state) => tx(() => { const ref = b.ref ? str(b.ref, 'Reference', 40) : null; if (ref) { const had = get('SELECT token FROM orders WHERE ref=?', ref); if (had) return { token: had.token } } const items = Array.isArray(b.items) ? b.items : []; must(items.length >= 1 && items.length <= 10, 'Choose something'); const lines = items.map((i) => { const s = stock(trip.id).find((x) => x.id === i.id); must(s, 'Not on this trolley', 404); const qty = int(i.qty, 'Quantity', 1, 20); must(qty <= s.left, s.left ? `Only ${s.left} ${s.name} left` : `${s.name} has sold out`, 409); run('UPDATE loads SET sold=sold+? WHERE trip=? AND item=?', qty, trip.id, s.id); return { id: s.id, name: s.name, price: s.price, qty } }); const token = id() + id(); run('INSERT INTO orders(id,token,trip,seat,lines,total,state,at,ref) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, trip.id, str(b.seat, 'Coach and seat', 12), JSON.stringify(lines), lines.reduce((t, l) => t + l.price * l.qty, 0), state, now().getTime(), ref); return { token } })
  const move = (oid, b) => tx(() => { const o = get('SELECT o.*, t.closed FROM orders o JOIN trips t ON t.id=o.trip WHERE o.id=?', String(oid)); must(o && !o.closed, 'Order not found', 404); if (b.cancel) { must(o.state !== 'served' && o.state !== 'cancelled', 'Too late to cancel', 409); for (const l of JSON.parse(o.lines)) run('UPDATE loads SET sold=sold-? WHERE trip=? AND item=?', l.qty, o.trip, l.id); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); return } must(NEXT[o.state], 'Nothing left to do', 409); if (NEXT[o.state] === 'served') { must(['cash', 'card'].includes(b.paid), 'Cash or card?'); run('UPDATE orders SET paid=? WHERE id=?', b.paid, o.id) } run('UPDATE orders SET state=? WHERE id=?', NEXT[o.state], o.id) })
  const summary = (t) => { const o = orders(t.id); const paid = (m) => o.filter((x) => x.state === 'served' && x.paid === m).reduce((s, x) => s + x.total, 0); const s = stock(t.id); return { ...t, stock: s, takings: { cash: paid('cash'), card: paid('card') }, difference: t.cash === null ? null : t.cash - paid('cash'), missing: s.filter((x) => x.returned !== null && x.returned !== x.left).map((x) => ({ name: x.name, short: x.left - x.returned })) } }

  route('GET', '/api/trolley', 'staff', () => { const t = current(); return { currency: setting('currency'), menu: menu(), trip: t ? { ...summary(t), orders: orders(t.id) } : null, past: all('SELECT * FROM trips WHERE closed IS NOT NULL ORDER BY opened DESC LIMIT 15').map(summary) } })
  route('POST', '/api/trips', 'staff', ({ body, user }) => tx(() => { must(!current(), 'A trolley is already out', 409); const loads = body.loads && typeof body.loads === 'object' ? body.loads : {}; const chosen = menu().map((m) => [m, int(loads[m.id] || 0, m.name, 0, 500)]).filter(([, n]) => n > 0); must(chosen.length, 'Load the trolley first'); const tid = id(); run('INSERT INTO trips(id,code,service,date,opened) VALUES(?,?,?,?,?)', tid, id().slice(0, 8), str(body.service, 'Which service', 60), isoDay(now()), now().getTime()); for (const [m, n] of chosen) run('INSERT INTO loads(trip,item,loaded) VALUES(?,?,?)', tid, m.id, n); audit(user.name, 'took a trolley out') }))
  route('POST', '/api/orders', 'staff', ({ body }) => { const t = current(); must(t, 'Load a trolley first', 409); return order(t, body, 'ordered') })
  route('POST', '/api/orders/:id', 'staff', ({ params, body }) => move(params.id, body))
  route('POST', '/api/trips/close', 'staff', ({ body, user }) => tx(() => { const t = current(); must(t, 'No trolley out', 409); must(!get("SELECT 1 FROM orders WHERE trip=? AND state IN ('ordered','making')", t.id), 'Serve or cancel the open orders first', 409); const counts = body.counts ?? {}; for (const s of stock(t.id)) run('UPDATE loads SET returned=? WHERE trip=? AND item=?', int(counts[s.id], `${s.name} left over`, 0, 500), t.id, s.id); run('UPDATE trips SET closed=?, cash=? WHERE id=?', now().getTime(), int(body.cash, 'Cash in the float bag, takings only', 0, 1e8), t.id); audit(user.name, 'closed a trolley') }))
  route('POST', '/api/menu', 'owner', ({ body }) => { run('INSERT INTO menu(id,name,price) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, active=1', id(), str(body.name, 'Name', 50), int(body.price, 'Price', 1, 1e6)) })
  route('DELETE', '/api/menu/:id', 'owner', ({ params }) => { must(run('UPDATE menu SET active=0 WHERE id=?', params.id).changes, 'Not found', 404) })
  // A passenger needs the code shown on this trip's card, so orders cannot be
  // placed from off the train on an old link.
  const onboard = (code) => { const t = get('SELECT * FROM trips WHERE code=? AND closed IS NULL', code); must(t, 'This trolley has finished', 404); return t }
  route('GET', '/api/public/menu/:code', 'anyone', ({ params, req }) => { limit('menu:' + req.socket.remoteAddress, 240); const t = onboard(params.code); return { line: setting('line'), service: t.service, currency: setting('currency'), items: stock(t.id).map(({ id: i, name, price, left }) => ({ id: i, name, price, available: left > 0 })) } })
  route('POST', '/api/public/menu/:code', 'anyone', ({ params, body, req }) => { limit('order:' + req.socket.remoteAddress, 12); return order(onboard(params.code), body, 'ordered') })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('o:' + req.socket.remoteAddress, 300); const o = get('SELECT seat, lines, total, state FROM orders WHERE token=?', params.token); must(o, 'Not found', 404); return { ...o, lines: JSON.parse(o.lines), currency: setting('currency') } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'trolley_status', description: 'What is left on the trolley, open orders and takings', inputSchema: object({}), run: () => { const t = current(); if (!t) return { trolley_out: false }; const s = summary(t); return { trolley_out: true, service: t.service, waiting: orders(t.id).filter((o) => NEXT[o.state]).map((o) => ({ seat: o.seat, state: o.state })), low: s.stock.filter((x) => x.left <= 3).map((x) => ({ item: x.name, left: x.left })), takings: { cash: s.takings.cash / 100, card: s.takings.card / 100 } } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Onboard Snacks is running: http://localhost:${await build().listen()}`)
