// Shipmate: orders out of a small warehouse. Stock reserved on order, pick by
// shelf, scan to pack, cheapest suitable carrier, tracking and returns.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS products(sku TEXT PRIMARY KEY, name TEXT NOT NULL, shelf TEXT NOT NULL, grams INTEGER NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS carriers(id TEXT PRIMARY KEY, name TEXT NOT NULL, max_grams INTEGER NOT NULL, price INTEGER NOT NULL, days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'picking', carrier_id TEXT, tracking TEXT NOT NULL DEFAULT '', cost INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, dispatched INTEGER, delivered INTEGER);
CREATE TABLE IF NOT EXISTS lines(order_n INTEGER NOT NULL REFERENCES orders(n), sku TEXT NOT NULL, qty INTEGER NOT NULL, packed INTEGER NOT NULL DEFAULT 0, returned INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(order_n, sku));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'shipmate', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3043), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { shop: 'Little Harbour Goods', currency: 'USD', low: '5' })
      if (process.env.SAMPLE === 'off') return
      for (const p of [['MUG-BLU', 'Blue enamel mug', 'A-01', 280, 40], ['TEA-TOW', 'Linen tea towel', 'A-04', 90, 60], ['CDL-SEA', 'Sea salt candle', 'B-02', 420, 4], ['TOTE-NV', 'Navy tote bag', 'C-03', 210, 25]]) run('INSERT OR IGNORE INTO products VALUES(?,?,?,?,?)', ...p)
      for (const c of [['c1', 'Post, small parcel', 1000, 450, 3], ['c2', 'Courier, tracked', 5000, 850, 2], ['c3', 'Courier, next day', 20000, 1400, 1]]) run('INSERT OR IGNORE INTO carriers VALUES(?,?,?,?,?)', ...c)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'low'] })

  const order = (n) => { const o = get('SELECT * FROM orders WHERE n=?', Number(n)); must(o, 'Order not found', 404); return o }
  const lines = (n) => all('SELECT l.sku, l.qty, l.packed, l.returned, p.name, p.shelf, p.grams FROM lines l JOIN products p ON p.sku=l.sku WHERE order_n=? ORDER BY p.shelf', n)
  const weight = (n) => lines(n).reduce((s, l) => s + l.grams * l.qty, 0) + 120
  const options_ = (n) => all('SELECT * FROM carriers WHERE max_grams>=? ORDER BY price', weight(n))
  const shape = (o) => { const { token, ...r } = o; return { ...r, lines: lines(o.n), grams: weight(o.n), carrier: o.carrier_id ? get('SELECT name FROM carriers WHERE id=?', o.carrier_id)?.name : null } }
  // Stock is taken the moment the order arrives, so two orders cannot sell the same item.
  function add(b) {
    return tx(() => {
      const ref = str(b.ref, 'Order reference', 40)
      must(!get('SELECT 1 FROM orders WHERE ref=?', ref), `Order ${ref} is already in`, 409)
      const want = new Map()
      for (const x of Array.isArray(b.items) ? b.items : []) if (x.sku) want.set(String(x.sku).toUpperCase(), (want.get(String(x.sku).toUpperCase()) ?? 0) + int(x.qty, 'Quantity', 1, 1000))
      must(want.size, 'Add at least one item')
      const r = run('INSERT INTO orders(token,ref,name,email,address,created) VALUES(?,?,?,?,?,?)', id() + id(), ref, str(b.name, 'Name', 120), email(b.email), str(b.address, 'Address', 400), now().getTime())
      const n = Number(r.lastInsertRowid)
      for (const [sku, qty] of want) {
        const p = get('SELECT * FROM products WHERE sku=?', sku)
        must(p, `No product ${sku}`, 404)
        must(p.stock >= qty, `Only ${p.stock} of ${p.name} left`, 409)
        run('UPDATE products SET stock=stock-? WHERE sku=?', qty, sku)
        run('INSERT INTO lines(order_n,sku,qty) VALUES(?,?,?)', n, sku, qty)
        if (p.stock - qty <= Number(setting('low'))) emit('stock.low', { sku, left: p.stock - qty })
      }
      return { number: n }
    })
  }
  // Each scan is checked against the order, so the wrong item cannot go in the box.
  const scan = (n, sku) => tx(() => {
    const o = order(n)
    must(o.stage === 'picking', 'This order is not being packed', 409)
    const code = String(sku).trim().toUpperCase()
    const l = get('SELECT * FROM lines WHERE order_n=? AND sku=?', o.n, code)
    must(l, `${code} is not on this order`, 409)
    must(l.packed < l.qty, `All ${l.qty} of ${code} are already packed`, 409)
    run('UPDATE lines SET packed=packed+1 WHERE order_n=? AND sku=?', o.n, code)
    const left = get('SELECT COALESCE(SUM(qty-packed),0) n FROM lines WHERE order_n=?', o.n).n
    if (!left) run("UPDATE orders SET stage='packed' WHERE n=?", o.n)
    return { left }
  })
  const dispatch = (n, b, user) => tx(() => {
    const o = order(n)
    must(o.stage === 'packed', 'Pack it first', 409)
    const c = options_(o.n).find((x) => x.id === b.carrierId)
    must(c, 'That carrier cannot take a parcel this heavy', 409)
    const tracking = str(b.tracking, 'Tracking number', 60)
    run("UPDATE orders SET stage='dispatched', carrier_id=?, tracking=?, cost=?, dispatched=? WHERE n=?", c.id, tracking, c.price, now().getTime(), o.n)
    notify(o.email, `${setting('shop')}: order ${o.ref} is on its way`, `${c.name}, tracking ${tracking}. Follow it: /?parcel=${o.token}`)
    audit(user.name, `dispatched ${o.ref}`)
    emit('order.dispatched', { ref: o.ref, tracking })
  })
  const delivered = (n) => tx(() => { const o = order(n); must(o.stage === 'dispatched', 'It has not been dispatched', 409); run("UPDATE orders SET stage='delivered', delivered=? WHERE n=?", now().getTime(), o.n) })
  const cancel = (n, user) => tx(() => {
    const o = order(n)
    must(['picking', 'packed'].includes(o.stage), 'It has already left', 409)
    for (const l of lines(o.n)) run('UPDATE products SET stock=stock+? WHERE sku=?', l.qty, l.sku)
    run("UPDATE orders SET stage='cancelled' WHERE n=?", o.n)
    audit(user.name, `cancelled ${o.ref}`)
  })
  // Only goods fit to sell go back on the shelf.
  const takeBack = (n, b, user) => tx(() => {
    const o = order(n)
    must(['dispatched', 'delivered'].includes(o.stage), 'Nothing has been sent', 409)
    const l = get('SELECT * FROM lines WHERE order_n=? AND sku=?', o.n, String(b.sku))
    must(l, 'That item was not on the order', 404)
    const qty = int(b.qty, 'Quantity', 1, 1000)
    must(l.returned + qty <= l.qty, 'More than was sent', 409)
    run('UPDATE lines SET returned=returned+? WHERE order_n=? AND sku=?', qty, o.n, l.sku)
    if (b.resell) run('UPDATE products SET stock=stock+? WHERE sku=?', qty, l.sku)
    audit(user.name, `return of ${qty} ${l.sku} from ${o.ref}${b.resell ? '' : ', written off'}`)
  })
  const list = () => all("SELECT * FROM orders ORDER BY stage IN ('delivered','cancelled'), n LIMIT 300").map(shape)

  route('GET', '/api/orders', 'staff', list)
  route('GET', '/api/orders/:n', 'staff', ({ params }) => { const o = order(params.n); return { ...shape(o), token: o.token, options: options_(o.n) } })
  route('POST', '/api/orders', 'staff', ({ body }) => add(body))
  route('GET', '/api/pick', 'staff', () => all("SELECT p.shelf, p.sku, p.name, SUM(l.qty-l.packed) qty, COUNT(*) orders FROM lines l JOIN orders o ON o.n=l.order_n JOIN products p ON p.sku=l.sku WHERE o.stage='picking' AND l.qty>l.packed GROUP BY p.sku ORDER BY p.shelf"))
  route('POST', '/api/orders/:n/scan', 'staff', ({ params, body }) => scan(params.n, str(body.sku, 'SKU', 40)))
  route('POST', '/api/orders/:n/dispatch', 'staff', ({ params, body, user }) => dispatch(params.n, body, user))
  route('POST', '/api/orders/:n/delivered', 'staff', ({ params }) => delivered(params.n))
  route('POST', '/api/orders/:n/cancel', 'owner', ({ params, user }) => cancel(params.n, user))
  route('POST', '/api/orders/:n/return', 'staff', ({ params, body, user }) => takeBack(params.n, body, user))
  route('GET', '/api/products', 'staff', () => all('SELECT * FROM products ORDER BY shelf').map((p) => ({ ...p, low: p.stock <= Number(setting('low')) })))
  route('POST', '/api/products', 'owner', ({ body }) => { const sku = str(body.sku, 'SKU', 40).toUpperCase(); must(!get('SELECT 1 FROM products WHERE sku=?', sku), 'That SKU exists', 409); run('INSERT INTO products VALUES(?,?,?,?,?)', sku, str(body.name, 'Name', 120), str(body.shelf, 'Shelf', 20), int(body.grams, 'Weight', 1, 1e6), int(body.stock, 'Stock', 0, 1e7)) })
  route('POST', '/api/products/:sku/receive', 'staff', ({ params, body }) => { must(run('UPDATE products SET stock=stock+? WHERE sku=?', int(body.qty, 'Quantity', 1, 1e6), params.sku).changes, 'Product not found', 404) })
  route('GET', '/api/report', 'owner', () => ({ today: get("SELECT COUNT(*) n FROM orders WHERE date(dispatched/1000,'unixepoch','localtime')=?", isoDay(now())).n, carriers: all('SELECT c.name, COUNT(*) parcels, SUM(o.cost) cost FROM orders o JOIN carriers c ON c.id=o.carrier_id GROUP BY c.id') }))
  route('GET', '/api/public/parcel/:token', 'anyone', ({ params }) => { const o = get('SELECT * FROM orders WHERE token=?', params.token); must(o, 'That link does not work', 404); const s = shape(o); return { shop: setting('shop'), ref: o.ref, stage: o.stage, carrier: s.carrier, tracking: o.tracking, items: s.lines.map((l) => ({ name: l.name, qty: l.qty })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'orders', description: 'Orders with stage and lines', inputSchema: object({}), run: () => list().map(({ address, email: e, ...o }) => o) },
    { name: 'pick_list', description: 'What to pick, in shelf order', inputSchema: object({}), run: () => all("SELECT p.shelf, p.sku, SUM(l.qty-l.packed) qty FROM lines l JOIN orders o ON o.n=l.order_n JOIN products p ON p.sku=l.sku WHERE o.stage='picking' AND l.qty>l.packed GROUP BY p.sku ORDER BY p.shelf") },
    { name: 'add_order', description: 'Add an order: ref, name, email, address, items [{sku, qty}]', inputSchema: object({ ref: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' }, address: { type: 'string' }, items: { type: 'array' } }, ['ref', 'name', 'email', 'address', 'items']), run: (a) => add(a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Shipmate is running: http://localhost:${await build().listen()}`)
