// Tamsin Bakes: cakes that taste as good as they look. Eight orders a week and
// no more, allergens shown before you order, a quote the customer accepts, a
// deposit, and a bake list for the week.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cakes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, allergens TEXT NOT NULL, notice INTEGER NOT NULL, open INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, cake TEXT NOT NULL REFERENCES cakes(id), date TEXT NOT NULL, flavour TEXT NOT NULL, message TEXT NOT NULL, avoid TEXT NOT NULL, delivery INTEGER NOT NULL, address TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, quote INTEGER, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'asked', note TEXT NOT NULL DEFAULT '');
`
const CAKES = [['Celebration sponge', 4500, 'gluten, egg, milk', 7], ['Three tier', 24000, 'gluten, egg, milk', 21], ['Cupcake tower', 6000, 'gluten, egg, milk', 7], ['Brownie box', 3200, 'gluten, egg, milk, soya', 3], ['Logo biscuits', 4800, 'gluten, egg, milk', 10], ['Vegan layer', 5500, 'gluten, soya', 7], ['Cheesecake', 3800, 'gluten, egg, milk', 4], ['Tasting box', 3000, 'gluten, egg, milk, nuts', 5]]
export const FLAVOURS = ['Vanilla', 'Chocolate', 'Lemon', 'Carrot', 'Red velvet', 'Coffee and walnut']
const PER_WEEK = 8
export const weekOf = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tamsin-bakes', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3331), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { bakery: 'Tamsin Bakes', currency: 'GBP', delivery: '900', bank: 'Ask us for bank details' }); if (!get('SELECT 1 FROM cakes LIMIT 1')) for (const c of CAKES) run('INSERT INTO cakes(id,name,price,allergens,notice) VALUES(?,?,?,?,?)', id(), ...c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['bakery', 'currency', 'delivery', 'bank'] })
  const today = () => isoDay(now())
  const taken = (week) => get("SELECT COUNT(*) n FROM orders WHERE date>=? AND date<? AND state IN ('quoted','confirmed','done')", week, addDays(week, 7)).n
  const cake = (cid) => { const c = get('SELECT * FROM cakes WHERE id=?', String(cid)); must(c && c.open, 'Not on the menu', 404); return c }
  const ask = (b) => tx(() => {
    const c = cake(b.cake), date = day(b.date)
    must(date >= addDays(today(), c.notice), `${c.name} needs ${c.notice} days notice`, 409); must(date <= addDays(today(), 365), 'That is over a year away')
    must(taken(weekOf(date)) < PER_WEEK, 'That week is full', 409)
    // A nut allergy and a nut flavour is stopped here, not found out on the day.
    const avoid = text(b.avoid, 200)
    must(!(/nut/i.test(avoid) && (b.flavour === 'Coffee and walnut' || c.allergens.includes('nuts'))), 'That choice contains nuts', 409)
    must(FLAVOURS.includes(b.flavour), 'Choose a flavour')
    const delivery = b.delivery === true || b.delivery === 'on', address = text(b.address, 200); must(!delivery || address, 'Where should we deliver?')
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO orders(id,token,cake,date,flavour,message,avoid,delivery,address,name,email) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, c.id, date, b.flavour, text(b.message, 80), avoid, delivery ? 1 : 0, address, str(b.name, 'Your name', 80), mail)
    notify(mail, 'We have your cake request', 'A price follows. Nothing is booked until you accept it.')
    emit('order.asked', { date })
    return { token }
  })
  const order = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const move = (oid, b, user) => tx(() => {
    const o = order(oid)
    if (b.what === 'quote') { must(['asked', 'quoted'].includes(o.state), 'Already agreed', 409); must(o.state === 'quoted' || taken(weekOf(o.date)) < PER_WEEK, 'That week is full', 409); const quote = int(b.quote, 'Price', 1, 1e7); run("UPDATE orders SET state='quoted', quote=?, note=? WHERE id=?", quote, text(b.note, 400), o.id); notify(o.email, 'Your cake price', 'Accept it on your page to hold the date.') }
    else if (b.what === 'paid') { must(['confirmed', 'done'].includes(o.state), 'Not accepted yet', 409); const amount = int(b.amount, 'Amount', 1, 1e7); must(o.paid + amount <= o.quote, 'That is more than is owed', 409); run('UPDATE orders SET paid=paid+? WHERE id=?', amount, o.id) }
    else if (b.what === 'done') { must(o.state === 'confirmed', 'Not confirmed', 409); must(o.paid >= o.quote, 'Balance still owing', 409); run("UPDATE orders SET state='done' WHERE id=?", o.id) }
    else { must(b.what === 'decline' && ['asked', 'quoted', 'confirmed'].includes(o.state), 'Unknown action', 409); run("UPDATE orders SET state='declined', note=? WHERE id=?", str(b.note, 'Reason', 400), o.id); notify(o.email, 'About your cake', 'We cannot take this one. The reason is on your page.') }
    audit(user.name, `${b.what} cake order`)
  })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => { const c = get('SELECT name, allergens FROM cakes WHERE id=?', o.cake); return { bakery: setting('bakery'), currency: setting('currency'), bank: o.state === 'confirmed' ? setting('bank') : '', cake: c.name, allergens: c.allergens, date: o.date, flavour: o.flavour, message: o.message, delivery: !!o.delivery, quote: o.quote, deposit: o.deposit, paid: o.paid, state: o.state, note: o.note } }

  route('GET', '/api/public/menu', 'anyone', () => ({ bakery: setting('bakery'), currency: setting('currency'), delivery: Number(setting('delivery')), flavours: FLAVOURS, cakes: all('SELECT * FROM cakes WHERE open=1 ORDER BY rowid'), full: Array.from({ length: 12 }, (_, i) => addDays(weekOf(today()), i * 7)).filter((w) => taken(w) >= PER_WEEK), today: today() }))
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const o = own(params.token); tx(() => { if (body.what === 'accept') { must(o.state === 'quoted', 'Nothing to accept', 409); must(int(body.quote, 'Price', 1, 1e7) === o.quote, 'The price has changed. Please look again.', 409); run("UPDATE orders SET state='confirmed', deposit=? WHERE id=?", Math.ceil(o.quote / 2), o.id); emit('order.confirmed', {}) } else { must(body.what === 'cancel' && ['asked', 'quoted'].includes(o.state), 'Please get in touch', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/bakes', 'staff', () => ({ today: today(), currency: setting('currency'), perWeek: PER_WEEK, delivery: Number(setting('delivery')), orders: all("SELECT o.id, o.date, o.flavour, o.message, o.avoid, o.delivery, o.address, o.name, o.email, o.quote, o.deposit, o.paid, o.state, c.name cake, c.price, c.allergens FROM orders o JOIN cakes c ON c.id=o.cake WHERE o.state IN ('asked','quoted','confirmed') ORDER BY o.date"), weeks: Array.from({ length: 6 }, (_, i) => addDays(weekOf(today()), i * 7)).map((w) => ({ week: w, taken: taken(w) })), cakes: all('SELECT * FROM cakes ORDER BY rowid') }))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/cakes/:id', 'owner', ({ params, body }) => { must(run('UPDATE cakes SET price=?, allergens=?, notice=?, open=? WHERE id=?', int(body.price, 'Price', 0, 1e7), str(body.allergens, 'Allergens', 200), int(body.notice, 'Days notice', 0, 90), body.open ? 1 : 0, params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'bake_weeks', description: 'Orders booked in each of the next six weeks against the weekly limit', inputSchema: object({}), run: () => Array.from({ length: 6 }, (_, i) => addDays(weekOf(today()), i * 7)).map((w) => ({ week: w, taken: taken(w), of: PER_WEEK })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tamsin Bakes is running: http://localhost:${await build().listen()}`)
