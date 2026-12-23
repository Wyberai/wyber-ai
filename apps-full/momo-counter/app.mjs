// Momo Counter: steamed to order, ready fast. Plates with fillings and sauces,
// a kitchen queue that quotes a wait from what is already in the steamers,
// pick-up numbers, dishes switched off when the dough runs out, and daily takings.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plates(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, vegetarian INTEGER NOT NULL, minutes INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'hot', stock INTEGER);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, date TEXT NOT NULL, number INTEGER NOT NULL, name TEXT NOT NULL, lines TEXT NOT NULL, note TEXT NOT NULL, total INTEGER NOT NULL, plates INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued', quoted INTEGER NOT NULL, paid TEXT, at TEXT NOT NULL);
`
export const SAUCES = ['tomato achar', 'sesame', 'chilli oil', 'no sauce']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'momo-counter', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3147), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Momo Counter', currency: 'USD', steamers: '4', open: '1' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM plates').length) for (const [n, a, p, v, m] of [['Chicken momo', 'Ginger and spring onion, 8 pieces', 900, 0, 10], ['Veg momo', 'Cabbage, paneer, coriander', 800, 1, 9], ['Buff momo', 'Slow spice, the Kathmandu way', 1000, 0, 12], ['Jhol momo', 'In warm sesame broth', 1100, 0, 12], ['Fried veg momo', 'Crisp skins', 900, 1, 8]]) run('INSERT INTO plates(id,name,about,price,vegetarian,minutes) VALUES(?,?,?,?,?,?)', id(), n, a, p, v, m)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'steamers', 'open'] })
  const today = () => isoDay(now())

  const plates = () => all("SELECT * FROM plates ORDER BY state='off', price").map((p) => ({ ...p, stage: p.state === 'off' || p.stock === 0 ? 'off' : p.state }))
  const waiting = () => all("SELECT * FROM tickets WHERE date=? AND state IN ('queued','steaming') ORDER BY number", today())
  // Steamers work in parallel: the wait is the plates ahead spread across them.
  const quote = (mine, minutes) => { const ahead = waiting().reduce((s, t) => s + t.plates, 0); const n = Math.max(1, Number(setting('steamers'))); return Math.ceil((ahead + mine) / n) * minutes }

  const order = (b, counter) => tx(() => { must(counter || setting('open') === '1', 'The counter is closed', 409); const want = Array.isArray(b.lines) ? b.lines : []; must(want.length && want.length <= 20, 'Choose something'); const lines = []; let total = 0, count = 0, minutes = 0; for (const l of want) { const p = get('SELECT * FROM plates WHERE id=?', String(l.plate)); must(p && p.state !== 'off', `${p?.name ?? 'That'} is off today`, 409); const qty = int(l.qty, 'Plates', 1, 30); const sauce = l.sauce ?? SAUCES[0]; must(SAUCES.includes(sauce), 'Unknown sauce'); if (p.stock !== null) must(run('UPDATE plates SET stock=stock-? WHERE id=? AND stock>=?', qty, p.id, qty).changes, `Only ${get('SELECT stock FROM plates WHERE id=?', p.id).stock} plates of ${p.name} left`, 409); lines.push({ id: p.id, name: p.name, qty, sauce }); total += qty * p.price; count += qty; minutes = Math.max(minutes, p.minutes) } must(count <= 30, 'For more than 30 plates, ring us'); const wait = quote(count, minutes), number = (get('SELECT MAX(number) n FROM tickets WHERE date=?', today()).n ?? 0) + 1, token = id() + id(); run('INSERT INTO tickets(id,token,date,number,name,lines,note,total,plates,quoted,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, today(), number, str(b.name, 'Name', 40), JSON.stringify(lines), text(b.note, 120), total, count, wait, now().toISOString()); emit('order.placed', { number, plates: count }); return { token, number, wait } })
  const ticket = (tid) => { const t = get('SELECT * FROM tickets WHERE id=?', String(tid)); must(t, 'Order not found', 404); return t }
  const NEXT = { queued: 'steaming', steaming: 'ready', ready: 'collected' }
  const advance = (tid, user) => tx(() => { const t = ticket(tid), to = NEXT[t.state]; must(to, `This order is ${t.state}`, 409); must(to !== 'collected' || t.paid, 'Take payment first', 409); run('UPDATE tickets SET state=? WHERE id=?', to, t.id); audit(user.name, `#${t.number} ${to}`) })
  const cancel = (t) => tx(() => { must(t.state === 'queued' && !t.paid, 'It is already on: speak to the counter', 409); for (const l of JSON.parse(t.lines)) run('UPDATE plates SET stock=stock+? WHERE id=? AND stock IS NOT NULL', l.qty, l.id); run("UPDATE tickets SET state='cancelled' WHERE id=?", t.id) })
  const takings = (date) => { const rows = all('SELECT * FROM tickets WHERE paid=?', date); const sold = {}; for (const t of rows) for (const l of JSON.parse(t.lines)) sold[l.name] = (sold[l.name] ?? 0) + l.qty; return { total: rows.reduce((s, t) => s + t.total, 0), orders: rows.length, sold: Object.entries(sold).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty) } }

  route('GET', '/api/kitchen', 'staff', () => ({ currency: setting('currency'), open: setting('open') === '1', sauces: SAUCES, plates: plates(), tickets: all("SELECT * FROM tickets WHERE date=? AND state NOT IN ('collected','cancelled') ORDER BY number", today()).map(({ token, lines, ...t }) => ({ ...t, lines: JSON.parse(lines), age: Math.floor((now() - new Date(t.at)) / 6e4) })), takings: takings(today()) }))
  route('POST', '/api/counter', 'staff', ({ body }) => order(body, true))
  route('POST', '/api/tickets/:id/next', 'staff', ({ params, user }) => advance(params.id, user))
  route('POST', '/api/tickets/:id/paid', 'staff', ({ params, user }) => { const t = ticket(params.id); must(!t.paid && t.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE tickets SET paid=? WHERE id=?', today(), t.id); audit(user.name, `#${t.number} paid`) })
  route('POST', '/api/plates/:id/state', 'staff', ({ params, body }) => { must(['hot', 'popular', 'off'].includes(body.state), 'hot, popular or off'); const stock = body.stock === '' || body.stock === null || body.stock === undefined ? null : int(body.stock, 'Plates left', 0, 1000); const r = run('UPDATE plates SET state=?, stock=? WHERE id=?', body.state, stock, params.id); must(r.changes, 'Not found', 404) })
  route('POST', '/api/plates', 'owner', ({ body }) => run('INSERT INTO plates(id,name,about,price,vegetarian,minutes) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, vegetarian=excluded.vegetarian, minutes=excluded.minutes', id(), str(body.name, 'Plate', 60), str(body.about, 'About', 120), int(body.price, 'Price', 0, 1e6), body.vegetarian ? 1 : 0, int(body.minutes, 'Minutes', 1, 60)))

  route('GET', '/api/public/menu', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), open: setting('open') === '1', sauces: SAUCES, wait: quote(1, 10), plates: plates().map(({ stock, ...p }) => p), ready: all("SELECT number FROM tickets WHERE date=? AND state='ready' ORDER BY number", today()).map((t) => t.number) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('momo:' + req.socket.remoteAddress, 10); return order(body, false) })
  const byToken = (t) => { const x = get('SELECT * FROM tickets WHERE token=?', t); must(x, 'Order not found', 404); return x }
  const view = (t) => ({ shop: setting('shop'), currency: setting('currency'), number: t.number, state: t.date < today() && t.state !== 'collected' ? 'expired' : t.state, quoted: t.quoted, ahead: waiting().filter((w) => w.number < t.number).length, total: t.total, paid: !!t.paid, lines: JSON.parse(t.lines).map(({ id: _, ...l }) => l) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'menu_now', description: 'What is on and the current wait', inputSchema: object({}), run: () => ({ open: setting('open') === '1', wait_minutes: quote(1, 10), plates: plates().filter((p) => p.stage !== 'off').map((p) => ({ name: p.name, price: p.price, vegetarian: !!p.vegetarian })) }) },
    { name: 'takings_today', description: 'Money taken and plates sold today', inputSchema: object({}), run: () => takings(today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Momo Counter is running: http://localhost:${await build().listen()}`)
