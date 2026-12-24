// Fennel and Fig Kitchen School: cook it once, keep it for life. Ten benches, so
// a class never has more cooks than benches, pairs that share one, gift
// vouchers, allergies per cook, a shopping list and the recipe afterwards.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS lessons(name TEXT PRIMARY KEY, price INTEGER NOT NULL, ingredients TEXT NOT NULL, recipe TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, lesson TEXT NOT NULL REFERENCES lessons(name), date TEXT NOT NULL, time TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', UNIQUE(date, time));
CREATE TABLE IF NOT EXISTS seats(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, session TEXT NOT NULL REFERENCES sessions_(id), name TEXT NOT NULL, email TEXT NOT NULL, cooks INTEGER NOT NULL, benches INTEGER NOT NULL, allergies TEXT NOT NULL, total INTEGER NOT NULL, voucher INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS vouchers(code TEXT PRIMARY KEY, amount INTEGER NOT NULL, left_ INTEGER NOT NULL, expires TEXT NOT NULL);
`
// Ingredients are per bench: quantity, unit, name.
const LESSONS = [['Knife skills', 4500, [[3, '', 'onions'], [4, '', 'carrots'], [1, 'bunch', 'parsley'], [1, '', 'whole chicken']], 'Claw grip, tip on the board, rock the blade. Sharpen little and often.'], ['Fresh pasta night', 5800, [[200, 'g', '00 flour'], [2, '', 'eggs'], [50, 'g', 'butter'], [6, 'leaves', 'sage']], 'A hundred grams of flour to one egg. Knead ten minutes, rest thirty, roll thin.'], ['Curry from scratch', 5500, [[2, '', 'onions'], [30, 'g', 'ginger'], [4, 'cloves', 'garlic'], [400, 'g', 'tomatoes'], [500, 'g', 'chicken thigh']], 'Cook the onions further than you think. Toast whole spices first.'], ['Fish without fear', 6500, [[2, '', 'sea bass'], [1, '', 'lemon'], [40, 'g', 'butter']], 'Dry the skin, hot pan, press for ten seconds, then leave it alone.'], ['Bread Saturday', 7200, [[500, 'g', 'strong flour'], [10, 'g', 'salt'], [7, 'g', 'yeast']], 'Wet dough is fine. Time does the kneading; heat does the crust.'], ['Family cooking', 3800, [[300, 'g', '00 flour'], [200, 'g', 'mozzarella'], [200, 'g', 'tomatoes']], 'Pizza dough, small hands, very hot oven.'], ['Student basics', 3800, [[200, 'g', 'lentils'], [1, '', 'onion'], [400, 'g', 'tomatoes'], [200, 'g', 'rice']], 'One pan dal, rice that does not stick, and a tomato sauce that freezes.'], ['Private dinner lesson', 29000, [[6, '', 'plates of the season']], 'Your menu, agreed with the chef.']]
export const BENCHES = 10, TIMES = ['10:00', '14:00', '18:30']
export const benchesFor = (lesson, cooks) => lesson === 'Private dinner lesson' ? BENCHES : lesson === 'Family cooking' ? Math.ceil(cooks / 2) : cooks
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fennel-and-fig-kitchen-school', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3399), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Fennel and Fig Kitchen School', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM lessons LIMIT 1')) for (const [n, p, i, r] of LESSONS) run('INSERT INTO lessons VALUES(?,?,?,?)', n, p, JSON.stringify(i), r) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const session = (sid) => { const s = get('SELECT s.*, l.price, l.ingredients, l.recipe FROM sessions_ s JOIN lessons l ON l.name=s.lesson WHERE s.id=?', String(sid)); must(s, 'Class not found', 404); return s }
  const used = (sid) => get("SELECT COALESCE(SUM(benches),0) n FROM seats WHERE session=? AND state='booked'", sid).n
  const open = () => all("SELECT s.id, s.lesson, s.date, s.time, l.price FROM sessions_ s JOIN lessons l ON l.name=s.lesson WHERE s.state='open' AND s.date>? ORDER BY s.date, s.time", today()).map((s) => ({ ...s, benches: BENCHES - used(s.id) }))
  const code = () => `FIG-${id().replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()}`
  const spend = (c, amount) => { const v = get('SELECT * FROM vouchers WHERE code=?', String(c).trim().toUpperCase()); must(v && v.expires >= today() && v.left_ > 0, 'That voucher cannot be used', 409); const taken = Math.min(v.left_, amount); run('UPDATE vouchers SET left_=left_-? WHERE code=?', taken, v.code); return { code: v.code, taken } }
  const book = (b) => tx(() => {
    const s = session(b.session); must(s.state === 'open' && s.date > today(), 'That class has closed', 409)
    const cooks = int(b.cooks, 'How many cooks', 1, s.lesson === 'Private dinner lesson' ? 10 : 20), benches = benchesFor(s.lesson, cooks); const free = BENCHES - used(s.id); must(benches <= free, free ? `Only ${free} bench${free > 1 ? 'es' : ''} left` : 'That class is full', 409)
    const total = s.lesson === 'Private dinner lesson' ? s.price : s.price * cooks, mail = email(b.email), token = id() + id()
    const v = b.voucher ? spend(b.voucher, total) : null
    run('INSERT INTO seats(id,token,session,name,email,cooks,benches,allergies,total,voucher,paid) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, s.id, str(b.name, 'Your name', 80), mail, cooks, benches, text(b.allergies, 400), total, v?.taken ?? 0, v && v.taken === total ? 1 : 0)
    notify(mail, `${s.lesson} on ${s.date} at ${s.time}`, `/?bench=${token}`); emit('class.booked', { lesson: s.lesson, cooks }); return { token }
  })
  const own = (token) => { const x = get('SELECT * FROM seats WHERE token=?', token); must(x, 'Not found', 404); return x }
  const theirs = (x) => { const s = session(x.session); return { school: setting('school'), phone: setting('phone'), currency: setting('currency'), name: x.name, lesson: s.lesson, date: s.date, time: s.time, cooks: x.cooks, benches: x.benches, allergies: x.allergies, total: x.total, voucher: x.voucher, due: x.paid ? 0 : x.total - x.voucher, state: x.state, recipe: x.state === 'booked' && s.state === 'cooked' ? s.recipe : '', canCancel: x.state === 'booked' && s.state === 'open' && s.date > addDays(today(), 3) } }
  const cancel = (x) => tx(() => { must(theirs(x).canCancel, `Within three days, please ring ${setting('phone')}`, 409); run("UPDATE seats SET state='cancelled' WHERE id=?", x.id); if (x.voucher) { const c = code(); run('INSERT INTO vouchers VALUES(?,?,?,?)', c, x.voucher, x.voucher, addDays(today(), 365)); notify(x.email, 'Your voucher is back', c) } })
  const shopping = (s) => { const benches = used(s.id); return JSON.parse(s.ingredients).map(([q, unit, name]) => ({ quantity: q * benches, unit, name })) }

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), phone: setting('phone'), currency: setting('currency'), lessons: all('SELECT name, price FROM lessons ORDER BY price, name'), sessions: open() }))
  route('POST', '/api/public/seats', 'anyone', ({ body, req }) => { limit('s:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/bench/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/bench/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); cancel(own(params.token)); return theirs(own(params.token)) })
  route('GET', '/api/kitchen', 'staff', () => ({ today: today(), currency: setting('currency'), lessons: all('SELECT name FROM lessons ORDER BY name').map((l) => l.name), times: TIMES, sessions: all("SELECT id FROM sessions_ WHERE state='open' ORDER BY date, time").map(({ id: sid }) => { const s = session(sid); return { id: s.id, lesson: s.lesson, date: s.date, time: s.time, benches: used(s.id), seats: all("SELECT id,name,email,cooks,benches,allergies,total,voucher,paid FROM seats WHERE session=? AND state='booked' ORDER BY rowid", s.id), shopping: shopping(s) } }), vouchers: all('SELECT * FROM vouchers WHERE left_>0 ORDER BY expires') }))
  route('POST', '/api/sessions', 'staff', ({ body, user }) => tx(() => { must(get('SELECT 1 FROM lessons WHERE name=?', String(body.lesson)), 'Which class?'); const date = day(body.date); must(date > today(), 'A date ahead'); must(TIMES.includes(body.time), 'Morning, afternoon or evening'); must(!get('SELECT 1 FROM sessions_ WHERE date=? AND time=?', date, body.time), 'The kitchen is in use then', 409); run('INSERT INTO sessions_(id,lesson,date,time) VALUES(?,?,?,?)', id(), body.lesson, date, body.time); audit(user.name, `class ${body.lesson} ${date}`) }))
  route('POST', '/api/sessions/:id', 'staff', ({ params, body, user }) => tx(() => { const s = session(params.id); must(s.state === 'open', 'Closed', 409); if (body.what === 'cooked') { must(s.date <= today(), 'Not yet', 409); run("UPDATE sessions_ SET state='cooked' WHERE id=?", s.id); for (const x of all("SELECT email, token FROM seats WHERE session=? AND state='booked'", s.id)) notify(x.email, `Your recipe: ${s.lesson}`, `/?bench=${x.token}`) } else { must(body.what === 'cancel', 'Unknown action'); run("UPDATE sessions_ SET state='cancelled', time=time || ' ' || id WHERE id=?", s.id); for (const x of all("SELECT * FROM seats WHERE session=? AND state='booked'", s.id)) { run("UPDATE seats SET state='cancelled' WHERE id=?", x.id); if (x.voucher) { const c = code(); run('INSERT INTO vouchers VALUES(?,?,?,?)', c, x.voucher, x.voucher, addDays(today(), 365)); notify(x.email, 'Class cancelled: your voucher', c) } else notify(x.email, `${s.lesson} on ${s.date} is cancelled`, x.paid ? 'We will refund you.' : 'Nothing to pay.') } } audit(user.name, `${body.what} ${s.lesson} ${s.date}`) }))
  route('POST', '/api/seats/:id/paid', 'staff', ({ params }) => { must(run("UPDATE seats SET paid=1 WHERE id=? AND paid=0 AND state='booked'", params.id).changes, 'Nothing to take', 409) })
  route('POST', '/api/vouchers', 'staff', ({ body, user }) => { const amount = int(body.amount, 'Amount', 500, 100000), c = code(); run('INSERT INTO vouchers VALUES(?,?,?,?)', c, amount, amount, addDays(today(), 365)); audit(user.name, `voucher ${amount}`); return { code: c } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'classes_with_benches', description: 'Upcoming classes and benches free', inputSchema: object({}), run: () => open().map(({ id: _i, ...s }) => s) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fennel and Fig Kitchen School is running: http://localhost:${await build().listen()}`)
