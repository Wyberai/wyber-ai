// Silvershore Yacht Lessons: learn the ropes, then the tides. Courses with four
// students a boat, weather moves the date rather than losing it, and a logbook
// of days, night hours and miles that counts toward the next certificate.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, kind TEXT NOT NULL, start TEXT NOT NULL, boat TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, kin TEXT NOT NULL, swim INTEGER NOT NULL, medical TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(id), student TEXT NOT NULL REFERENCES students(id), paid INTEGER NOT NULL DEFAULT 0, passed INTEGER, UNIQUE(course, student));
CREATE TABLE IF NOT EXISTS logbook(id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE, date TEXT NOT NULL, days INTEGER NOT NULL, miles INTEGER NOT NULL, night INTEGER NOT NULL, note TEXT NOT NULL, signed TEXT NOT NULL);
`
export const COURSES = { 'Taster sail': { days: 1, pounds: 90, needs: {} }, 'Start yachting': { days: 2, pounds: 260, needs: {} }, 'Competent crew': { days: 5, pounds: 560, needs: {} }, 'Day skipper': { days: 5, pounds: 690, needs: { days: 5, miles: 100, night: 0 } }, 'Night hours': { days: 2, pounds: 240, needs: { days: 2 } }, 'Dinghy basics': { days: 2, pounds: 190, needs: {} }, "Women's week": { days: 5, pounds: 560, needs: {} }, 'Family charter': { days: 2, pounds: 780, needs: {} } }
export const BOATS = ['Kittiwake', 'Merlin']
const BERTHS = 4
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'silvershore-yacht-lessons', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3376), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => {
    defaults(run, { school: 'Silvershore Yacht Lessons', currency: 'GBP', phone: '01234 000000' })
    if (!get('SELECT 1 FROM courses LIMIT 1')) { const t = isoDay((options.now ?? (() => new Date()))()); for (const [n, kind, boat] of [[14, 'Taster sail', 'Kittiwake'], [21, 'Competent crew', 'Merlin'], [35, 'Start yachting', 'Kittiwake'], [49, 'Day skipper', 'Merlin']]) run('INSERT INTO courses(id,kind,start,boat) VALUES(?,?,?,?)', id(), kind, addDays(t, n), boat) }
  } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const taken = (c) => get('SELECT COUNT(*) n FROM places WHERE course=?', c.id).n
  const open = () => all("SELECT * FROM courses WHERE state='open' AND start>? ORDER BY start", today()).map((c) => ({ id: c.id, kind: c.kind, start: c.start, boat: c.boat, days: COURSES[c.kind].days, pounds: COURSES[c.kind].pounds, left: BERTHS - taken(c), note: c.note }))
  const totals = (s) => get('SELECT COALESCE(SUM(days),0) days, COALESCE(SUM(miles),0) miles, COALESCE(SUM(night),0) night FROM logbook WHERE student=?', s.id)
  const short = (s, kind) => { const have = totals(s); return Object.entries(COURSES[kind].needs).filter(([k, n]) => have[k] < n).map(([k, n]) => `${n - have[k]} more ${k === 'night' ? 'night hours' : k}`) }
  const clash = (sid, c) => all('SELECT c.start, c.kind FROM places p JOIN courses c ON c.id=p.course WHERE p.student=? AND c.id<>?', sid, c.id).some((o) => c.start < addDays(o.start, COURSES[o.kind].days) && o.start < addDays(c.start, COURSES[c.kind].days))
  const course = (cid) => { const c = get('SELECT * FROM courses WHERE id=?', String(cid)); must(c, 'No such course', 404); return c }
  const take = (s, c) => { must(c.state === 'open' && c.start > today(), 'That course is closed', 409); must(taken(c) < BERTHS, 'The boat is full', 409); must(!get('SELECT 1 FROM places WHERE course=? AND student=?', c.id, s.id), 'You are already on it', 409); must(!clash(s.id, c), 'You are on another course then', 409); const need = short(s, c.kind); must(!need.length, `Your logbook needs ${need.join(' and ')}`, 409); run('INSERT INTO places(id,course,student) VALUES(?,?,?)', id(), c.id, s.id); notify(s.email, `${c.kind} ${c.start}`, `Your page: /?log=${s.token}`); emit('place.booked', { kind: c.kind }) }
  const enrol = (b) => tx(() => { const c = course(b.course), mail = email(b.email); must(!get('SELECT 1 FROM students WHERE lower(email)=lower(?)', mail), 'You have a page already; book from it', 409); must(b.swim, 'You need to be able to swim 50 metres in a lifejacket'); const s = { id: id(), token: id() + id(), email: mail }; run('INSERT INTO students VALUES(?,?,?,?,?,?,?,?)', s.id, s.token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.kin, 'Emergency contact', 120), 1, text(b.medical, 600)); take(s, c); return { token: s.token } })
  const own = (token) => { const s = get('SELECT * FROM students WHERE token=?', token); must(s, 'Not found', 404); return s }
  const theirs = (s) => ({ school: setting('school'), phone: setting('phone'), currency: setting('currency'), today: today(), name: s.name, totals: totals(s), entries: all('SELECT date,days,miles,night,note,signed FROM logbook WHERE student=? ORDER BY date DESC, rowid DESC', s.id), places: all('SELECT c.kind, c.start, c.boat, c.state, c.note, p.paid, p.passed FROM places p JOIN courses c ON c.id=p.course WHERE p.student=? ORDER BY c.start', s.id).map((p) => ({ ...p, pounds: COURSES[p.kind].pounds })), courses: open().filter((c) => c.left > 0 && !get('SELECT 1 FROM places WHERE course=? AND student=?', c.id, s.id)).map((c) => ({ ...c, needs: short(s, c.kind) })) })

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), phone: setting('phone'), currency: setting('currency'), courses: open(), kinds: Object.entries(COURSES).map(([name, c]) => ({ name, days: c.days, pounds: c.pounds })) }))
  route('POST', '/api/public/students', 'anyone', ({ body, req }) => { limit('s:' + req.socket.remoteAddress, 20); return enrol(body) })
  route('GET', '/api/public/log/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/log/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const s = own(params.token); tx(() => take(s, course(body.course))); return theirs(own(params.token)) })
  route('GET', '/api/harbour', 'staff', () => ({ today: today(), currency: setting('currency'), kinds: Object.keys(COURSES), boats: BOATS, courses: all("SELECT * FROM courses WHERE state<>'done' ORDER BY start").map((c) => ({ ...c, days: COURSES[c.kind].days, people: all('SELECT p.id, p.paid, s.name, s.phone, s.kin, s.medical FROM places p JOIN students s ON s.id=p.student WHERE p.course=?', c.id) })), students: all('SELECT id,name,email FROM students ORDER BY name').map((s) => ({ ...s, totals: totals(s) })) }))
  route('POST', '/api/courses', 'staff', ({ body, user }) => { must(Object.hasOwn(COURSES, body.kind), 'Which course?'); must(BOATS.includes(body.boat), 'Which boat?'); const start = day(body.start); must(start > today(), 'A future date'); must(free(body.boat, start, body.kind), 'That boat is out then', 409); run('INSERT INTO courses(id,kind,start,boat) VALUES(?,?,?,?)', id(), body.kind, start, body.boat); audit(user.name, `added ${body.kind} ${start}`) })
  function free(boat, start, kind, self = '') { return !all("SELECT id, start, kind FROM courses WHERE boat=? AND state<>'done' AND id<>?", boat, self).some((o) => start < addDays(o.start, COURSES[o.kind].days) && o.start < addDays(start, COURSES[kind].days)) }
  const told = (c, subject, body) => { for (const s of all('SELECT s.email FROM places p JOIN students s ON s.id=p.student WHERE p.course=?', c.id)) notify(s.email, subject, body) }
  route('POST', '/api/courses/:id', 'staff', ({ params, body, user }) => tx(() => {
    const c = course(params.id); must(c.state !== 'done', 'Already logged', 409)
    if (body.what === 'weather') { const start = day(body.start); must(start > today(), 'A future date'); must(free(c.boat, start, c.kind, c.id), 'That boat is out then', 409); const note = `Moved from ${c.start}: ${str(body.why, 'Why', 200)}`; run('UPDATE courses SET start=?, note=? WHERE id=?', start, note, c.id); told(c, `${c.kind} now ${start}`, note) }
    else { must(body.what === 'complete', 'Unknown action'); must(addDays(c.start, COURSES[c.kind].days - 1) <= today(), 'Not finished yet', 409); const miles = int(body.miles, 'Miles', 0, 1000), night = int(body.night || 0, 'Night hours', 0, 60), note = text(body.note, 400) || c.kind, passed = new Set(Array.isArray(body.passed) ? body.passed : []); for (const p of all('SELECT * FROM places WHERE course=?', c.id)) { run('UPDATE places SET passed=? WHERE id=?', passed.has(p.id) ? 1 : 0, p.id); run('INSERT INTO logbook VALUES(?,?,?,?,?,?,?,?)', id(), p.student, today(), COURSES[c.kind].days, miles, night, note, user.name) } run("UPDATE courses SET state='done' WHERE id=?", c.id); told(c, 'Your logbook is signed', `${miles} miles added.`) }
    audit(user.name, `${body.what} ${c.kind} ${c.start}`)
  }))
  route('POST', '/api/places/:id', 'staff', ({ params, body }) => tx(() => { const p = get('SELECT * FROM places WHERE id=?', params.id); must(p, 'Not found', 404); if (body.what === 'paid') run('UPDATE places SET paid=1 WHERE id=?', p.id); else { must(body.what === 'remove' && p.passed === null, 'Already on record', 409); run('DELETE FROM places WHERE id=?', p.id) } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'sailing_dates', description: 'Open courses with berths left and price in pounds', inputSchema: object({}), run: () => open().map(({ id: _, note, ...c }) => c) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Silvershore Yacht Lessons is running: http://localhost:${await build().listen()}`)
