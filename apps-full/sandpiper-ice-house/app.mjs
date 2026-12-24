// Sandpiper Ice House: scoops made this morning. Flavours that leave when the
// fruit does, tubs churned in a limited daily batch, collection times kept cold,
// an allergen list on every flavour and a churn sheet for the morning.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS flavours(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, allergens TEXT NOT NULL, colour TEXT NOT NULL, until TEXT, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS products(name TEXT PRIMARY KEY, price INTEGER NOT NULL, litres REAL NOT NULL, picks INTEGER NOT NULL, notice INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, product TEXT NOT NULL REFERENCES products(name), qty INTEGER NOT NULL, picks TEXT NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, note TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered');
`
const FLAVOURS = [['Brown butter', 'milk, egg', '#d8a45c', 0], ['Strawberry', 'milk', '#e8657d', 40], ['Mint leaf', 'milk, egg', '#86c99a', 0], ['Blackcurrant sorbet', 'none', '#6b2d63', 90], ['Sea salt caramel', 'milk, egg', '#b9732f', 0], ['Lemon sorbet', 'none', '#f1d44a', 0]]
const PRODUCTS = [['Family tub', 950, 1, 1, 0], ['Sorbet trio', 1400, 1.5, 3, 0], ['Ice cream cake', 3200, 1.8, 2, 3], ['Sandwich box', 1800, 0.8, 2, 1], ['Affogato kit', 1600, 0.5, 1, 0], ['Party scoops', 6500, 8, 4, 2]]
export const SLOTS = ['12:00', '14:00', '16:00', '18:00']
const PER_SLOT = 6, LITRES_DAY = 40
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sandpiper-ice-house', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3380), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => {
    defaults(run, { shop: 'Sandpiper Ice House', currency: 'GBP', phone: '01234 000000' })
    if (!get('SELECT 1 FROM products LIMIT 1')) { const t = isoDay((options.now ?? (() => new Date()))()); for (const [n, a, c, days] of FLAVOURS) run('INSERT INTO flavours(id,name,allergens,colour,until) VALUES(?,?,?,?,?)', id(), n, a, c, days ? addDays(t, days) : null); for (const p of PRODUCTS) run('INSERT INTO products VALUES(?,?,?,?,?)', ...p) }
  } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const flavours = (date) => all('SELECT id,name,allergens,colour,until FROM flavours WHERE live=1 AND (until IS NULL OR until>=?) ORDER BY name', date)
  const litres = (date) => get("SELECT COALESCE(SUM(o.qty*p.litres),0) n FROM orders o JOIN products p ON p.name=o.product WHERE o.date=? AND o.state<>'cancelled'", date).n
  const slots = (date) => SLOTS.filter((s) => !(date === today() && Number(s.slice(0, 2)) <= now().getHours() + 1) && get("SELECT COUNT(*) n FROM orders WHERE date=? AND slot=? AND state<>'cancelled'", date, s).n < PER_SLOT)
  const offer = (q) => { const date = day(q.date); must(date >= today() && date <= addDays(today(), 30), 'A date in the next month'); return { date, slots: slots(date), flavours: flavours(date), litresLeft: Math.max(0, LITRES_DAY - litres(date)) } }
  const order = (b) => tx(() => {
    const p = get('SELECT * FROM products WHERE name=?', String(b.product)); must(p, 'Choose something', 404)
    const o = offer(b); must(o.date >= addDays(today(), p.notice), `${p.name} needs ${p.notice} days notice`, 409)
    must(o.slots.includes(b.slot), 'That collection time is full or gone', 409)
    const qty = int(b.qty || 1, 'How many', 1, 10); must(qty * p.litres <= o.litresLeft, 'We cannot churn that much for that day', 409)
    const picks = (Array.isArray(b.picks) ? b.picks : []).map(String); must(picks.length === p.picks, `Pick ${p.picks} flavour${p.picks > 1 ? 's' : ''}`)
    const names = picks.map((f) => { const found = o.flavours.find((x) => x.id === f); must(found, 'That flavour will be gone by then', 409); must(p.name !== 'Sorbet trio' || found.allergens === 'none', 'The trio is sorbets only', 409); return found.name })
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO orders(id,token,name,phone,email,product,qty,picks,date,slot,note,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), str(b.phone, 'Phone', 30), mail, p.name, qty, JSON.stringify(names), o.date, b.slot, text(b.note, 300), p.price * qty)
    notify(mail, `Collect ${o.date} at ${b.slot}`, `Bring a cool bag. /?tub=${token}`); emit('order.placed', { date: o.date }); return { token }
  })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => ({ shop: setting('shop'), phone: setting('phone'), currency: setting('currency'), product: o.product, qty: o.qty, picks: JSON.parse(o.picks).map((n) => ({ name: n, allergens: get('SELECT allergens FROM flavours WHERE name=?', n)?.allergens ?? 'ask us' })), date: o.date, slot: o.slot, total: o.total, state: o.state, canCancel: o.state === 'ordered' && o.date > today() })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), phone: setting('phone'), currency: setting('currency'), today: today(), flavours: flavours(today()), products: all('SELECT * FROM products ORDER BY price') }))
  route('GET', '/api/public/offer', 'anyone', ({ query, req }) => { limit('o:' + req.socket.remoteAddress, 60); return offer(query) })
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('n:' + req.socket.remoteAddress, 20); return order(body) })
  route('GET', '/api/public/tub/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/tub/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const o = own(params.token); must(theirs(o).canCancel, 'Churned on the day; please ring', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) }); return theirs(own(params.token)) })
  route('GET', '/api/churn', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); const orders = all("SELECT * FROM orders WHERE date=? AND state<>'cancelled' ORDER BY slot", date).map(({ token, ...o }) => ({ ...o, picks: JSON.parse(o.picks) })); const sheet = {}; for (const o of orders) { const p = get('SELECT litres, picks FROM products WHERE name=?', o.product); for (const n of o.picks) sheet[n] = Math.round(((sheet[n] ?? 0) + o.qty * p.litres / p.picks) * 10) / 10 } return { today: today(), date, currency: setting('currency'), orders, sheet, litres: litres(date), limit: LITRES_DAY, flavours: all('SELECT * FROM flavours ORDER BY live DESC, name'), later: all("SELECT date, COUNT(*) n FROM orders WHERE date>? AND state<>'cancelled' GROUP BY date ORDER BY date", date) } })
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', params.id); must(o, 'Not found', 404); const to = { ready: 'ordered', collected: 'ready' }[body.what]; must(to && o.state === to, 'Not at that stage', 409); run('UPDATE orders SET state=? WHERE id=?', body.what, o.id); if (body.what === 'ready') notify(o.email, 'Your tub is ready', `In the freezer until ${o.slot}.`); audit(user.name, `${body.what} ${o.name}`) }))
  route('POST', '/api/flavours', 'staff', ({ body }) => { const name = str(body.name, 'Flavour', 60); must(!get('SELECT 1 FROM flavours WHERE lower(name)=lower(?)', name), 'Already listed', 409); const colour = String(body.colour || '#cccccc'); must(/^#[0-9a-fA-F]{6}$/.test(colour), 'Colour like #aa3355'); run('INSERT INTO flavours(id,name,allergens,colour,until) VALUES(?,?,?,?,?)', id(), name, str(body.allergens, 'Allergens, or none', 120), colour, body.until ? day(body.until) : null) })
  route('POST', '/api/flavours/:id', 'staff', ({ params, body }) => { must(run('UPDATE flavours SET live=? WHERE id=?', body.live ? 1 : 0, params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'flavours_today', description: 'Flavours available with allergens and the date they end', inputSchema: object({}), run: () => flavours(today()).map((f) => ({ name: f.name, allergens: f.allergens, until: f.until })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sandpiper Ice House is running: http://localhost:${await build().listen()}`)
