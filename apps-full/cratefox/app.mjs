// Cratefox: a small pantry shop that ships once a week. Stock reserved per
// order, a cut-off before dispatch day, back-in-stock requests, a packing list.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, maker TEXT NOT NULL, size TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, postcode TEXT NOT NULL, dispatch TEXT NOT NULL, goods INTEGER NOT NULL, delivery INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', tracking TEXT NOT NULL DEFAULT '', paid TEXT);
CREATE TABLE IF NOT EXISTS lines(order_id TEXT NOT NULL, product TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS waits(product TEXT NOT NULL, email TEXT NOT NULL, PRIMARY KEY(product, email));
`
export const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cratefox', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3101), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { shop: 'Cratefox Pantry', currency: 'USD', dispatchDay: '4', cutoffDays: '2', delivery: '595', freeOver: '4500' })
      if (process.env.SAMPLE !== 'off') for (const [n, m, s, p, q] of [['Wildflower honey', 'Hill Apiary', '340 g', 950, 24], ['Smoked chilli oil', 'Two Sparks', '180 ml', 750, 3], ['Stoneground flour', 'Ashby Mill', '1.5 kg', 480, 40], ['Sea salt flakes', 'Saltings', '250 g', 420, 0], ['Damson jam', 'Orchard Row', '300 g', 680, 18], ['Single estate coffee', 'Grey Roasters', '250 g', 1200, 12]]) run('INSERT OR IGNORE INTO products(id,name,maker,size,price,stock) VALUES(?,?,?,?,?,?)', id(), n, m, s, p, q)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'dispatchDay', 'cutoffDays', 'delivery', 'freeOver'] })
  const today = () => isoDay(now())

  // The first dispatch day that is still far enough ahead to pack for.
  const nextDispatch = () => { let d = addDays(today(), Number(setting('cutoffDays'))); while (weekday(d) !== Number(setting('dispatchDay'))) d = addDays(d, 1); return d }
  const product = (p) => { const x = get('SELECT * FROM products WHERE id=?', String(p)); must(x, 'Product not found', 404); return x }
  const stage = (p) => (p.stock === 0 ? 'back soon' : p.stock <= 5 ? 'low' : 'in stock')
  const products = () => all('SELECT * FROM products WHERE live=1 ORDER BY name').map((p) => ({ ...p, stage: stage(p), waiting: get('SELECT COUNT(*) n FROM waits WHERE product=?', p.id).n }))
  const fee = (goods) => (goods >= Number(setting('freeOver')) ? 0 : Number(setting('delivery')))

  const place = (b) => tx(() => {
    const items = (Array.isArray(b.items) ? b.items : []).filter((i) => Number(i.qty) > 0).map((i) => ({ p: product(i.product), qty: int(i.qty, 'Quantity', 1, 50) }))
    must(items.length, 'Your crate is empty')
    let goods = 0
    for (const { p, qty } of items) { must(p.live, `${p.name} is no longer sold`, 409); must(run('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?', qty, p.id, qty).changes, p.stock ? `Only ${p.stock} of ${p.name} left` : `${p.name} is out of stock`, 409); goods += p.price * qty }
    const oid = id(), token = id() + id(), ref = 'CF' + String(get('SELECT COUNT(*) n FROM orders').n + 1001), to = email(b.email), dispatch = nextDispatch()
    run('INSERT INTO orders(id,token,ref,name,email,address,postcode,dispatch,goods,delivery) VALUES(?,?,?,?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Name', 80), to, str(b.address, 'Address', 300), str(b.postcode, 'Postcode', 12).toUpperCase(), dispatch, goods, fee(goods))
    for (const { p, qty } of items) run('INSERT INTO lines VALUES(?,?,?,?,?)', oid, p.id, p.name, qty, p.price)
    notify(to, `Order ${ref}: ships ${dispatch}`, `/?order=${token}`); emit('order.placed', { ref, goods, dispatch })
    return { token, ref }
  })
  const cancel = (o, who) => tx(() => { must(o.state === 'ordered', 'It has already been sent or cancelled', 409); must(who !== 'customer' || addDays(o.dispatch, -Number(setting('cutoffDays'))) >= today(), 'Packing has started: contact us', 409); for (const l of all('SELECT product, qty FROM lines WHERE order_id=?', o.id)) run('UPDATE products SET stock=stock+? WHERE id=?', l.qty, l.product); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); audit(who, `cancelled ${o.ref}`) })
  const ship = (oid, b, user) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); must(o.state === 'ordered', 'Already sent or cancelled', 409); must(o.paid, 'Not paid yet', 409); const tracking = str(b.tracking, 'Tracking number', 80); run("UPDATE orders SET state='shipped', tracking=? WHERE id=?", tracking, o.id); notify(o.email, `Order ${o.ref} is on its way`, `Tracking ${tracking}\n/?order=${o.token}`); audit(user.name, `shipped ${o.ref}`) }
  const restock = (pid, b, user) => tx(() => { const p = product(pid); const add = int(b.add, 'Units added', 1, 100000); run('UPDATE products SET stock=stock+? WHERE id=?', add, p.id); if (p.stock === 0) { for (const w of all('SELECT email FROM waits WHERE product=?', p.id)) notify(w.email, `${p.name} is back`, '/?shop'); run('DELETE FROM waits WHERE product=?', p.id) } audit(user.name, `added ${add} × ${p.name}`) })
  const full = (o) => ({ ...o, total: o.goods + o.delivery, lines: all('SELECT name, qty, price FROM lines WHERE order_id=?', o.id) })
  const packing = (date) => all("SELECT l.name, SUM(l.qty) qty FROM lines l JOIN orders o ON o.id=l.order_id WHERE o.dispatch=? AND o.state='ordered' GROUP BY l.name ORDER BY l.name", date)

  route('GET', '/api/shop', 'staff', () => { const due = get("SELECT MIN(dispatch) d FROM orders WHERE state='ordered'").d ?? nextDispatch(); return { today: today(), currency: setting('currency'), dispatch: due, packing: packing(due), products: products(), orders: all("SELECT * FROM orders WHERE state='ordered' OR dispatch>=? ORDER BY dispatch, ref", addDays(today(), -14)).map(full) } })
  route('POST', '/api/products', 'owner', ({ body }) => run('INSERT INTO products(id,name,maker,size,price,stock) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET maker=excluded.maker, size=excluded.size, price=excluded.price, live=1', id(), str(body.name, 'Product', 80), str(body.maker, 'Maker', 80), str(body.size, 'Size', 30), int(body.price, 'Price', 0, 1e8), int(body.stock ?? 0, 'Stock', 0, 100000)))
  route('POST', '/api/products/:id/restock', 'staff', ({ params, body, user }) => restock(params.id, body, user))
  route('POST', '/api/products/:id/retire', 'owner', ({ params }) => { run('UPDATE products SET live=0 WHERE id=?', product(params.id).id) })
  route('POST', '/api/orders/:id/paid', 'staff', ({ params, user }) => { const r = run("UPDATE orders SET paid=? WHERE id=? AND paid IS NULL AND state='ordered'", today(), params.id); must(r.changes, 'Already paid or closed', 409); audit(user.name, 'recorded payment') })
  route('POST', '/api/orders/:id/ship', 'staff', ({ params, body, user }) => ship(params.id, body, user))
  route('POST', '/api/orders/:id/cancel', 'owner', ({ params, user }) => { const o = get('SELECT * FROM orders WHERE id=?', params.id); must(o, 'Order not found', 404); cancel(o, user.name) })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), dispatch: nextDispatch(), delivery: Number(setting('delivery')), freeOver: Number(setting('freeOver')), products: products().map(({ stock, waiting, live, ...p }) => ({ ...p, max: Math.min(stock, 12) })) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('order:' + req.socket.remoteAddress, 15); return place(body) })
  route('POST', '/api/public/wait', 'anyone', ({ body, req }) => { limit('wait:' + req.socket.remoteAddress, 10); const p = product(body.product); must(p.stock === 0, 'It is in stock now', 409); run('INSERT OR IGNORE INTO waits VALUES(?,?)', p.id, email(body.email)); return { ok: true } })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, dispatch: o.dispatch, state: o.state, tracking: o.tracking, paid: !!o.paid, goods: o.goods, delivery: o.delivery, lines: all('SELECT name, qty FROM lines WHERE order_id=?', o.id), canCancel: o.state === 'ordered' && addDays(o.dispatch, -Number(setting('cutoffDays'))) >= today() })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params, req }) => { limit('cancel:' + req.socket.remoteAddress, 10); cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'packing_list', description: 'What to pack for the next dispatch', inputSchema: object({}), run: () => { const d = get("SELECT MIN(dispatch) d FROM orders WHERE state='ordered'").d; return d ? { dispatch: d, items: packing(d) } : null } },
    { name: 'stock', description: 'Stock levels and how many are waiting', inputSchema: object({}), run: () => products().map((p) => ({ name: p.name, stock: p.stock, status: p.stage, waiting: p.waiting })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cratefox is running: http://localhost:${await build().listen()}`)
