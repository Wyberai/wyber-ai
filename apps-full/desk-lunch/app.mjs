// Desk Lunch: office orders in one basket. A company opens a basket for the
// day, each person adds their own lunch from the menu, it closes at the
// cut-off, the kitchen gets one order with labels, and the company one bill.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, tags TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'today');
CREATE TABLE IF NOT EXISTS offices(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, address TEXT NOT NULL, email TEXT NOT NULL, allowance INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS picks(id TEXT PRIMARY KEY, office TEXT NOT NULL REFERENCES offices(id), date TEXT NOT NULL, person TEXT NOT NULL, dish TEXT NOT NULL, dish_name TEXT NOT NULL, price INTEGER NOT NULL, note TEXT NOT NULL, UNIQUE(office, date, person));
CREATE TABLE IF NOT EXISTS baskets(office TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, billed TEXT, PRIMARY KEY(office, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'desk-lunch', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3135), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { kitchen: 'Desk Lunch', currency: 'USD', cutoff: '10', delivery: '600' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM dishes').length) for (const [n, a, t, p] of [['Chicken shawarma box', 'Rice, pickles, garlic sauce', '', 950], ['Halloumi grain bowl', 'Freekeh, roast veg', 'vegetarian', 900], ['Miso noodle salad', 'Sesame, greens', 'vegan', 850], ['Ham and cheddar sourdough', 'Mustard butter', '', 700], ['Soup and bread', 'Ask what is on', 'vegan', 600]]) run('INSERT INTO dishes(id,name,about,tags,price) VALUES(?,?,?,?,?)', id(), n, a, t, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['kitchen', 'currency', 'cutoff', 'delivery'] })
  const today = () => isoDay(now())
  const closedByClock = (date) => date < today() || (date === today() && now().getHours() >= Number(setting('cutoff')))

  const office = (t) => { const o = get('SELECT * FROM offices WHERE token=?', t); must(o, 'That link does not work', 404); return o }
  const basketState = (oid, date) => get('SELECT state FROM baskets WHERE office=? AND date=?', oid, date)?.state ?? (closedByClock(date) ? 'closed' : 'open')
  const picksFor = (oid, date) => all('SELECT id, person, dish, dish_name, price, note FROM picks WHERE office=? AND date=? ORDER BY person', oid, date)
  // The company pays up to the allowance for each person; anything over is theirs.
  const bill = (o, date) => { const picks = picksFor(o.id, date); const company = picks.reduce((s, p) => s + Math.min(p.price, o.allowance || p.price), 0); const own = picks.reduce((s, p) => s + Math.max(0, o.allowance ? p.price - o.allowance : 0), 0); const fee = picks.length ? Number(setting('delivery')) : 0; return { meals: picks.length, company: company + fee, own, delivery: fee } }
  // Today until the cut-off, then pre-order for the next weekday.
  const orderDate = () => { let d = today(); if (closedByClock(d)) d = addDays(d, 1); while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = addDays(d, 1); return d }
  const menu = () => all("SELECT * FROM dishes WHERE state<>'off' ORDER BY price")

  const add = (o, b) => tx(() => { const date = day(b.date); must(date >= today() && date <= addDays(today(), 14), 'Order up to two weeks ahead'); must(basketState(o.id, date) === 'open', 'The basket has closed', 409); const d = get('SELECT * FROM dishes WHERE id=?', String(b.dish)); must(d && d.state !== 'off', 'That is off the menu', 409); must(d.state !== 'pre-order' || date > today(), 'Order this one a day ahead', 409); const person = str(b.person, 'Your name', 40); run('INSERT INTO picks VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(office,date,person) DO UPDATE SET dish=excluded.dish, dish_name=excluded.dish_name, price=excluded.price, note=excluded.note', id(), o.id, date, person, d.id, d.name, d.price, text(b.note, 80)) })
  const tickets = (date) => all('SELECT * FROM offices ORDER BY name').map((o) => ({ id: o.id, name: o.name, address: o.address, state: basketState(o.id, date), picks: picksFor(o.id, date), bill: bill(o, date) })).filter((t) => t.picks.length)
  const totals = (date) => all('SELECT dish_name name, COUNT(*) n FROM picks WHERE date=? GROUP BY dish_name ORDER BY n DESC', date)
  const send = (oid, date, user) => tx(() => { const o = get('SELECT * FROM offices WHERE id=?', String(oid)); must(o, 'Office not found', 404); must(picksFor(o.id, date).length, 'Nothing in the basket', 409); must(basketState(o.id, date) !== 'sent', 'Already sent', 409); must(basketState(o.id, date) === 'closed', 'The basket is still open', 409); run("INSERT INTO baskets(office,date,state,billed) VALUES(?,?,'sent',?) ON CONFLICT(office,date) DO UPDATE SET state='sent', billed=excluded.billed", o.id, date, today()); const b = bill(o, date); notify(o.email, `Lunch for ${date} is on its way`, `${b.meals} meals, ${(b.company / 100).toFixed(2)} to the company.`); audit(user.name, `sent ${o.name} ${date}`) })
  const statement = (month) => all('SELECT * FROM offices ORDER BY name').map((o) => { const days = all("SELECT date FROM baskets WHERE office=? AND state='sent' AND date LIKE ?", o.id, month + '%').map((r) => r.date); const bills = days.map((d) => bill(o, d)); return { office: o.name, days: days.length, meals: bills.reduce((s, b) => s + b.meals, 0), total: bills.reduce((s, b) => s + b.company, 0) } })

  route('GET', '/api/kitchen', 'staff', ({ query }) => { const date = query.date ? day(query.date) : orderDate(); return { today: today(), date, currency: setting('currency'), tickets: tickets(date), totals: totals(date), dishes: all('SELECT * FROM dishes ORDER BY price'), offices: all('SELECT id, name, address, email, allowance, token link FROM offices ORDER BY name') } })
  route('GET', '/api/statement', 'owner', ({ query }) => statement(/^\d{4}-\d\d$/.test(query.month) ? query.month : today().slice(0, 7)))
  route('POST', '/api/offices', 'owner', ({ body }) => run('INSERT INTO offices VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET address=excluded.address, email=excluded.email, allowance=excluded.allowance', id(), id() + id(), str(body.name, 'Company', 60), str(body.address, 'Address', 120), email(body.email), int(body.allowance, 'Allowance a person', 0, 1e6)))
  route('POST', '/api/dishes', 'staff', ({ body }) => { must(['today', 'pre-order', 'off'].includes(body.state), 'today, pre-order or off'); run('INSERT INTO dishes VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, tags=excluded.tags, price=excluded.price, state=excluded.state', id(), str(body.name, 'Dish', 60), str(body.about, 'What is in it', 120), text(body.tags, 40), int(body.price, 'Price', 0, 1e6), body.state) })
  route('POST', '/api/baskets/:id/send', 'staff', ({ params, body, user }) => send(params.id, day(body.date), user))

  const view = (o, date) => ({ kitchen: setting('kitchen'), currency: setting('currency'), office: o.name, today: today(), date, cutoff: Number(setting('cutoff')), allowance: o.allowance, state: basketState(o.id, date), menu: menu().filter((d) => d.state !== 'pre-order' || date > today()), picks: picksFor(o.id, date).map(({ dish, ...p }) => p), bill: bill(o, date) })
  route('GET', '/api/public/office/:token', 'anyone', ({ params, query }) => view(office(params.token), query.date ? day(query.date) : orderDate()))
  route('POST', '/api/public/office/:token', 'anyone', ({ params, body, req }) => { limit('desk:' + req.socket.remoteAddress, 80); const o = office(params.token); if (body.action === 'add') add(o, body); else { must(body.action === 'remove', 'Unknown action'); const date = day(body.date); must(basketState(o.id, date) === 'open', 'The basket has closed', 409); run('DELETE FROM picks WHERE id=? AND office=? AND date=?', String(body.pick), o.id, date) } return view(o, day(body.date)) })
  route('GET', '/api/public/menu', 'anyone', () => ({ kitchen: setting('kitchen'), currency: setting('currency'), cutoff: Number(setting('cutoff')), menu: menu() }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'kitchen_order', description: 'Dish totals for a day (YYYY-MM-DD)', inputSchema: object({ date: { type: 'string' } }), run: (a) => { const d = a.date ? day(a.date) : orderDate(); return { date: d, totals: totals(d), offices: tickets(d).map((t) => ({ name: t.name, meals: t.picks.length })) } } },
    { name: 'monthly_statement', description: 'Meals and company totals per office (YYYY-MM)', inputSchema: object({ month: { type: 'string' } }), run: (a) => statement(/^\d{4}-\d\d$/.test(a.month) ? a.month : today().slice(0, 7)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Desk Lunch is running: http://localhost:${await build().listen()}`)
