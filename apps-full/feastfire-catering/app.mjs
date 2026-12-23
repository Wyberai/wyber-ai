// Feastfire Catering: feed a crowd without cooking. Menus priced per head,
// each day has a limit on events and guests, an enquiry becomes a quote, the
// customer accepts and pays a deposit, dietary numbers reach the kitchen, and
// the shopping list is worked out from the guest count.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS menus(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, per_head INTEGER NOT NULL, minimum INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS ingredients(menu TEXT NOT NULL, item TEXT NOT NULL, per10 REAL NOT NULL, unit TEXT NOT NULL, PRIMARY KEY(menu, item));
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, menu TEXT NOT NULL REFERENCES menus(id), date TEXT NOT NULL, guests INTEGER NOT NULL, place TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, veg INTEGER NOT NULL DEFAULT 0, vegan INTEGER NOT NULL DEFAULT 0, gluten_free INTEGER NOT NULL DEFAULT 0, allergies TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'enquiry', travel INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, expires TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'feastfire-catering', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3191), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Feastfire Catering', currency: 'USD', eventsPerDay: '2', guestsPerDay: '250', depositPercent: '30', quoteDays: '7', noticeDays: '5' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM menus').length) for (const [n, a, p, m, items] of [['Wood fire feast', 'Flatbreads, charred vegetables, slow lamb', 2800, 30, [['Lamb shoulder', 2.5, 'kg'], ['Flour', 1.5, 'kg'], ['Vegetables', 3, 'kg']]], ['Garden table', 'All vegetable, mostly from nearby growers', 2200, 20, [['Vegetables', 5, 'kg'], ['Chickpeas', 1.2, 'kg'], ['Flour', 1, 'kg']]], ['Taco cart', 'Made to order, three fillings', 1600, 25, [['Tortillas', 30, 'each'], ['Black beans', 1, 'kg'], ['Pork', 1.5, 'kg']]]]) { const mid = id(); run('INSERT INTO menus(id,name,about,per_head,minimum) VALUES(?,?,?,?,?)', mid, n, a, p, m); for (const [i, q, u] of items) run('INSERT INTO ingredients VALUES(?,?,?,?)', mid, i, q, u) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'eventsPerDay', 'guestsPerDay', 'depositPercent', 'quoteDays', 'noticeDays'] })
  const today = () => isoDay(now())
  const sweep = () => run("UPDATE events SET state='lapsed' WHERE state='quoted' AND expires<?", today())
  // Only accepted and confirmed work takes up the diary.
  const load = (date, not = '') => get("SELECT COUNT(*) events, COALESCE(SUM(guests),0) guests FROM events WHERE date=? AND id<>? AND state IN ('accepted','confirmed','done')", date, not)
  const fits = (date, guests, not) => { const l = load(date, not); return l.events < Number(setting('eventsPerDay')) && l.guests + guests <= Number(setting('guestsPerDay')) }
  const stage = (date) => { const l = load(date); return !fits(date, 1) ? 'full' : l.events > 0 ? 'few dates' : 'booking' }
  const menu = (mid) => { const m = get('SELECT * FROM menus WHERE id=?', String(mid)); must(m, 'Menu not found', 404); return m }
  const event = (eid) => { const e = get('SELECT * FROM events WHERE id=?', String(eid)); must(e, 'Event not found', 404); return e }
  const diet = (b, guests) => { const veg = int(b.veg || 0, 'Vegetarians', 0, guests), vegan = int(b.vegan || 0, 'Vegans', 0, guests), gf = int(b.gluten_free || 0, 'Gluten free', 0, guests); must(veg + vegan <= guests, 'Vegetarians and vegans add up to more than the guests'); return [veg, vegan, gf, text(b.allergies, 400)] }

  const enquire = (b) => tx(() => { const m = menu(b.menu), guests = int(b.guests, 'Guests', 1, 2000), date = day(b.date); must(!m.off, 'That menu is off', 409); must(guests >= m.minimum, `${m.name} starts at ${m.minimum} guests`); must(date >= addDays(today(), Number(setting('noticeDays'))), `We need ${setting('noticeDays')} days notice`); must(fits(date, guests), 'We are full that day', 409); const n = get('SELECT COUNT(*) n FROM events').n, ref = 'FF' + (101 + n), token = id() + id(), to = email(b.email); run('INSERT INTO events(id,token,ref,menu,date,guests,place,name,email,veg,vegan,gluten_free,allergies,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, m.id, date, guests, str(b.place, 'Where', 160), str(b.name, 'Name', 60), to, ...diet(b, guests), m.per_head * guests); notify(to, `${ref}: we have your enquiry`, `/?event=${token}`); emit('enquiry.received', { ref, date, guests }); return { token, ref, estimate: m.per_head * guests } })
  const quote = (eid, b, user) => tx(() => { const e = event(eid); must(['enquiry', 'quoted', 'lapsed'].includes(e.state), `It is ${e.state}`, 409); const m = menu(e.menu), travel = int(b.travel || 0, 'Travel and staff', 0, 1e7), total = m.per_head * e.guests + travel, deposit = Math.round((total * Number(setting('depositPercent'))) / 100), expires = addDays(today(), Number(setting('quoteDays'))); must(e.date > today(), 'That date has passed', 409); run("UPDATE events SET state='quoted', travel=?, total=?, deposit=?, expires=? WHERE id=?", travel, total, deposit, expires, e.id); notify(e.email, `${e.ref}: your quote`, `Accept by ${expires}: /?event=${e.token}`); audit(user.name, `${e.ref} quoted ${total}`) })
  const respond = (e, b) => tx(() => { sweep(); const x = event(e.id)
    if (b.action === 'accept') { must(x.state === 'quoted', 'There is no quote to accept', 409); must(fits(x.date, x.guests, x.id), 'Sorry, that day has just filled', 409); run("UPDATE events SET state='accepted' WHERE id=?", x.id); emit('quote.accepted', { ref: x.ref }) }
    else if (b.action === 'change') { must(['enquiry', 'quoted', 'accepted', 'confirmed'].includes(x.state) && x.date >= addDays(today(), Number(setting('noticeDays'))), 'Too late to change online: ring us', 409); const m = menu(x.menu), guests = int(b.guests, 'Guests', m.minimum, 2000); must(fits(x.date, guests, x.id), 'We cannot feed that many that day', 409); const total = m.per_head * guests + x.travel; run('UPDATE events SET guests=?, veg=?, vegan=?, gluten_free=?, allergies=?, total=?, deposit=? WHERE id=?', guests, ...diet(b, guests), total, x.state === 'confirmed' ? x.deposit : Math.round((total * Number(setting('depositPercent'))) / 100), x.id); audit('customer', `${x.ref} now ${guests} guests`) }
    else { must(b.action === 'cancel' && !['done', 'cancelled'].includes(x.state), 'Unknown action', 409); run("UPDATE events SET state='cancelled' WHERE id=?", x.id); audit('customer', `${x.ref} cancelled, paid ${x.paid}`); emit('event.cancelled', { ref: x.ref }) } })
  const pay = (eid, b, user) => tx(() => { const e = event(eid); must(['accepted', 'confirmed', 'done'].includes(e.state), 'They have not accepted', 409); const amount = int(b.amount, 'Amount', 1, e.total - e.paid); run('UPDATE events SET paid=paid+? WHERE id=?', amount, e.id); if (e.state === 'accepted' && e.paid + amount >= e.deposit) { run("UPDATE events SET state='confirmed' WHERE id=?", e.id); notify(e.email, `${e.ref} is confirmed`, `See you on ${e.date}.`) } audit(user.name, `${e.ref} took ${amount}`) })
  const shopping = (from, to) => all("SELECT i.item, i.unit, SUM(i.per10 * e.guests / 10.0) qty FROM events e JOIN ingredients i ON i.menu=e.menu WHERE e.state IN ('accepted','confirmed') AND e.date>=? AND e.date<=? GROUP BY i.item, i.unit ORDER BY i.item", from, to).map((r) => ({ ...r, qty: Math.ceil(r.qty * 10) / 10 }))

  const full = ({ token, ...e }) => ({ ...e, menu_name: menu(e.menu).name })
  route('GET', '/api/diary', 'staff', ({ query }) => { sweep(); const from = query.from ? day(query.from) : today(), to = query.to ? day(query.to) : addDays(from, 7); return { today: today(), currency: setting('currency'), from, to, events: all("SELECT * FROM events WHERE state NOT IN ('cancelled') AND date>=? ORDER BY date LIMIT 200", addDays(today(), -30)).map(full), shopping: shopping(from, to), menus: all('SELECT * FROM menus ORDER BY name').map((m) => ({ ...m, ingredients: all('SELECT item, per10, unit FROM ingredients WHERE menu=?', m.id) })), owed: get("SELECT COALESCE(SUM(total-paid),0) n FROM events WHERE state IN ('confirmed','done')").n } })
  route('POST', '/api/events/:id/quote', 'owner', ({ params, body, user }) => quote(params.id, body, user))
  route('POST', '/api/events/:id/pay', 'staff', ({ params, body, user }) => pay(params.id, body, user))
  route('POST', '/api/events/:id/done', 'staff', ({ params, user }) => { const e = event(params.id); must(e.state === 'confirmed' && e.date <= today(), 'Not yet', 409); run("UPDATE events SET state='done' WHERE id=?", e.id); audit(user.name, `${e.ref} done`) })
  route('POST', '/api/menus', 'owner', ({ body }) => { run('INSERT INTO menus(id,name,about,per_head,minimum,off) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, per_head=excluded.per_head, minimum=excluded.minimum, off=excluded.off', id(), str(body.name, 'Menu', 80), str(body.about, 'About', 300), int(body.per_head, 'Price a head', 100, 1e6), int(body.minimum, 'Fewest guests', 1, 2000), body.off ? 1 : 0) })
  route('POST', '/api/menus/:id/ingredients', 'owner', ({ params, body }) => { const m = menu(params.id), item = str(body.item, 'Ingredient', 40), per10 = Number(body.per10); must(Number.isFinite(per10) && per10 >= 0 && per10 <= 1000, 'Amount for ten guests'); if (per10 === 0) run('DELETE FROM ingredients WHERE menu=? AND item=?', m.id, item); else run('INSERT OR REPLACE INTO ingredients VALUES(?,?,?,?)', m.id, item, per10, str(body.unit, 'Unit', 10)) })

  route('GET', '/api/public/menus', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), today: today(), noticeDays: Number(setting('noticeDays')), menus: all('SELECT id, name, about, per_head, minimum FROM menus WHERE off=0 ORDER BY per_head') }))
  route('GET', '/api/public/day/:date', 'anyone', ({ params }) => { const d = day(params.date); return { date: d, stage: stage(d) } })
  route('POST', '/api/public/enquire', 'anyone', ({ body, req }) => { limit('feast:' + req.socket.remoteAddress, 8); return enquire(body) })
  const byToken = (t) => { sweep(); const e = get('SELECT * FROM events WHERE token=?', t); must(e, 'Not found', 404); return e }
  const view = (e) => { const m = menu(e.menu); const { token, id: _, menu: __, email: ___, ...rest } = e; return { company: setting('company'), currency: setting('currency'), menu: m.name, about: m.about, per_head: m.per_head, ...rest } }
  route('GET', '/api/public/event/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/event/:token', 'anyone', ({ params, body, req }) => { limit('feast2:' + req.socket.remoteAddress, 30); respond(byToken(params.token), body); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'date_availability', description: 'Whether catering can be booked on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: ({ date }) => ({ date: day(date), stage: stage(day(date)) }) },
    { name: 'shopping_list', description: 'Ingredients for booked events between two dates', inputSchema: object({ from: { type: 'string' }, to: { type: 'string' } }), run: ({ from, to }) => shopping(from ? day(from) : today(), to ? day(to) : addDays(today(), 7)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Feastfire Catering is running: http://localhost:${await build().listen()}`)
