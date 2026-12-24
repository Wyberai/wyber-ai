// Granite Peak Climbing: first rope, first summit of the wall. Instructor led
// sessions with fixed ratios, a signed waiver (a guardian's for under 18s) before
// anyone climbs, and your own card once a belay test is passed.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, places INTEGER NOT NULL, minage INTEGER NOT NULL, maxage INTEGER NOT NULL, days TEXT NOT NULL, time TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS climbers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, born TEXT NOT NULL, email TEXT NOT NULL, guardian TEXT NOT NULL DEFAULT '', waiver TEXT, belay TEXT, passuntil TEXT);
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(id), date TEXT NOT NULL, climber TEXT NOT NULL REFERENCES climbers(id) ON DELETE CASCADE, state TEXT NOT NULL DEFAULT 'booked', UNIQUE(course, date, climber));
CREATE TABLE IF NOT EXISTS entries(climber TEXT NOT NULL REFERENCES climbers(id) ON DELETE CASCADE, at TEXT NOT NULL);
`
const COURSES = [['Taster hour', 1800, 8, 8, 99, '0,1,2,3,4,5,6', '18:00'], ['Belay course', 6000, 6, 14, 99, '2,6', '19:00'], ['Kids club', 1200, 10, 6, 15, '6,3', '10:00'], ['Lead course', 9500, 4, 16, 99, '4', '19:00']]
export const age = (born, on) => Number(on.slice(0, 4)) - Number(born.slice(0, 4)) - (on.slice(5) < born.slice(5) ? 1 : 0)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'granite-peak-climbing', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3338), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { wall: 'Granite Peak Climbing', currency: 'GBP', monthly: '4200', rules: 'Climbing carries a risk of injury. I will follow staff instructions and check my knot and belay every time.' }); if (!get('SELECT 1 FROM courses LIMIT 1')) for (const c of COURSES) run('INSERT INTO courses VALUES(?,?,?,?,?,?,?,?)', id(), ...c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['wall', 'currency', 'monthly', 'rules'] })
  const today = () => isoDay(now())
  const taken = (cid, date) => get("SELECT COUNT(*) n FROM places WHERE course=? AND date=? AND state<>'cancelled'", cid, date).n
  const sessions = () => Array.from({ length: 21 }, (_, i) => addDays(today(), i + 1)).flatMap((date) => all('SELECT * FROM courses ORDER BY time').filter((c) => c.days.split(',').includes(String(new Date(date + 'T12:00:00').getDay()))).map((c) => ({ course: c.id, name: c.name, date, time: c.time, left: c.places - taken(c.id, date) })))
  const climber = (cid) => { const c = get('SELECT * FROM climbers WHERE id=?', String(cid)); must(c, 'Climber not found', 404); return c }
  const signUp = (b) => tx(() => { const born = day(b.born); must(born < today(), 'Check the date of birth'); const mail = email(b.email), minor = age(born, today()) < 18; const guardian = text(b.guardian, 80); must(!minor || guardian, 'A parent or guardian must sign for under 18s'); must(b.agree === true || b.agree === 'on', 'Please agree to the wall rules'); const token = id() + id(); run('INSERT INTO climbers(id,token,name,born,email,guardian,waiver) VALUES(?,?,?,?,?,?,?)', id(), token, str(b.name, 'Climber’s name', 80), born, mail, minor ? guardian : '', today()); notify(mail, 'Your climbing page', `Book and show this at the desk: /?me=${token}`); emit('climber.added', {}); return { token } })
  const book = (c, b) => tx(() => { const s = sessions().find((x) => x.course === b.course && x.date === b.date); must(s, 'No session then', 404); const course = get('SELECT * FROM courses WHERE id=?', s.course), a = age(c.born, s.date); must(a >= course.minage && a <= course.maxage, `${course.name} is for ages ${course.minage}${course.maxage < 99 ? ` to ${course.maxage}` : ' and over'}`, 409); must(course.name !== 'Lead course' || c.belay, 'Pass the belay test first', 409); const old = get('SELECT * FROM places WHERE course=? AND date=? AND climber=?', s.course, s.date, c.id); must(!old || old.state === 'cancelled', 'Already booked', 409); must(s.left > 0, 'That session is full', 409); if (old) run('DELETE FROM places WHERE id=?', old.id); run('INSERT INTO places(id,course,date,climber) VALUES(?,?,?,?)', id(), s.course, s.date, c.id); emit('place.booked', { date: s.date }) })
  // Free climbing needs a waiver, a passed belay test (or 18+ bouldering) and no lapsed pass.
  const admit = (c, how, user) => tx(() => { must(c.waiver, 'No waiver on file', 409); if (how === 'pass') must(c.passuntil && c.passuntil >= today(), 'Their pass has run out', 409); else must(how === 'day', 'Pass or day entry'); must(c.belay || age(c.born, today()) >= 18, 'Under 18s need the belay sign-off or a booked session', 409); run('INSERT INTO entries VALUES(?,?)', c.id, now().toISOString()); audit(user.name, `admitted ${c.name}`) })
  const own = (token) => { const c = get('SELECT * FROM climbers WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ wall: setting('wall'), currency: setting('currency'), today: today(), name: c.name, belay: c.belay, passuntil: c.passuntil, monthly: Number(setting('monthly')), sessions: sessions(), places: all("SELECT p.id, p.date, p.state, x.name, x.time, x.price FROM places p JOIN courses x ON x.id=p.course WHERE p.climber=? AND p.date>=? AND p.state<>'cancelled' ORDER BY p.date", c.id, today()) })

  route('GET', '/api/public/wall', 'anyone', () => ({ wall: setting('wall'), currency: setting('currency'), rules: setting('rules'), monthly: Number(setting('monthly')), courses: all('SELECT name, price, minage, maxage FROM courses ORDER BY rowid') }))
  route('POST', '/api/public/climbers', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return signUp(body) })
  route('GET', '/api/public/climber/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/climber/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const c = own(params.token); if (body.what === 'book') book(c, body); else { must(body.what === 'cancel', 'Unknown action'); must(run("UPDATE places SET state='cancelled' WHERE id=? AND climber=? AND state='booked' AND date>?", String(body.place), c.id, today()).changes, 'Please ring us', 409) } return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), register: all("SELECT p.id, p.state, x.name course, x.time, c.name, c.born, c.guardian FROM places p JOIN courses x ON x.id=p.course JOIN climbers c ON c.id=p.climber WHERE p.date=? AND p.state<>'cancelled' ORDER BY x.time, c.name", today()).map((r) => ({ ...r, age: age(r.born, today()) })), climbers: all('SELECT id, name, born, guardian, waiver, belay, passuntil, (SELECT COUNT(*) FROM entries e WHERE e.climber=climbers.id) visits FROM climbers ORDER BY name').map((c) => ({ ...c, age: age(c.born, today()) })), inToday: get('SELECT COUNT(*) n FROM entries WHERE substr(at,1,10)=?', now().toISOString().slice(0, 10)).n }))
  route('POST', '/api/places/:id/came', 'staff', ({ params }) => { must(run("UPDATE places SET state='came' WHERE id=? AND date=? AND state='booked'", params.id, today()).changes, 'Not on today’s register', 409) })
  route('POST', '/api/climbers/:id', 'staff', ({ params, body, user }) => { const c = climber(params.id); if (body.what === 'belay') { must(age(c.born, today()) >= 14, 'Belaying starts at 14', 409); run('UPDATE climbers SET belay=? WHERE id=?', today(), c.id); audit(user.name, `signed off ${c.name} to belay`) } else if (body.what === 'pass') { const from = c.passuntil && c.passuntil > today() ? c.passuntil : today(); run('UPDATE climbers SET passuntil=? WHERE id=?', addDays(from, 30), c.id); audit(user.name, `sold a monthly pass to ${c.name}`) } else { must(body.what === 'admit', 'Unknown action'); admit(c, body.how, user) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'session_places', description: 'Instructor sessions in the next three weeks and places left. No climber details.', inputSchema: object({}), run: () => sessions().map((s) => ({ session: s.name, date: s.date, time: s.time, left: s.left })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Granite Peak Climbing is running: http://localhost:${await build().listen()}`)
