// Plateful: neighbours who cook. Cooks post a meal with a number of portions
// and a collection window; neighbours reserve; the cook's kitchen details are
// only shown to someone with a reservation; reviews after collection.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cooks(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, area TEXT NOT NULL, address TEXT NOT NULL, registration TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'applied');
CREATE TABLE IF NOT EXISTS meals(id TEXT PRIMARY KEY, cook TEXT NOT NULL REFERENCES cooks(id), name TEXT NOT NULL, about TEXT NOT NULL, allergens TEXT NOT NULL, price INTEGER NOT NULL, portions INTEGER NOT NULL, date TEXT NOT NULL, opens TEXT NOT NULL, closes TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS plates(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, meal TEXT NOT NULL REFERENCES meals(id), name TEXT NOT NULL, email TEXT NOT NULL, qty INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'reserved', stars INTEGER, words TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'plateful', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3107), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { circle: 'Plateful Elm Ward', currency: 'USD', fee: '10' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['circle', 'currency', 'fee'] })
  const today = () => isoDay(now())
  const clock = () => now().toTimeString().slice(0, 5)

  const taken = (mid) => get("SELECT COALESCE(SUM(qty),0) n FROM plates WHERE meal=? AND state<>'cancelled'", mid).n
  const rating = (cid) => get('SELECT ROUND(AVG(p.stars),1) avg, COUNT(p.stars) n FROM plates p JOIN meals m ON m.id=p.meal WHERE m.cook=?', cid)
  const over = (m) => m.date < today() || (m.date === today() && m.closes <= clock())
  const stage = (m) => (m.off || over(m) || taken(m.id) >= m.portions ? 'gone' : m.date === today() && m.opens <= clock() ? 'ready' : 'cooking')
  // The public list shows the neighbourhood, never the door number.
  const feed = () => all("SELECT m.*, c.name cook_name, c.area FROM meals m JOIN cooks c ON c.id=m.cook WHERE c.state='approved' AND m.off=0 AND m.date>=? ORDER BY m.date, m.opens", today()).filter((m) => !over(m)).map((m) => ({ id: m.id, name: m.name, about: m.about, allergens: m.allergens, price: m.price, date: m.date, opens: m.opens, closes: m.closes, cook: m.cook_name, area: m.area, left: m.portions - taken(m.id), stage: stage(m), rating: rating(m.cook) }))

  const apply = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM cooks WHERE email=?', to), 'That email has already applied', 409); const token = id() + id(); run('INSERT INTO cooks(id,token,name,email,area,address,registration) VALUES(?,?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.area, 'Neighbourhood', 60), str(b.address, 'Collection address', 200), str(b.registration, 'Food registration number', 60)); notify(to, 'Your Plateful kitchen', `/?cook=${token}`); emit('cook.applied', { area: b.area }); return { token } }
  const byCook = (t) => { const c = get('SELECT * FROM cooks WHERE token=?', t); must(c, 'That link does not work', 404); return c }
  const post = (c, b) => { must(c.state === 'approved', 'Your kitchen is not approved yet', 409); const date = day(b.date); must(date >= today() && date <= addDays(today(), 14), 'Within the next two weeks'); must(/^\d\d:\d\d$/.test(b.opens) && /^\d\d:\d\d$/.test(b.closes) && b.closes > b.opens, 'Give a collection window'); run('INSERT INTO meals(id,cook,name,about,allergens,price,portions,date,opens,closes) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), c.id, str(b.name, 'Meal', 80), str(b.about, 'Description', 300), str(b.allergens, 'Allergens (write none if none)', 200), int(b.price, 'Price', 0, 1e6), int(b.portions, 'Portions', 1, 50), date, b.opens, b.closes) }
  const withdraw = (c, mid) => tx(() => { const m = get('SELECT * FROM meals WHERE id=? AND cook=?', String(mid), c.id); must(m && !m.off, 'Meal not found', 404); must(!over(m), 'It is already over', 409); run('UPDATE meals SET off=1 WHERE id=?', m.id); for (const p of all("SELECT * FROM plates WHERE meal=? AND state='reserved'", m.id)) { run("UPDATE plates SET state='cancelled' WHERE id=?", p.id); notify(p.email, `${m.name} is off`, `${c.name} cannot cook it after all.`) } })
  const reserve = (b) => tx(() => { const m = get("SELECT m.*, c.state cook_state, c.email cook_email, c.address FROM meals m JOIN cooks c ON c.id=m.cook WHERE m.id=?", String(b.meal)); must(m && m.cook_state === 'approved', 'Meal not found', 404); must(!m.off && !over(m), 'That meal has gone', 409); const qty = int(b.qty, 'Portions', 1, 4), to = email(b.email), left = m.portions - taken(m.id); must(left >= qty, left ? `Only ${left} left` : 'All gone', 409); must(!get("SELECT 1 FROM plates WHERE meal=? AND email=? AND state<>'cancelled'", m.id, to), 'You already have a plate of this', 409); const token = id() + id(); run('INSERT INTO plates(id,token,meal,name,email,qty) VALUES(?,?,?,?,?,?)', id(), token, m.id, str(b.name, 'Name', 60), to, qty); notify(to, `Your plate: ${m.name}`, `Collect ${m.date} ${m.opens} to ${m.closes} from ${m.address}\n/?plate=${token}`); notify(m.cook_email, `${qty} portion(s) of ${m.name} reserved`, str(b.name, 'Name', 60)); return { token } })

  route('GET', '/api/circle', 'staff', () => ({ currency: setting('currency'), cooks: all("SELECT id, name, email, area, address, registration, state FROM cooks ORDER BY state='applied' DESC, name").map((c) => ({ ...c, rating: rating(c.id) })), meals: feed(), month: get("SELECT COALESCE(SUM(p.qty),0) plates, COALESCE(SUM(p.qty*m.price),0) value FROM plates p JOIN meals m ON m.id=p.meal WHERE p.state<>'cancelled' AND m.date>=?", addDays(today(), -30)), fee: Number(setting('fee')), poor: all("SELECT m.name, c.name cook, p.stars, p.words FROM plates p JOIN meals m ON m.id=p.meal JOIN cooks c ON c.id=m.cook WHERE p.stars<=2 ORDER BY m.date DESC LIMIT 20") }))
  route('POST', '/api/cooks/:id', 'owner', ({ params, body, user }) => tx(() => { const c = get('SELECT * FROM cooks WHERE id=?', params.id); must(c, 'Cook not found', 404); must(['approved', 'paused'].includes(body.state), 'Approve or pause'); run('UPDATE cooks SET state=? WHERE id=?', body.state, c.id); if (body.state === 'paused') for (const m of all('SELECT id FROM meals WHERE cook=? AND off=0 AND date>=?', c.id, today())) { run('UPDATE meals SET off=1 WHERE id=?', m.id); for (const p of all("SELECT * FROM plates WHERE meal=? AND state='reserved'", m.id)) { run("UPDATE plates SET state='cancelled' WHERE id=?", p.id); notify(p.email, 'Your plate is cancelled', 'This kitchen has been paused.') } } audit(user.name, `${body.state} ${c.name}`); notify(c.email, `Your kitchen is ${body.state}`, `/?cook=${c.token}`) }))

  route('GET', '/api/public/feed', 'anyone', () => ({ circle: setting('circle'), currency: setting('currency'), today: today(), meals: feed() }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('plate:' + req.socket.remoteAddress, 20); return reserve(body) })
  route('POST', '/api/public/apply', 'anyone', ({ body, req }) => { limit('apply:' + req.socket.remoteAddress, 8); return apply(body) })
  const kitchen = (c) => ({ circle: setting('circle'), currency: setting('currency'), today: today(), name: c.name, state: c.state, rating: rating(c.id), meals: all('SELECT * FROM meals WHERE cook=? AND date>=? ORDER BY date DESC, opens', c.id, addDays(today(), -14)).map((m) => ({ id: m.id, name: m.name, date: m.date, opens: m.opens, closes: m.closes, portions: m.portions, price: m.price, off: !!m.off, over: over(m), plates: all("SELECT id, name, qty, state, stars, words FROM plates WHERE meal=? AND state<>'cancelled'", m.id) })) })
  route('GET', '/api/public/cook/:token', 'anyone', ({ params }) => kitchen(byCook(params.token)))
  route('POST', '/api/public/cook/:token', 'anyone', ({ params, body, req }) => { limit('cook:' + req.socket.remoteAddress, 40); const c = byCook(params.token); if (body.action === 'post') post(c, body); else if (body.action === 'withdraw') withdraw(c, body.meal); else { must(body.action === 'collected', 'Unknown action'); const r = run("UPDATE plates SET state='collected' WHERE id=? AND state='reserved' AND meal IN (SELECT id FROM meals WHERE cook=? AND date<=?)", String(body.plate), c.id, today()); must(r.changes, 'Not waiting to be collected', 409) } return kitchen(c) })
  const byPlate = (t) => { const p = get('SELECT p.*, m.name meal_name, m.date, m.opens, m.closes, m.price, c.name cook, c.address FROM plates p JOIN meals m ON m.id=p.meal JOIN cooks c ON c.id=m.cook WHERE p.token=?', t); must(p, 'Reservation not found', 404); return p }
  const plate = (p) => ({ circle: setting('circle'), currency: setting('currency'), meal: p.meal_name, cook: p.cook, date: p.date, opens: p.opens, closes: p.closes, qty: p.qty, total: p.qty * p.price, state: p.state, address: p.state === 'cancelled' ? null : p.address, stars: p.stars })
  route('GET', '/api/public/plate/:token', 'anyone', ({ params }) => plate(byPlate(params.token)))
  route('POST', '/api/public/plate/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 20); const p = byPlate(params.token); if (body.action === 'cancel') { must(p.state === 'reserved' && p.date > today(), 'The cook is already shopping: message them', 409); run("UPDATE plates SET state='cancelled' WHERE id=?", p.id) } else { must(p.state === 'collected', 'Review after you have collected it', 409); must(!p.stars, 'Already reviewed', 409); run('UPDATE plates SET stars=?, words=? WHERE id=?', int(body.stars, 'Stars', 1, 5), text(body.words, 300), p.id) } return plate(byPlate(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'meals', description: 'Meals on offer now and coming', inputSchema: object({}), run: () => feed().map(({ id: _, rating: r, ...m }) => ({ ...m, stars: r.avg })) },
    { name: 'kitchens', description: 'Cooks with approval state and rating', inputSchema: object({}), run: () => all('SELECT id, name, area, state FROM cooks ORDER BY name').map(({ id: cid, ...c }) => ({ ...c, rating: rating(cid) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Plateful is running: http://localhost:${await build().listen()}`)
