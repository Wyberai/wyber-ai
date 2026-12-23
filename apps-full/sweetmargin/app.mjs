// Sweetmargin: made-to-order cakes. A daily baking capacity in points, notice
// periods, a deposit before the date is held, and the margin on every cake
// from its ingredients and hours.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cakes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, per_serving INTEGER NOT NULL, points INTEGER NOT NULL, notice INTEGER NOT NULL, ingredients INTEGER NOT NULL, hours REAL NOT NULL);
CREATE TABLE IF NOT EXISTS closed(date TEXT PRIMARY KEY, why TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, cake TEXT NOT NULL REFERENCES cakes(id), date TEXT NOT NULL, servings INTEGER NOT NULL, message TEXT NOT NULL, allergies TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, price INTEGER NOT NULL, cost INTEGER NOT NULL, deposit INTEGER NOT NULL, points INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', asked TEXT NOT NULL, balance_paid TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sweetmargin', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3118), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { bakery: 'Sweetmargin', currency: 'USD', capacity: '10', depositPct: '30', hourly: '1800', holdDays: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM cakes').length) for (const [n, a, p, s, pt, no, ing, hr] of [['Celebration sponge', 'Vanilla, jam, buttercream', 4500, 250, 3, 3, 900, 2], ['Chocolate drip', 'Dark ganache', 6000, 300, 4, 4, 1500, 2.5], ['Carrot and pecan', 'Cream cheese', 5000, 250, 3, 3, 1200, 2], ['Tiered wedding cake', 'Three flavours', 22000, 450, 9, 30, 5500, 10]]) run('INSERT INTO cakes VALUES(?,?,?,?,?,?,?,?,?)', id(), n, a, p, s, pt, no, ing, hr)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['bakery', 'currency', 'capacity', 'depositPct', 'hourly', 'holdDays'] })
  const today = () => isoDay(now())
  // A date asked for but never paid for is given up after a few days.
  const lapse = () => run("UPDATE orders SET state='lapsed' WHERE state='asked' AND asked<?", addDays(today(), -Number(setting('holdDays'))))
  const used = (date) => get("SELECT COALESCE(SUM(points),0) n FROM orders WHERE date=? AND state IN ('asked','booked','baked','collected')", date).n
  const cake = (c) => { const x = get('SELECT * FROM cakes WHERE id=?', String(c)); must(x, 'Cake not found', 404); return x }
  const free = (date) => (get('SELECT 1 FROM closed WHERE date=?', date) ? 0 : Math.max(0, Number(setting('capacity')) - used(date)))
  const dates = (c, days = 60) => { lapse(); const out = []; for (let i = c.notice; i < c.notice + days; i++) { const d = addDays(today(), i); const room = free(d); out.push({ date: d, stage: room < c.points ? 'full' : room < c.points * 2 ? 'few dates' : 'bookable' }) } return out }
  // Base price covers 12 servings; every serving beyond adds to price, ingredients and the space it takes.
  const quote = (c, servings) => { const s = int(servings, 'Servings', 6, 200), extra = Math.max(0, s - 12); const scale = Math.max(1, s / 12); return { servings: s, price: c.price + extra * c.per_serving, cost: Math.round(c.ingredients * scale + c.hours * Math.sqrt(scale) * Number(setting('hourly'))), points: Math.ceil(c.points * Math.sqrt(scale)) } }

  const order = (b) => tx(() => { lapse(); const c = cake(b.cake), date = day(b.date), q = quote(c, b.servings); must(date >= addDays(today(), c.notice), `${c.name} needs ${c.notice} days notice`, 409); must(free(date) >= q.points, 'That day is full', 409); const oid = id(), token = id() + id(), ref = 'SM' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email), deposit = Math.round(q.price * Number(setting('depositPct')) / 100); run('INSERT INTO orders(id,token,ref,cake,date,servings,message,allergies,name,email,phone,price,cost,deposit,points,asked) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, c.id, date, q.servings, text(b.message, 100), str(b.allergies, 'Allergies (write none if none)', 200), str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), q.price, q.cost, deposit, q.points, today()); notify(to, `${ref}: pay the deposit to hold ${date}`, `/?order=${token}`); emit('cake.asked', { ref, date }); return { token, ref } })
  const step = (oid, what, user) => tx(() => { lapse(); const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); const from = { deposit: 'asked', baked: 'booked', collected: 'baked' }[what]; if (what === 'decline') { must(['asked', 'booked'].includes(o.state), 'Too late to decline', 409); run("UPDATE orders SET state='declined' WHERE id=?", o.id); notify(o.email, `We cannot make ${o.ref}`, 'Any deposit will be returned.') } else { must(from, 'Unknown step'); must(o.state === from, `This order is ${o.state}`, 409); const to = { deposit: 'booked', baked: 'baked', collected: 'collected' }[what]; if (what === 'collected') run('UPDATE orders SET balance_paid=? WHERE id=?', today(), o.id); run('UPDATE orders SET state=? WHERE id=?', to, o.id); if (what === 'deposit') notify(o.email, `${o.date} is yours`, `/?order=${o.token}`); if (what === 'baked') notify(o.email, `${o.ref} is ready`, `Balance due: ${(o.price - o.deposit) / 100}`) } audit(user.name, `${what}: ${o.ref}`) })
  const orders = () => { lapse(); return all("SELECT o.*, c.name cake_name FROM orders o JOIN cakes c ON c.id=o.cake WHERE o.state IN ('asked','booked','baked') OR o.date>=? ORDER BY o.date, o.ref", addDays(today(), -14)).map(({ token, ...o }) => o) }
  const margins = () => all("SELECT c.name, COUNT(*) sold, SUM(o.price) takings, SUM(o.price-o.cost) margin FROM orders o JOIN cakes c ON c.id=o.cake WHERE o.state='collected' AND o.date>=? GROUP BY c.name ORDER BY margin DESC", addDays(today(), -90))
  const catalogue = () => all('SELECT * FROM cakes ORDER BY price').map((c) => { const next = dates(c).find((d) => d.stage !== 'full'); const q = quote(c, 12); return { ...c, margin: q.price - q.cost, next: next?.date ?? null, stage: next ? next.stage : 'full' } })

  route('GET', '/api/kitchen', 'staff', () => ({ today: today(), currency: setting('currency'), capacity: Number(setting('capacity')), orders: orders(), days: Array.from({ length: 21 }, (_, i) => { const d = addDays(today(), i); return { date: d, used: used(d), closed: get('SELECT why FROM closed WHERE date=?', d)?.why ?? null } }), cakes: catalogue() }))
  route('GET', '/api/margins', 'owner', () => margins())
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => step(params.id, body.step, user))
  route('POST', '/api/closed', 'staff', ({ body }) => { const date = day(body.date); if (body.why) run('INSERT INTO closed VALUES(?,?) ON CONFLICT(date) DO UPDATE SET why=excluded.why', date, str(body.why, 'Why', 60)); else run('DELETE FROM closed WHERE date=?', date) })
  route('POST', '/api/cakes', 'owner', ({ body }) => { const hours = Number(body.hours); must(hours > 0 && hours <= 80, 'Hours of work'); run('INSERT INTO cakes VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, per_serving=excluded.per_serving, points=excluded.points, notice=excluded.notice, ingredients=excluded.ingredients, hours=excluded.hours', id(), str(body.name, 'Name', 60), str(body.about, 'Description', 120), int(body.price, 'Price', 0, 1e8), int(body.per_serving, 'Per extra serving', 0, 1e6), int(body.points, 'Capacity points', 1, 100), int(body.notice, 'Notice days', 0, 180), int(body.ingredients, 'Ingredient cost', 0, 1e8), hours) })

  route('GET', '/api/public/cakes', 'anyone', () => ({ bakery: setting('bakery'), currency: setting('currency'), depositPct: Number(setting('depositPct')), cakes: catalogue().map(({ ingredients, hours, margin, points, ...c }) => c) }))
  route('GET', '/api/public/cakes/:id', 'anyone', ({ params, query }) => { const c = cake(params.id), q = quote(c, Number(query.servings) || 12); lapse(); return { price: q.price, deposit: Math.round(q.price * Number(setting('depositPct')) / 100), dates: Array.from({ length: 45 }, (_, i) => addDays(today(), c.notice + i)).filter((d) => free(d) >= q.points) } })
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('cake:' + req.socket.remoteAddress, 10); return order(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { lapse(); const o = get('SELECT o.*, c.name cake_name FROM orders o JOIN cakes c ON c.id=o.cake WHERE o.token=?', params.token); must(o, 'Order not found', 404); return { bakery: setting('bakery'), currency: setting('currency'), ref: o.ref, cake: o.cake_name, date: o.date, servings: o.servings, message: o.message, allergies: o.allergies, price: o.price, deposit: o.deposit, state: o.state, holdUntil: addDays(o.asked, Number(setting('holdDays'))) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'bake_diary', description: 'Cakes due, with servings and allergies', inputSchema: object({}), run: () => orders().filter((o) => ['booked', 'baked'].includes(o.state)).map((o) => ({ ref: o.ref, date: o.date, cake: o.cake_name, servings: o.servings, message: o.message, allergies: o.allergies, state: o.state })) },
    { name: 'margins_90_days', description: 'Takings and margin per cake, in cents', inputSchema: object({}), run: () => margins() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sweetmargin is running: http://localhost:${await build().listen()}`)
