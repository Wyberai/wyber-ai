// Forkline: order ahead from a kitchen. Pickup slots with a cooking limit,
// portions that run out, a kitchen board, and an order page the customer watches.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, daily INTEGER, allergens TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, number INTEGER NOT NULL, date TEXT NOT NULL, slot INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, total INTEGER NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'received', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lines(order_id TEXT NOT NULL, dish TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
`
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const minutes = (s) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s)), 'Times look like 11:30'); const [h, m] = s.split(':').map(Number); return h * 60 + m }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'forkline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3100), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { kitchen: 'Forkline Kitchen', currency: 'USD', opens: '11:00', closes: '21:00', perSlot: '8' })
      if (process.env.SAMPLE === 'off') return
      for (const [n, a, p, m, d, al] of [['Smoked chicken bowl', 'Charred corn, lime rice', 1150, 15, null, 'none'], ['Mushroom ragu', 'Hand cut pappardelle', 1250, 20, 12, 'wheat, egg'], ['Crisp fish roll', 'Pickles and dill mayo', 950, 12, null, 'fish, wheat, egg'], ['Miso aubergine', 'Sesame greens', 990, 18, 8, 'soy, sesame'], ['Burnt cheesecake', 'One slice', 550, 5, 10, 'milk, egg']]) run('INSERT OR IGNORE INTO dishes(id,name,about,price,minutes,daily,allergens) VALUES(?,?,?,?,?,?,?)', id(), n, a, p, m, d, al)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['kitchen', 'currency', 'opens', 'closes', 'perSlot'] })
  const today = () => isoDay(now())
  const clockNow = () => now().getHours() * 60 + now().getMinutes()

  const dish = (d) => { const x = get('SELECT * FROM dishes WHERE id=?', String(d)); must(x, 'Dish not found', 404); return x }
  const sold = (did) => get("SELECT COALESCE(SUM(l.qty),0) n FROM lines l JOIN orders o ON o.id=l.order_id WHERE l.dish=? AND o.date=? AND o.state<>'cancelled'", did, today()).n
  const shape = (d) => { const left = d.daily == null ? null : Math.max(0, d.daily - sold(d.id)); return { ...d, left, stage: d.off || left === 0 ? 'sold out' : left != null && left <= 4 ? 'limited' : sold(d.id) >= 5 ? 'popular' : 'available' } }
  const menu = () => all('SELECT * FROM dishes ORDER BY price DESC').map(shape)
  const inSlot = (slot) => get("SELECT COALESCE(SUM(l.qty),0) n FROM lines l JOIN orders o ON o.id=l.order_id WHERE o.date=? AND o.slot=? AND o.state<>'cancelled'", today(), slot).n
  // Ten minute pickup slots, from the soonest the kitchen can manage to closing.
  const slots = (needed = 1, prep = 10) => { const out = []; const first = Math.max(minutes(setting('opens')) + prep, clockNow() + prep); for (let s = Math.ceil(first / 10) * 10; s <= minutes(setting('closes')); s += 10) out.push({ slot: s, time: clock(s), room: Math.max(0, Number(setting('perSlot')) - inSlot(s)), fits: Number(setting('perSlot')) - inSlot(s) >= needed }); return out }

  const place = (b) => tx(() => {
    const items = (Array.isArray(b.items) ? b.items : []).filter((i) => Number(i.qty) > 0).map((i) => ({ d: shape(dish(i.dish)), qty: int(i.qty, 'Quantity', 1, 20) }))
    must(items.length, 'Your order is empty')
    for (const { d, qty } of items) { must(d.stage !== 'sold out', `${d.name} has sold out`, 409); must(d.left == null || qty <= d.left, `Only ${d.left} ${d.name} left`, 409) }
    const count = items.reduce((a, i) => a + i.qty, 0)
    must(count <= Number(setting('perSlot')), `Online orders are up to ${setting('perSlot')} dishes: call us for more`)
    const slot = int(b.slot, 'Pickup time', 0, 1439)
    const offered = slots(count, Math.max(...items.map((i) => i.d.minutes))).find((s) => s.slot === slot)
    must(offered, 'That pickup time is no longer possible', 409); must(offered.fits, `${offered.time} is full`, 409)
    const total = items.reduce((a, i) => a + i.d.price * i.qty, 0)
    const number = get('SELECT COUNT(*) n FROM orders WHERE date=?', today()).n + 1
    const oid = id(), token = id() + id(), to = email(b.email)
    run('INSERT INTO orders(id,token,number,date,slot,name,email,total,note,at) VALUES(?,?,?,?,?,?,?,?,?,?)', oid, token, number, today(), slot, str(b.name, 'Name', 60), to, total, text(b.note, 300), now().getTime())
    for (const { d, qty } of items) run('INSERT INTO lines VALUES(?,?,?,?,?)', oid, d.id, d.name, qty, d.price)
    notify(to, `Order ${number} for ${clock(slot)}`, `/?order=${token}`); emit('order.placed', { number, time: clock(slot), total })
    return { token, number }
  })
  const withLines = (o) => ({ ...o, time: clock(o.slot), lines: all('SELECT name, qty, price FROM lines WHERE order_id=?', o.id) })
  const NEXT = { received: 'cooking', cooking: 'ready', ready: 'collected' }
  const advance = (oid) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); const next = NEXT[o.state]; must(next, `Already ${o.state}`, 409); run('UPDATE orders SET state=? WHERE id=?', next, o.id); if (next === 'ready') notify(o.email, `Order ${o.number} is ready`, `/?order=${o.token}`) })
  const cancel = (o, who) => { must(o.state === 'received', 'The kitchen has started it', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); audit(who, `cancelled order ${o.number}`) }
  const takings = () => ({ orders: get("SELECT COUNT(*) n FROM orders WHERE date=? AND state<>'cancelled'", today()).n, total: get("SELECT COALESCE(SUM(total),0) n FROM orders WHERE date=? AND state<>'cancelled'", today()).n, dishes: all("SELECT l.name, SUM(l.qty) value FROM lines l JOIN orders o ON o.id=l.order_id WHERE o.date=? AND o.state<>'cancelled' GROUP BY l.name ORDER BY value DESC", today()) })

  route('GET', '/api/kitchen', 'staff', () => ({ currency: setting('currency'), menu: menu(), orders: all("SELECT * FROM orders WHERE date=? AND state<>'cancelled' ORDER BY slot, number", today()).map(withLines), takings: takings() }))
  route('POST', '/api/orders/:id/advance', 'staff', ({ params }) => advance(params.id))
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => { const o = get('SELECT * FROM orders WHERE id=?', params.id); must(o, 'Order not found', 404); cancel(o, user.name) })
  route('POST', '/api/dishes/:id/off', 'staff', ({ params, body }) => { run('UPDATE dishes SET off=? WHERE id=?', body.off ? 1 : 0, dish(params.id).id) })
  route('POST', '/api/dishes', 'owner', ({ body }) => run('INSERT INTO dishes(id,name,about,price,minutes,daily,allergens) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, minutes=excluded.minutes, daily=excluded.daily, allergens=excluded.allergens', id(), str(body.name, 'Dish', 80), text(body.about, 200), int(body.price, 'Price', 0, 1e8), int(body.minutes, 'Minutes to make', 1, 180), body.daily === '' || body.daily == null ? null : int(body.daily, 'Portions a day', 0, 1000), str(body.allergens, 'Allergens (write none if none)', 200)))

  route('GET', '/api/public/menu', 'anyone', ({ query }) => ({ kitchen: setting('kitchen'), currency: setting('currency'), menu: menu().map(({ off, daily, ...d }) => d), slots: slots(Number(query.count) || 1, Number(query.prep) || 10) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('order:' + req.socket.remoteAddress, 20); return place(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ kitchen: setting('kitchen'), currency: setting('currency'), number: o.number, date: o.date, time: clock(o.slot), state: o.state, total: o.total, lines: all('SELECT name, qty FROM lines WHERE order_id=?', o.id) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params, req }) => { limit('cancel:' + req.socket.remoteAddress, 10); cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'kitchen_today', description: 'Orders still to be collected, by pickup time', inputSchema: object({}), run: () => all("SELECT * FROM orders WHERE date=? AND state IN ('received','cooking','ready') ORDER BY slot", today()).map((o) => ({ number: o.number, time: clock(o.slot), state: o.state, dishes: all('SELECT name, qty FROM lines WHERE order_id=?', o.id) })) },
    { name: 'sales_today', description: 'Order count, takings in cents and dishes sold today', inputSchema: object({}), run: () => takings() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Forkline is running: http://localhost:${await build().listen()}`)
