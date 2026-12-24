// Willow and Rye Catering: food people ask about afterwards. A quote from heads
// and service style, allergens listed on every dish, a tasting for big days, a
// kitchen limit per day and a prep sheet with the dietary counts.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, course TEXT NOT NULL, allergens TEXT NOT NULL, vegan INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS events_(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, place TEXT NOT NULL, date TEXT NOT NULL, occasion TEXT NOT NULL, style TEXT NOT NULL, heads INTEGER NOT NULL, veg INTEGER NOT NULL, allergies TEXT NOT NULL, total INTEGER NOT NULL, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'asked', tasting TEXT, menu TEXT NOT NULL DEFAULT '[]', at INTEGER NOT NULL);
`
export const STYLES = { Delivered: { head: 1400, fee: 3500 }, Staffed: { head: 3200, fee: 18000 }, Canapes: { head: 1800, fee: 9000 } }
export const OCCASIONS = ['Office platters', 'Wake spread', 'Wedding feast', 'Canape evening', 'Supper club', 'Picnic boxes', 'Vegetarian banquet', 'Cheese table']
const DISHES = [['Charred leek tart', 'Start', 'gluten, egg, milk', 0], ['Beetroot and walnut salad', 'Start', 'nuts', 1], ['Slow lamb shoulder', 'Main', '', 0], ['Squash and sage risotto', 'Main', 'milk', 0], ['Roast cauliflower, tahini', 'Main', 'sesame', 1], ['Rye chocolate torte', 'Sweet', 'gluten, egg, milk', 0], ['Poached pears', 'Sweet', 'sulphites', 1]]
const DAY_HEADS = 250
export const quote = (style, heads) => STYLES[style].fee + STYLES[style].head * heads
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'willow-and-rye-catering', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3377), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { kitchen: 'Willow and Rye Catering', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM dishes LIMIT 1')) for (const d of DISHES) run('INSERT INTO dishes(id,name,course,allergens,vegan) VALUES(?,?,?,?,?)', id(), ...d) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['kitchen', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const booked = (date, self = '') => get("SELECT COALESCE(SUM(heads),0) n FROM events_ WHERE date=? AND id<>? AND state IN ('booked','served')", date, self).n
  const dishes = () => all("SELECT id,name,course,allergens,vegan FROM dishes WHERE live=1 ORDER BY CASE course WHEN 'Start' THEN 0 WHEN 'Main' THEN 1 ELSE 2 END, name")
  const ask = (b) => tx(() => { must(Object.hasOwn(STYLES, b.style), 'Delivered, staffed or canapes'); must(OCCASIONS.includes(b.occasion), 'What is the occasion?'); const heads = int(b.heads, 'Number of people', 8, 200), veg = int(b.veg || 0, 'Vegetarians', 0, heads), date = day(b.date); must(date >= addDays(today(), 5), 'We need five days notice'); must(booked(date) + heads <= DAY_HEADS, 'The kitchen is full that day', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO events_(id,token,name,email,phone,place,date,occasion,style,heads,veg,allergies,total,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.place, 'Where', 200), date, b.occasion, b.style, heads, veg, text(b.allergies, 600), quote(b.style, heads), now().getTime()); notify(mail, 'Your quote', `Choose dishes on your page: /?feast=${token}`); emit('quote.asked', { date, heads }); return { token, total: quote(b.style, heads) } })
  const own = (token) => { const e = get('SELECT * FROM events_ WHERE token=?', token); must(e, 'Not found', 404); return e }
  const chosen = (e) => JSON.parse(e.menu).map((d) => get('SELECT name,course,allergens,vegan FROM dishes WHERE id=?', d)).filter(Boolean)
  const theirs = (e) => ({ kitchen: setting('kitchen'), phone: setting('phone'), currency: setting('currency'), name: e.name, occasion: e.occasion, style: e.style, date: e.date, place: e.place, heads: e.heads, veg: e.veg, allergies: e.allergies, total: e.total, deposit: e.deposit, paid: e.paid, state: e.state, tasting: e.tasting, tastingOffered: e.heads >= 50, menu: chosen(e), picked: JSON.parse(e.menu), dishes: dishes(), locked: e.state !== 'asked' && today() >= addDays(e.date, -7) })
  const change = (e, b) => tx(() => {
    must(['asked', 'booked'].includes(e.state), 'Closed', 409)
    must(e.state === 'asked' || today() < addDays(e.date, -7), 'Within a week of the day, please ring', 409)
    if (b.what === 'menu') { const picks = [...new Set(Array.isArray(b.dishes) ? b.dishes.map(String) : [])]; must(picks.length && picks.length <= 6, 'Choose one to six dishes'); const list = picks.map((d) => get('SELECT * FROM dishes WHERE id=? AND live=1', d)); must(list.every(Boolean), 'A dish has gone from the menu', 409); must(!e.veg || list.some((d) => d.course === 'Main' && d.name !== 'Slow lamb shoulder') || !list.some((d) => d.course === 'Main'), 'Add a main your vegetarians can eat', 409); run('UPDATE events_ SET menu=? WHERE id=?', JSON.stringify(picks), e.id) }
    else { must(b.what === 'numbers', 'Unknown action'); const heads = int(b.heads, 'Number of people', 8, 200), veg = int(b.veg || 0, 'Vegetarians', 0, heads); must(booked(e.date, e.id) + heads <= DAY_HEADS, 'The kitchen cannot stretch to that', 409); run('UPDATE events_ SET heads=?, veg=?, allergies=?, total=? WHERE id=?', heads, veg, text(b.allergies, 600), quote(e.style, heads), e.id) }
  })
  const move = (eid, b, user) => tx(() => {
    const e = get('SELECT * FROM events_ WHERE id=?', String(eid)); must(e, 'Not found', 404); must(!['served', 'declined'].includes(e.state), 'Closed', 409)
    if (b.what === 'tasting') { must(e.heads >= 50, 'Tastings are for fifty or more', 409); const date = day(b.date); must(date > today() && date < e.date, 'Between now and the day'); run('UPDATE events_ SET tasting=? WHERE id=?', date, e.id); notify(e.email, `Tasting ${date}`, 'Come hungry.') }
    else if (b.what === 'payment') { const amount = int(b.amount, 'Amount', 1, e.total - e.paid); if (e.state === 'asked') { must(booked(e.date) + e.heads <= DAY_HEADS, 'The kitchen filled up that day', 409); must((e.paid + amount) * 10 >= e.total * 2, 'Twenty percent holds the date'); run("UPDATE events_ SET state='booked', deposit=? WHERE id=?", amount, e.id); notify(e.email, `Booked: ${e.date}`, 'The date is yours.') } run('UPDATE events_ SET paid=paid+? WHERE id=?', amount, e.id) }
    else if (b.what === 'served') { must(e.state === 'booked' && e.date <= today(), 'Not yet', 409); must(e.paid >= e.total, 'Balance owing', 409); run("UPDATE events_ SET state='served' WHERE id=?", e.id) }
    else { must(b.what === 'decline' && e.state === 'asked', 'Money has been taken', 409); run("UPDATE events_ SET state='declined' WHERE id=?", e.id); notify(e.email, 'Sorry', 'We cannot take that date.') }
    audit(user.name, `${b.what} ${e.date} ${e.name}`)
  })

  route('GET', '/api/public/kitchen', 'anyone', () => ({ kitchen: setting('kitchen'), phone: setting('phone'), currency: setting('currency'), styles: STYLES, occasions: OCCASIONS, dishes: dishes(), earliest: addDays(today(), 5) }))
  route('POST', '/api/public/events', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/feast/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/feast/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); change(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/pass', 'staff', () => ({ today: today(), currency: setting('currency'), events: all("SELECT * FROM events_ WHERE state<>'declined' ORDER BY state='served', date").map(({ token, menu, ...e }) => ({ ...e, menu: chosen({ menu }) })), dishes: all('SELECT * FROM dishes ORDER BY course, name') }))
  route('POST', '/api/events/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/dishes', 'staff', ({ body }) => { must(['Start', 'Main', 'Sweet'].includes(body.course), 'Which course?'); const name = str(body.name, 'Dish', 80); must(!get('SELECT 1 FROM dishes WHERE lower(name)=lower(?)', name), 'Already listed', 409); must(body.allergens !== undefined && body.checked, 'Confirm the allergens have been checked'); run('INSERT INTO dishes(id,name,course,allergens,vegan) VALUES(?,?,?,?,?)', id(), name, body.course, text(body.allergens, 200), body.vegan ? 1 : 0) })
  route('POST', '/api/dishes/:id', 'staff', ({ params, body }) => { must(run('UPDATE dishes SET live=? WHERE id=?', body.live ? 1 : 0, params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'menu_and_allergens', description: 'Dishes with their allergens', inputSchema: object({}), run: () => dishes().map(({ id: _, ...d }) => ({ ...d, vegan: !!d.vegan })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Willow and Rye Catering is running: http://localhost:${await build().listen()}`)
