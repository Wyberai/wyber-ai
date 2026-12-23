// Cornershop Live: your street's shop, delivered. Stock is counted, held while
// an order is picked, short items are dropped or swapped only as the customer
// allowed, delivery is limited to the streets served, and age-checked goods
// need a check at the door.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, aisle TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, low INTEGER NOT NULL DEFAULT 3, age INTEGER NOT NULL DEFAULT 0, barcode TEXT UNIQUE, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, street TEXT NOT NULL, house TEXT NOT NULL, phone TEXT NOT NULL, subs INTEGER NOT NULL, delivery INTEGER NOT NULL, total INTEGER NOT NULL, age_check INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new', method TEXT, at TEXT NOT NULL, day TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), item TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, picked INTEGER, note TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cornershop-live', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3152), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Cornershop Live', currency: 'USD', streets: 'Alder Road, Birch Close, Cedar Street', fee: '200', free: '2500', opens: '08:00', closes: '22:00' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM items').length) for (const [n, a, p, s, age] of [['Semi-skimmed milk 1L', 'Fridge', 140, 24, 0], ['Free range eggs x6', 'Fridge', 320, 10, 0], ['Sourdough loaf', 'Bread', 450, 3, 0], ['Bananas, bunch', 'Fresh', 180, 12, 0], ['Washing up liquid', 'Household', 210, 6, 0], ['Oat drink 1L', 'Fridge', 230, 0, 0], ['Pale ale x4', 'Drinks', 850, 8, 18]]) run('INSERT INTO items(id,name,aisle,price,stock,age) VALUES(?,?,?,?,?,?)', id(), n, a, p, s, age)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'streets', 'fee', 'free', 'opens', 'closes'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const isOpen = () => clock() >= setting('opens') && clock() < setting('closes')
  const streets = () => setting('streets').split(',').map((s) => s.trim()).filter(Boolean)
  const stage = (i) => (i.off || i.stock <= 0 ? 'out' : i.stock <= i.low ? 'low' : 'in stock')

  const item = (iid) => { const i = get('SELECT * FROM items WHERE id=?', String(iid)); must(i, 'Item not found', 404); return i }
  const fee = (goods) => (goods === 0 || goods >= Number(setting('free')) ? 0 : Number(setting('fee')))
  // Stock comes off the shelf when the order is placed, so two people cannot buy the last one.
  const place = (b) => tx(() => { must(isOpen(), `We deliver ${setting('opens')} to ${setting('closes')}`, 409); const street = streets().find((s) => s.toLowerCase() === String(b.street).trim().toLowerCase()); must(street, 'We do not deliver to that street yet', 409); const want = Object.entries(b.items ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Your basket is empty'); const oid = id(), token = id() + id(), ref = 'CS' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); const lines = want.map(([iid, q]) => { const i = item(iid), qty = int(q, 'Quantity', 1, 30); must(!i.off && i.stock >= qty, i.stock > 0 && !i.off ? `Only ${i.stock} ${i.name} left` : `${i.name} is out`, 409); return { i, qty } }); const age = Math.max(0, ...lines.map((l) => l.i.age)); if (age) must(b.over_age, `Confirm you are ${age} or over: we check at the door`); const goods = lines.reduce((s, l) => s + l.qty * l.i.price, 0); run('INSERT INTO orders(id,token,ref,name,email,street,house,phone,subs,delivery,total,age_check,at,day) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Name', 60), to, street, str(b.house, 'House or flat', 30), str(b.phone, 'Phone', 30), b.subs ? 1 : 0, fee(goods), goods + fee(goods), age, now().toISOString(), today()); for (const { i, qty } of lines) { run('UPDATE items SET stock=stock-? WHERE id=?', qty, i.id); run('INSERT INTO lines(id,order_id,item,name,qty,price) VALUES(?,?,?,?,?,?)', id(), oid, i.id, i.name, qty, i.price) } notify(to, `${ref}: we are on it`, `/?order=${token}`); emit('order.placed', { ref }); return { token, ref, total: goods + fee(goods) } })
  const order = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const linesOf = (oid) => all('SELECT * FROM lines WHERE order_id=?', oid)
  // What was not found is not charged. A swap happens only if the customer allowed it, and never costs them more.
  const pick = (oid, lid, b) => tx(() => { const o = order(oid); must(o.state === 'new', 'Already picked', 409); const l = get('SELECT * FROM lines WHERE id=? AND order_id=?', String(lid), o.id); must(l, 'Line not found', 404); must(l.picked === null, 'Already done', 409); const got = int(b.qty, 'Found', 0, l.qty); let note = ''; if (got < l.qty) { run('UPDATE items SET stock=0 WHERE id=?', l.item); if (b.swap) { must(o.subs, 'They asked for no swaps', 409); const s = item(b.swap), n = l.qty - got; must(s.id !== l.item && !s.off && s.stock >= n, 'Not enough of the swap', 409); must(s.age <= o.age_check, 'The swap needs an age check they have not agreed to', 409); run('UPDATE items SET stock=stock-? WHERE id=?', n, s.id); run('INSERT INTO lines(id,order_id,item,name,qty,price,picked,note) VALUES(?,?,?,?,?,?,?,?)', id(), o.id, s.id, s.name, n, Math.min(s.price, l.price), n, `swap for ${l.name}`); note = 'swapped' } else note = 'not available' } run('UPDATE lines SET picked=?, note=? WHERE id=?', got, note, l.id) })
  const packed = (oid, user) => tx(() => { const o = order(oid); must(o.state === 'new', 'Already packed', 409); const lines = linesOf(o.id); must(lines.every((l) => l.picked !== null), 'Pick every line first', 409); const goods = lines.reduce((s, l) => s + l.picked * l.price, 0); run("UPDATE orders SET state=?, total=?, delivery=? WHERE id=?", goods ? 'out for delivery' : 'cancelled', goods ? goods + Math.min(o.delivery, fee(goods) || o.delivery) : 0, goods ? o.delivery : 0, o.id); notify(o.email, goods ? `${o.ref} is on its way` : `${o.ref}: sorry, nothing was in stock`, `/?order=${o.token}`); audit(user.name, `${o.ref} packed`) })
  const restock = (o) => { for (const l of linesOf(o.id)) run('UPDATE items SET stock=stock+? WHERE id=?', l.picked ?? l.qty, l.item) }
  const delivered = (oid, b, user) => tx(() => { const o = order(oid); must(o.state === 'out for delivery', 'Not out for delivery', 409); must(!o.age_check || b.id_seen, `Check they are ${o.age_check} or over before handing it over`, 409); must(['cash', 'card', 'paid online'].includes(b.method), 'How was it paid?'); run("UPDATE orders SET state='delivered', method=? WHERE id=?", b.method, o.id); audit(user.name, `${o.ref} delivered${o.age_check ? ', age checked' : ''}`); emit('order.delivered', { ref: o.ref }) })
  const returned = (oid, user) => tx(() => { const o = order(oid); must(['new', 'out for delivery'].includes(o.state), 'Nothing to cancel', 409); restock(o); run("UPDATE orders SET state='cancelled', total=0 WHERE id=?", o.id); notify(o.email, `${o.ref} cancelled`, `/?order=${o.token}`); audit(user.name, `${o.ref} cancelled`) })

  const full = (o) => { const { token, ...rest } = o; return { ...rest, lines: linesOf(o.id) } }
  route('GET', '/api/floor', 'staff', () => ({ today: today(), currency: setting('currency'), open: isOpen(), orders: all("SELECT * FROM orders WHERE state IN ('new','out for delivery') OR day=? ORDER BY state NOT IN ('new','out for delivery'), at", today()).map(full), items: all('SELECT * FROM items ORDER BY aisle, name').map((i) => ({ ...i, stage: stage(i) })), takings: all("SELECT method, SUM(total) total, COUNT(*) n FROM orders WHERE day=? AND state='delivered' GROUP BY method", today()) }))
  route('POST', '/api/orders/:id/lines/:line', 'staff', ({ params, body }) => pick(params.id, params.line, body))
  route('POST', '/api/orders/:id/packed', 'staff', ({ params, user }) => packed(params.id, user))
  route('POST', '/api/orders/:id/delivered', 'staff', ({ params, body, user }) => delivered(params.id, body, user))
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => returned(params.id, user))
  route('POST', '/api/items/:id/stock', 'staff', ({ params, body, user }) => { const i = item(params.id); const n = i.stock + int(body.add, 'Change', -1000, 1000); must(n >= 0, 'Stock cannot go below nothing', 409); run('UPDATE items SET stock=? WHERE id=?', n, i.id); audit(user.name, `${i.name} stock ${n}`) })
  route('POST', '/api/items', 'owner', ({ body }) => { run('INSERT INTO items(id,name,aisle,price,stock,low,age,off) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET aisle=excluded.aisle, price=excluded.price, low=excluded.low, age=excluded.age, off=excluded.off', id(), str(body.name, 'Item', 80), str(body.aisle, 'Aisle', 40), int(body.price, 'Price', 1, 1e6), int(body.stock ?? 0, 'Stock', 0, 1e5), int(body.low ?? 3, 'Low at', 0, 1000), int(body.age || 0, 'Age', 0, 25), body.off ? 1 : 0) })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), open: isOpen(), opens: setting('opens'), closes: setting('closes'), streets: streets(), fee: Number(setting('fee')), free: Number(setting('free')), items: all('SELECT * FROM items WHERE off=0 ORDER BY aisle, name').map((i) => ({ id: i.id, name: i.name, aisle: i.aisle, price: i.price, age: i.age, stage: stage(i), max: Math.min(i.stock, 30) })) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('shop:' + req.socket.remoteAddress, 12); return place(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, state: o.state, total: o.total, delivery: o.delivery, age: o.age_check, canCancel: o.state === 'new' && linesOf(o.id).every((l) => l.picked === null), lines: linesOf(o.id).map((l) => ({ name: l.name, qty: l.qty, got: l.picked, price: l.price, note: l.note })) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { const o = byToken(params.token); must(view(o).canCancel, 'We have started picking: please ring', 409); returned(o.id, { name: 'customer' }); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'low_stock', description: 'Items that are low or out', inputSchema: object({}), run: () => all('SELECT * FROM items WHERE off=0 AND stock<=low ORDER BY stock').map((i) => ({ name: i.name, stock: i.stock })) },
    { name: 'sales', description: 'Units delivered per item over all time', inputSchema: object({}), run: () => all("SELECT l.name, SUM(l.picked) units FROM lines l JOIN orders o ON o.id=l.order_id WHERE o.state='delivered' GROUP BY l.name ORDER BY units DESC LIMIT 20") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cornershop Live is running: http://localhost:${await build().listen()}`)
