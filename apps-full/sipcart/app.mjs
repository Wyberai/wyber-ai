// Sipcart: a small coffee roaster. Green beans in, roast batches with weight
// loss, bags that are fresh for a time, orders filled from the oldest roast,
// and repeat deliveries that raise their own orders.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS coffees(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, origin TEXT NOT NULL, notes TEXT NOT NULL, price INTEGER NOT NULL, green_g INTEGER NOT NULL DEFAULT 0, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS roasts(id TEXT PRIMARY KEY, coffee TEXT NOT NULL REFERENCES coffees(id), date TEXT NOT NULL, green_g INTEGER NOT NULL, out_g INTEGER NOT NULL, bags INTEGER NOT NULL, left INTEGER NOT NULL, by TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT NOT NULL, coffee TEXT NOT NULL, bags INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', roast TEXT, ordered TEXT NOT NULL, sent TEXT);
CREATE TABLE IF NOT EXISTS repeats(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, coffee TEXT NOT NULL, bags INTEGER NOT NULL, weeks INTEGER NOT NULL, next TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'on');
`
export const BAG = 250
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sipcart', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3113), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { roaster: 'Sipcart Roasters', currency: 'USD', restDays: '3', freshDays: '28' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM coffees').length) for (const [n, o, t, p, g] of [['Morning Fold', 'Colombia, washed', 'Cocoa, red apple', 1300, 30000], ['Kite Hill', 'Ethiopia, natural', 'Blueberry, jasmine', 1600, 12000], ['Low Lamp', 'Brazil and Sumatra', 'Dark sugar, walnut', 1200, 24000], ['Still Water', 'Decaf, Peru', 'Caramel, plum', 1350, 6000]]) run('INSERT INTO coffees(id,name,origin,notes,price,green_g) VALUES(?,?,?,?,?,?)', id(), n, o, t, p, g)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['roaster', 'currency', 'restDays', 'freshDays'] })
  const today = () => isoDay(now())

  const coffee = (c) => { const x = get('SELECT * FROM coffees WHERE id=?', String(c)); must(x, 'Coffee not found', 404); return x }
  const freshFrom = () => addDays(today(), -Number(setting('freshDays')))
  const bagsLeft = (cid) => get('SELECT COALESCE(SUM(left),0) n FROM roasts WHERE coffee=? AND date>=?', cid, freshFrom()).n
  const waitingBags = (cid) => get("SELECT COALESCE(SUM(bags),0) n FROM orders WHERE coffee=? AND state='waiting'", cid).n
  const stage = (cid) => { const n = bagsLeft(cid); if (!n) return 'roasting soon'; const newest = get('SELECT MAX(date) d FROM roasts WHERE coffee=? AND left>0', cid).d; return n <= 6 ? 'last bags' : newest > addDays(today(), -Number(setting('restDays'))) ? 'resting' : 'fresh' }
  const catalogue = () => all('SELECT * FROM coffees WHERE live=1 ORDER BY name').map((c) => ({ ...c, bags: bagsLeft(c.id), waiting: waitingBags(c.id), stage: stage(c.id) }))

  const placeOrder = (o) => { const c = coffee(o.coffee), oid = id(), token = id() + id(); run('INSERT INTO orders(id,token,coffee,bags,name,email,address,total,ordered) VALUES(?,?,?,?,?,?,?,?,?)', oid, token, c.id, o.bags, o.name, o.email, o.address, c.price * o.bags, today()); return { oid, token, c } }
  const details = (b) => ({ bags: int(b.bags, 'Bags', 1, 10), name: str(b.name, 'Name', 60), email: email(b.email), address: str(b.address, 'Address', 300) })
  const order = (b) => tx(() => { const c = coffee(b.coffee); must(c.live, 'No longer roasted', 409); const d = details(b); const r = placeOrder({ coffee: c.id, ...d }); notify(d.email, `Order for ${c.name}`, `/?order=${r.token}`); emit('order.placed', { coffee: c.name, bags: d.bags }); return { token: r.token } })
  const subscribe = (b) => tx(() => { const c = coffee(b.coffee); must(c.live, 'No longer roasted', 409); const d = details(b), weeks = int(b.weeks, 'Every how many weeks', 1, 8), token = id() + id(); run('INSERT INTO repeats(id,token,coffee,bags,weeks,next,name,email,address) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, c.id, d.bags, weeks, today(), d.name, d.email, d.address); notify(d.email, `Your ${c.name} every ${weeks} week(s)`, `/?repeat=${token}`); raise(); return { token } })
  // Due repeats become ordinary orders; missed weeks are not piled up.
  const raise = () => { for (const s of all("SELECT * FROM repeats WHERE state='on' AND next<=?", today())) { placeOrder({ coffee: s.coffee, bags: s.bags, name: s.name, email: s.email, address: s.address }); let next = s.next; while (next <= today()) next = addDays(next, s.weeks * 7); run('UPDATE repeats SET next=? WHERE id=?', next, s.id) } }

  const roast = (b, user) => tx(() => { const c = coffee(b.coffee), green = int(b.green, 'Green weight in grams', 100, 100000), out = int(b.out, 'Roasted weight in grams', 50, 100000); must(out <= green * 0.9 && out >= green * 0.7, 'Roasted weight should be 10 to 30% less than green'); must(green <= c.green_g, `Only ${c.green_g} g of green ${c.name}`, 409); const bags = Math.floor(out / BAG); run('UPDATE coffees SET green_g=green_g-? WHERE id=?', green, c.id); run('INSERT INTO roasts VALUES(?,?,?,?,?,?,?,?)', id(), c.id, today(), green, out, bags, bags, user.name); audit(user.name, `roasted ${out} g of ${c.name}`); return { bags, loss: Math.round((1 - out / green) * 1000) / 10 } })
  // Bags come off the oldest roast that is still fresh.
  const send = (oid, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state === 'waiting', 'Not waiting to be sent', 409); let need = o.bags; must(bagsLeft(o.coffee) >= need, 'Not enough fresh bags: roast first', 409); let used = []; for (const r of all('SELECT * FROM roasts WHERE coffee=? AND date>=? AND left>0 ORDER BY date, rowid', o.coffee, freshFrom())) { const take = Math.min(need, r.left); run('UPDATE roasts SET left=left-? WHERE id=?', take, r.id); used.push(r.date); need -= take; if (!need) break } run("UPDATE orders SET state='sent', roast=?, sent=? WHERE id=?", [...new Set(used)].join(', '), today(), o.id); notify(o.email, 'Your coffee is on its way', `Roasted ${used[0]}`); audit(user.name, 'sent an order') })
  const orders = () => all("SELECT o.*, c.name coffee_name FROM orders o JOIN coffees c ON c.id=o.coffee WHERE o.state='waiting' OR o.sent>=? ORDER BY o.state DESC, o.ordered, o.rowid", addDays(today(), -7)).map(({ token, ...o }) => o)
  const plan = () => catalogue().map((c) => ({ name: c.name, short: Math.max(0, c.waiting - c.bags), green: c.green_g })).filter((p) => p.short > 0).map((p) => ({ ...p, roastGrams: Math.ceil((p.short * BAG) / 0.84 / 100) * 100 }))

  route('GET', '/api/roastery', 'staff', () => { tx(raise); return { today: today(), currency: setting('currency'), coffees: catalogue(), orders: orders(), plan: plan(), roasts: all('SELECT r.*, c.name coffee_name FROM roasts r JOIN coffees c ON c.id=r.coffee ORDER BY r.date DESC, r.rowid DESC LIMIT 30'), repeats: get("SELECT COUNT(*) n FROM repeats WHERE state='on'").n } })
  route('POST', '/api/roasts', 'staff', ({ body, user }) => roast(body, user))
  route('POST', '/api/orders/:id/send', 'staff', ({ params, user }) => send(params.id, user))
  route('POST', '/api/coffees/:id/green', 'staff', ({ params, body, user }) => { const c = coffee(params.id), g = int(body.grams, 'Grams received', 1, 5e6); run('UPDATE coffees SET green_g=green_g+? WHERE id=?', g, c.id); audit(user.name, `received ${g} g of ${c.name}`) })
  route('POST', '/api/coffees', 'owner', ({ body }) => run('INSERT INTO coffees(id,name,origin,notes,price) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET origin=excluded.origin, notes=excluded.notes, price=excluded.price, live=1', id(), str(body.name, 'Name', 60), str(body.origin, 'Origin', 80), str(body.notes, 'Tasting notes', 120), int(body.price, 'Price per bag', 0, 1e7)))

  route('GET', '/api/public/coffees', 'anyone', () => ({ roaster: setting('roaster'), currency: setting('currency'), coffees: catalogue().map(({ green_g, bags, waiting, live, ...c }) => c) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('order:' + req.socket.remoteAddress, 15); return order(body) })
  route('POST', '/api/public/repeat', 'anyone', ({ body, req }) => { limit('repeat:' + req.socket.remoteAddress, 8); return subscribe(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { const o = get('SELECT o.*, c.name coffee_name FROM orders o JOIN coffees c ON c.id=o.coffee WHERE o.token=?', params.token); must(o, 'Order not found', 404); return { roaster: setting('roaster'), currency: setting('currency'), coffee: o.coffee_name, bags: o.bags, total: o.total, state: o.state, roasted: o.roast, sent: o.sent } })
  const rep = (t) => { const s = get('SELECT s.*, c.name coffee_name FROM repeats s JOIN coffees c ON c.id=s.coffee WHERE s.token=?', t); must(s, 'Not found', 404); return s }
  const repView = (s) => ({ roaster: setting('roaster'), coffee: s.coffee_name, bags: s.bags, weeks: s.weeks, next: s.next, state: s.state })
  route('GET', '/api/public/repeat/:token', 'anyone', ({ params }) => repView(rep(params.token)))
  route('POST', '/api/public/repeat/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 20); const s = rep(params.token); must(s.state !== 'stopped', 'This has been stopped', 409); if (body.action === 'skip') run('UPDATE repeats SET next=? WHERE id=?', addDays(s.next, s.weeks * 7), s.id); else { must(['pause', 'resume', 'stop'].includes(body.action), 'Unknown action'); run('UPDATE repeats SET state=?, next=? WHERE id=?', { pause: 'paused', resume: 'on', stop: 'stopped' }[body.action], body.action === 'resume' && s.next <= today() ? addDays(today(), 1) : s.next, s.id) } return repView(rep(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'roast_plan', description: 'What needs roasting to fill waiting orders', inputSchema: object({}), run: () => plan() },
    { name: 'stock', description: 'Fresh bags, waiting orders and green beans per coffee', inputSchema: object({}), run: () => catalogue().map((c) => ({ name: c.name, freshBags: c.bags, waiting: c.waiting, greenGrams: c.green_g })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sipcart is running: http://localhost:${await build().listen()}`)
