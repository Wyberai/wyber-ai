// Picnic Press: hampers packed this morning. Each hamper is made from counted
// ingredients, so what can still be sold is worked out from the pantry; same
// day has a packing cut-off, later days are pre-orders, seasonal hampers have
// dates, and the packing list is in pick-up order.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pantry(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, daily INTEGER NOT NULL, allergens TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS hampers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, feeds INTEGER NOT NULL, price INTEGER NOT NULL, recipe TEXT NOT NULL, from_date TEXT, to_date TEXT, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stock(date TEXT NOT NULL, item TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY(date, item));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, hamper TEXT NOT NULL, qty INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, card TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', paid TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'picnic-press', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3162), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Picnic Press', currency: 'USD', cutoff: '09:30', slots: '11:00, 12:00, 13:00' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM hampers').length) {
        const p = {}
        for (const [n, d, a] of [['Baguette', 30, 'gluten'], ['Cheese wedge', 24, 'milk'], ['Charcuterie tray', 14, ''], ['Hummus pot', 20, 'sesame'], ['Fruit box', 25, ''], ['Brownie', 40, 'gluten, egg, milk'], ['Lemonade', 30, ''], ['Strawberries', 16, '']]) { p[n] = id(); run('INSERT INTO pantry VALUES(?,?,?,?)', p[n], n, d, a) }
        const make = (list) => JSON.stringify(list.map(([n, q]) => ({ item: p[n], qty: q })))
        for (const [n, a, f, pr, r, from, to] of [['Park for two', 'Cheese, charcuterie, bread and lemonade', 2, 3800, make([['Baguette', 1], ['Cheese wedge', 2], ['Charcuterie tray', 1], ['Lemonade', 2], ['Brownie', 2]]), null, null], ['Green blanket', 'No meat: hummus, cheese, fruit', 2, 3400, make([['Baguette', 1], ['Hummus pot', 2], ['Cheese wedge', 1], ['Fruit box', 1], ['Lemonade', 2]]), null, null], ['Strawberry season', 'While the berries are local', 4, 6200, make([['Strawberries', 2], ['Baguette', 2], ['Cheese wedge', 2], ['Brownie', 4], ['Lemonade', 4]]), '2026-05-01', '2028-08-31']]) run('INSERT INTO hampers(id,name,about,feeds,price,recipe,from_date,to_date) VALUES(?,?,?,?,?,?,?,?)', id(), n, a, f, pr, r, from, to)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'cutoff', 'slots'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const slots = () => setting('slots').split(',').map((s) => s.trim()).filter((s) => /^\d\d:\d\d$/.test(s))
  const first = () => (clock() < setting('cutoff') ? today() : addDays(today(), 1))
  const onSale = (h, date) => !h.off && (!h.from_date || date >= h.from_date) && (!h.to_date || date <= h.to_date)

  const supply = (date, item) => get('SELECT qty FROM stock WHERE date=? AND item=?', date, item)?.qty ?? get('SELECT daily FROM pantry WHERE id=?', item).daily
  const used = (date) => { const m = new Map(); for (const o of all("SELECT o.qty, h.recipe FROM orders o JOIN hampers h ON h.id=o.hamper WHERE o.date=? AND o.state<>'cancelled'", date)) for (const r of JSON.parse(o.recipe)) m.set(r.item, (m.get(r.item) ?? 0) + r.qty * o.qty); return m }
  // How many more of a hamper the pantry can make for a date: the scarcest ingredient decides.
  const canMake = (h, date, spent = used(date)) => Math.max(0, Math.min(...JSON.parse(h.recipe).map((r) => Math.floor((supply(date, r.item) - (spent.get(r.item) ?? 0)) / r.qty))))
  const contents = (h) => JSON.parse(h.recipe).map((r) => ({ ...get('SELECT name, allergens FROM pantry WHERE id=?', r.item), qty: r.qty }))
  const allergensOf = (h) => [...new Set(contents(h).flatMap((c) => c.allergens.split(',').map((a) => a.trim()).filter(Boolean)))].sort()
  const menu = (date) => { const spent = used(date); return all('SELECT * FROM hampers ORDER BY price').filter((h) => onSale(h, date)).map((h) => ({ id: h.id, name: h.name, about: h.about, feeds: h.feeds, price: h.price, seasonal: !!h.from_date, contents: contents(h).map((c) => `${c.qty} ${c.name}`), allergens: allergensOf(h), left: canMake(h, date, spent), stage: h.from_date ? 'seasonal' : date === today() ? 'today' : 'pre-order' })) }

  const order = (b) => tx(() => { const date = day(b.date); must(date >= first(), date === today() ? `Same-day orders close at ${setting('cutoff')}` : 'That day has passed', 409); must(date <= addDays(today(), 30), 'Order up to 30 days ahead'); const h = get('SELECT * FROM hampers WHERE id=?', String(b.hamper)); must(h && onSale(h, date), 'That hamper is not sold on that day', 409); const qty = int(b.qty, 'How many', 1, 20); const left = canMake(h, date); must(qty <= left, left ? `We can only pack ${left} more that day` : 'Sold out for that day', 409); must(slots().includes(b.slot), 'Choose a collection time'); const token = id() + id(), ref = 'PP' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('INSERT INTO orders(id,token,ref,date,slot,hamper,qty,name,email,card,total) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, date, b.slot, h.id, qty, str(b.name, 'Name', 60), to, text(b.card, 200), h.price * qty); notify(to, `${ref}: ${h.name}, ${date} at ${b.slot}`, `/?order=${token}`); emit('order.placed', { ref, date }); return { token, ref, total: h.price * qty } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const NEXT = { ordered: 'packed', packed: 'collected' }
  const advance = (oid, user) => tx(() => { const o = one(oid), to = NEXT[o.state]; must(to && o.date === today(), 'Only today’s orders', 409); must(to !== 'collected' || o.paid, 'Take payment first', 409); run('UPDATE orders SET state=? WHERE id=?', to, o.id); if (to === 'packed') notify(o.email, `${o.ref} is packed`, `Collect at ${o.slot}.`); audit(user.name, `${o.ref} ${to}`) })
  // Setting today's delivery below what is already ordered is allowed, but says who is short.
  const receive = (b, user) => tx(() => { const date = day(b.date), item = get('SELECT * FROM pantry WHERE id=?', String(b.item)); must(item, 'Item not found', 404); must(date >= today(), 'That day has passed'); const qty = int(b.qty, 'How many', 0, 10000); run('INSERT INTO stock VALUES(?,?,?) ON CONFLICT(date,item) DO UPDATE SET qty=excluded.qty', date, item.id, qty); audit(user.name, `${item.name} for ${date}: ${qty}`); return { short: Math.max(0, (used(date).get(item.id) ?? 0) - qty) } })

  route('GET', '/api/kitchen', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); const spent = used(date); const orders = all("SELECT o.*, h.name hamper_name FROM orders o JOIN hampers h ON h.id=o.hamper WHERE o.date=? AND o.state<>'cancelled' ORDER BY o.slot, o.ref", date).map(({ token, ...o }) => o); return { today: today(), date, currency: setting('currency'), orders, pantry: all('SELECT * FROM pantry ORDER BY name').map((p) => ({ ...p, have: supply(date, p.id), needed: spent.get(p.id) ?? 0 })), hampers: menu(date), allHampers: all('SELECT * FROM hampers ORDER BY price').map((h) => ({ ...h, contents: contents(h) })) } })
  route('POST', '/api/orders/:id/next', 'staff', ({ params, user }) => advance(params.id, user))
  route('POST', '/api/orders/:id/paid', 'staff', ({ params, user }) => { const o = one(params.id); must(!o.paid && o.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id); audit(user.name, `${o.ref} paid`) })
  route('POST', '/api/stock', 'staff', ({ body, user }) => receive(body, user))
  route('POST', '/api/pantry', 'owner', ({ body }) => { run('INSERT INTO pantry VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET daily=excluded.daily, allergens=excluded.allergens', id(), str(body.name, 'Ingredient', 60), int(body.daily, 'A day', 0, 10000), text(body.allergens, 100)) })
  route('POST', '/api/hampers', 'owner', ({ body }) => { const recipe = String(body.recipe).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^(\d+)\s+(.+)$/.exec(l); must(m && Number(m[1]) > 0, 'One ingredient a line, like "2 Brownie"'); const p = get('SELECT id FROM pantry WHERE lower(name)=lower(?)', m[2]); must(p, `Not in the pantry: ${m[2]}`); return { item: p.id, qty: Number(m[1]) } }); must(recipe.length, 'What goes in it?'); run('INSERT INTO hampers(id,name,about,feeds,price,recipe,from_date,to_date,off) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, feeds=excluded.feeds, price=excluded.price, recipe=excluded.recipe, from_date=excluded.from_date, to_date=excluded.to_date, off=excluded.off', id(), str(body.name, 'Hamper', 60), str(body.about, 'About', 160), int(body.feeds, 'Feeds', 1, 20), int(body.price, 'Price', 0, 1e7), JSON.stringify(recipe), body.from_date ? day(body.from_date, 'From') : null, body.to_date ? day(body.to_date, 'To') : null, body.off ? 1 : 0) })

  route('GET', '/api/public/menu', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : first(); return { shop: setting('shop'), currency: setting('currency'), first: first(), date, cutoff: setting('cutoff'), slots: slots(), hampers: menu(date < first() ? first() : date).map((h) => ({ ...h, left: Math.min(h.left, 20) })) } })
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('hamper:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => { const h = get('SELECT * FROM hampers WHERE id=?', o.hamper); return { shop: setting('shop'), currency: setting('currency'), ref: o.ref, date: o.date, slot: o.slot, hamper: h.name, qty: o.qty, total: o.total, state: o.state, paid: !!o.paid, card: o.card, contents: contents(h).map((c) => `${c.qty * o.qty} ${c.name}`), allergens: allergensOf(h), canCancel: o.state === 'ordered' && !o.paid && o.date > today() } }
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { const o = byToken(params.token); must(view(o).canCancel, 'Too late to cancel online', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'hampers_available', description: 'Hampers for a date with how many can still be packed and allergens', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => menu(day(a.date)).map(({ id: _, ...h }) => h) },
    { name: 'shopping', description: 'Ingredients needed against what is coming for a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => { const d = day(a.date), spent = used(d); return all('SELECT * FROM pantry').map((p) => ({ item: p.name, needed: spent.get(p.id) ?? 0, have: supply(d, p.id) })) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Picnic Press is running: http://localhost:${await build().listen()}`)
