// Aster Grove Florist School: learn to make it stand up. Courses with dated
// sessions, eight places a class, a waiting list that moves up, a flower order
// worked out from who is coming, and a certificate for finished courses.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courses(name TEXT PRIMARY KEY, kind TEXT NOT NULL, price INTEGER NOT NULL, weeks INTEGER NOT NULL, stems INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(name), date TEXT NOT NULL, time TEXT NOT NULL, flowers TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'open', UNIQUE(date, time));
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, class TEXT NOT NULL REFERENCES classes(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0, attended INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
`
const COURSES = [['Hand tied bouquet', 'Evening', 5500, 1, 24], ['Wreath making', 'Evening', 4800, 1, 30], ['Bridal day', 'Day', 16500, 1, 60], ['Six week basics', 'Evening', 29000, 6, 20], ['Career course', 'Career', 240000, 12, 40], ['Table design', 'Day', 9500, 1, 35], ['Dried flowers', 'Evening', 4200, 1, 25], ['Private party', 'Day', 36000, 1, 120]]
const SEATS = 8
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'aster-grove-florist-school', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3387), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Aster Grove Florist School', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM courses LIMIT 1')) for (const c of COURSES) run('INSERT INTO courses VALUES(?,?,?,?,?)', ...c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const seatsOf = (c) => c.course === 'Private party' ? 1 : SEATS
  const taken = (cid) => get("SELECT COUNT(*) n FROM places WHERE class=? AND state='booked'", cid).n
  const theClass = (cid) => { const c = get('SELECT c.*, k.price, k.weeks, k.stems, k.kind FROM classes c JOIN courses k ON k.name=c.course WHERE c.id=?', String(cid)); must(c, 'Class not found', 404); return c }
  const lastDate = (c) => addDays(c.date, (c.weeks - 1) * 7)
  const upcoming = () => all("SELECT c.*, k.price, k.weeks, k.kind FROM classes c JOIN courses k ON k.name=c.course WHERE c.state='open' AND c.date>? ORDER BY c.date, c.time", today()).map((c) => ({ id: c.id, course: c.course, kind: c.kind, date: c.date, time: c.time, weeks: c.weeks, price: c.price, flowers: c.flowers, left: seatsOf(c) - taken(c.id) }))
  const book = (b) => tx(() => {
    const c = theClass(b.class); must(c.state === 'open' && c.date > today(), 'That class has closed', 409)
    const mail = email(b.email); must(!get("SELECT 1 FROM places WHERE class=? AND email=? AND state<>'cancelled'", c.id, mail), 'You already have a place or are on the list', 409)
    const state = taken(c.id) < seatsOf(c) ? 'booked' : 'waiting', token = id() + id()
    run('INSERT INTO places(id,token,class,name,email,phone,note,state,at) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, c.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), text(b.note, 300), state, now().getTime())
    notify(mail, state === 'booked' ? `Your place on ${c.course}` : `Waiting list: ${c.course}`, `/?place=${token}`); emit('place.taken', { course: c.course, state }); return { token, state }
  })
  const moveUp = (c) => { while (taken(c.id) < seatsOf(c)) { const next = get("SELECT * FROM places WHERE class=? AND state='waiting' ORDER BY at, rowid LIMIT 1", c.id); if (!next) return; run("UPDATE places SET state='booked' WHERE id=?", next.id); notify(next.email, `A place has come up: ${c.course}`, `/?place=${next.token}`) } }
  const own = (token) => { const p = get('SELECT * FROM places WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => { const c = theClass(p.class); const need = c.weeks > 1 ? Math.ceil(c.weeks * .8) : 1; return { school: setting('school'), phone: setting('phone'), currency: setting('currency'), name: p.name, course: c.course, date: c.date, until: lastDate(c), time: c.time, weeks: c.weeks, price: c.price, flowers: c.flowers, state: p.state, paid: !!p.paid, classState: c.state, attended: p.attended, certificate: p.state === 'booked' && c.weeks > 1 && p.attended >= need, waiting: p.state === 'waiting' ? get("SELECT COUNT(*) n FROM places WHERE class=? AND state='waiting' AND (at<? OR (at=? AND rowid<(SELECT rowid FROM places WHERE id=?)))", p.class, p.at, p.at, p.id).n + 1 : 0, canCancel: p.state !== 'cancelled' && c.date > addDays(today(), 7) || p.state === 'waiting' } }
  const cancel = (p) => tx(() => { must(theirs(p).canCancel, `Within a week of the class, please ring ${setting('phone')}`, 409); run("UPDATE places SET state='cancelled' WHERE id=?", p.id); moveUp(theClass(p.class)) })

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), phone: setting('phone'), currency: setting('currency'), courses: all('SELECT name, kind, price, weeks FROM courses ORDER BY price'), classes: upcoming() }))
  route('POST', '/api/public/places', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/place/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/place/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); cancel(own(params.token)); return theirs(own(params.token)) })
  route('GET', '/api/studio', 'staff', () => { const classes = all("SELECT c.*, k.price, k.weeks, k.stems, k.kind FROM classes c JOIN courses k ON k.name=c.course WHERE c.state='open' ORDER BY c.date, c.time").map((c) => ({ ...c, until: lastDate(c), seats: seatsOf(c), people: all("SELECT id,name,email,phone,note,state,paid,attended FROM places WHERE class=? AND state<>'cancelled' ORDER BY state, at, rowid", c.id) })); const horizon = addDays(today(), 7); return { today: today(), currency: setting('currency'), courses: all('SELECT name FROM courses ORDER BY name').map((c) => c.name), classes, order: classes.filter((c) => c.date <= horizon && lastDate(c) >= today()).map((c) => { const n = c.people.filter((p) => p.state === 'booked').length; return { course: c.course, date: c.date, flowers: c.flowers, stems: n * c.stems, people: n } }).filter((o) => o.people) } })
  route('POST', '/api/classes', 'staff', ({ body, user }) => { const course = get('SELECT * FROM courses WHERE name=?', String(body.course)); must(course, 'Which course?'); const date = day(body.date); must(date > today(), 'A date ahead'); must(/^\d\d:\d\d$/.test(body.time), 'Give a time'); must(!get('SELECT 1 FROM classes WHERE date=? AND time=?', date, body.time), 'The studio is in use then', 409); run('INSERT INTO classes(id,course,date,time,flowers) VALUES(?,?,?,?,?)', id(), course.name, date, body.time, text(body.flowers, 200)); audit(user.name, `class ${course.name} ${date}`) })
  route('POST', '/api/classes/:id/cancel', 'staff', ({ params, user }) => tx(() => { const c = theClass(params.id); must(c.state === 'open', 'Already cancelled', 409); run("UPDATE classes SET state='cancelled' WHERE id=?", c.id); for (const p of all("SELECT * FROM places WHERE class=? AND state<>'cancelled'", c.id)) { run("UPDATE places SET state='cancelled' WHERE id=?", p.id); notify(p.email, `${c.course} on ${c.date} is cancelled`, p.paid ? 'We will refund you.' : 'Nothing to pay.') } audit(user.name, `cancelled ${c.course}`) }))
  route('POST', '/api/places/:id', 'staff', ({ params, body }) => tx(() => { const p = get('SELECT * FROM places WHERE id=?', params.id); must(p && p.state !== 'cancelled', 'Not found', 404); const c = theClass(p.class); if (body.what === 'paid') { must(p.state === 'booked' && !p.paid, 'Nothing to take', 409); run('UPDATE places SET paid=1 WHERE id=?', p.id) } else if (body.what === 'attended') { must(p.state === 'booked' && c.date <= today(), 'Not yet', 409); const held = Math.min(c.weeks, Math.floor((Date.parse(today()) - Date.parse(c.date)) / (7 * 86400000)) + 1); must(p.attended < held, 'Already marked', 409); run('UPDATE places SET attended=attended+1 WHERE id=?', p.id) } else { must(body.what === 'remove', 'Unknown action'); run("UPDATE places SET state='cancelled' WHERE id=?", p.id); moveUp(c) } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'open_classes', description: 'Upcoming classes with places left', inputSchema: object({}), run: () => upcoming().map(({ id: _i, ...c }) => c) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Aster Grove Florist School is running: http://localhost:${await build().listen()}`)
