// Quillon Music School: lessons that end with a gig. A free trial, a weekly slot
// that stays yours in one of six rooms, a register the tutor marks, practice
// notes home, a monthly bill from the lessons given, and the termly show.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, instrument TEXT NOT NULL, price INTEGER NOT NULL, size INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tutors(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, instruments TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pupils(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, course TEXT NOT NULL REFERENCES courses(id), name TEXT NOT NULL, email TEXT NOT NULL, contact TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, room INTEGER, tutor TEXT REFERENCES tutors(id), trial TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'trial', show TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS register(pupil TEXT NOT NULL REFERENCES pupils(id) ON DELETE CASCADE, date TEXT NOT NULL, mark TEXT NOT NULL, practise TEXT NOT NULL, fee INTEGER NOT NULL, PRIMARY KEY(pupil, date));
CREATE TABLE IF NOT EXISTS bills(id TEXT PRIMARY KEY, pupil TEXT NOT NULL REFERENCES pupils(id) ON DELETE CASCADE, month TEXT NOT NULL, lessons INTEGER NOT NULL, total INTEGER NOT NULL, paid TEXT, UNIQUE(pupil, month));
`
const COURSES = [['Guitar beginners', 'Guitar', 2400, 1], ['Piano grades', 'Piano', 3200, 1], ['Drum kit', 'Drums', 3000, 1], ['Singing', 'Voice', 3000, 1], ['Ukulele group', 'Guitar', 900, 8], ['Adult band', 'Drums', 1200, 6], ['Music theory', 'Piano', 1400, 6], ['Summer week', 'Voice', 1800, 12]]
const ROOMS = 6
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const TIMES = ['15:30', '16:15', '17:00', '17:45', '18:30', '19:15']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'quillon-music-school', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3318), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Quillon Music School', currency: 'GBP', showdate: '', showname: 'Termly show' }); if (!get('SELECT 1 FROM courses LIMIT 1')) { for (const c of COURSES) run('INSERT INTO courses VALUES(?,?,?,?,?)', id(), ...c); for (const [n, i] of [['Tutor A', 'Guitar,Voice'], ['Tutor B', 'Piano,Voice'], ['Tutor C', 'Drums,Guitar']]) run('INSERT INTO tutors VALUES(?,?,?)', id(), n, i) } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'showdate', 'showname'] })
  const today = () => isoDay(now())
  const weekday = (d) => new Date(d + 'T12:00:00').getDay()
  const course = (cid) => { const c = get('SELECT * FROM courses WHERE id=?', String(cid)); must(c, 'Choose a course', 404); return c }
  // A group shares one room and tutor; a one-to-one needs both to itself.
  const place = (c, wd, time, except = '') => {
    const here_ = all("SELECT course, room, tutor FROM pupils WHERE weekday=? AND time=? AND state IN ('trial','on') AND id<>?", wd, time, except)
    const mates = here_.filter((p) => p.course === c.id)
    if (c.size > 1 && mates.length && mates.length < c.size) return { room: mates[0].room, tutor: mates[0].tutor }
    if (c.size > 1 && mates.length) return null
    const room = Array.from({ length: ROOMS }, (_, i) => i + 1).find((r) => !here_.some((p) => p.room === r))
    const tutor = all('SELECT * FROM tutors ORDER BY name').find((t) => t.instruments.split(',').includes(c.instrument) && !here_.some((p) => p.tutor === t.id))
    return room && tutor ? { room, tutor: tutor.id } : null
  }
  const slots = (c) => [1, 2, 3, 4, 5, 6].flatMap((wd) => TIMES.filter((t) => place(c, wd, t)).map((time) => ({ weekday: wd, time })))
  const nextOn = (wd) => { for (let i = 1; i <= 8; i++) { const d = addDays(today(), i); if (weekday(d) === wd) return d } }
  const pupil = (pid) => { const p = get('SELECT * FROM pupils WHERE id=?', String(pid)); must(p, 'Pupil not found', 404); return p }
  const trial = (b) => tx(() => {
    const c = course(b.course), wd = int(b.weekday, 'Day', 1, 6), where = TIMES.includes(b.time) && place(c, wd, b.time)
    must(where, 'That slot has just gone', 409)
    const token = id() + id(), mail = email(b.email), date = nextOn(wd)
    run('INSERT INTO pupils(id,token,course,name,email,contact,weekday,time,room,tutor,trial) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, c.id, str(b.name, 'Pupil’s name', 60), mail, str(b.contact, 'Your phone', 40), wd, b.time, where.room, where.tutor, date)
    notify(mail, `Free trial: ${date} at ${b.time}`, `Room ${where.room}. Bring nothing but yourself.`)
    emit('trial.booked', { date, course: c.name })
    return { token }
  })
  const mark = (pid, b, user) => tx(() => {
    const p = pupil(pid), c = course(p.course), date = day(b.date)
    must(['trial', 'on'].includes(p.state), 'Not attending', 409); must(date <= today() && weekday(date) === p.weekday, 'Mark a lesson that has happened on their day', 409)
    must(['here', 'absent', 'cancelled'].includes(b.mark), 'Unknown mark')
    must(!get('SELECT 1 FROM bills WHERE pupil=? AND month=?', p.id, date.slice(0, 7)), 'That month is already billed', 409)
    // Cancelled by the school, or the free trial, costs nothing.
    const fee = b.mark === 'cancelled' || date === p.trial ? 0 : c.price
    run('INSERT INTO register VALUES(?,?,?,?,?) ON CONFLICT(pupil,date) DO UPDATE SET mark=excluded.mark, practise=excluded.practise, fee=excluded.fee', p.id, date, b.mark, text(b.practise, 400), fee)
    audit(user.name, `marked ${p.name} ${b.mark}`)
  })
  const bill = (month) => tx(() => { must(/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month < today().slice(0, 7), 'Bill a month that has finished'); let made = 0; for (const r of all("SELECT pupil, COUNT(*) n, SUM(fee) total FROM register WHERE substr(date,1,7)=? AND fee>0 GROUP BY pupil", month)) { if (get('SELECT 1 FROM bills WHERE pupil=? AND month=?', r.pupil, month)) continue; run('INSERT INTO bills VALUES(?,?,?,?,?,NULL)', id(), r.pupil, month, r.n, r.total); const p = pupil(r.pupil); notify(p.email, `Lessons for ${month}`, `${r.n} lesson(s), on your page.`); made++ } return { made } })
  const own = (token) => { const p = get('SELECT * FROM pupils WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ school: setting('school'), currency: setting('currency'), name: p.name, course: course(p.course).name, day: DAYS[p.weekday], time: p.time, room: p.room, tutor: get('SELECT name FROM tutors WHERE id=?', p.tutor)?.name, trial: p.trial, state: p.state, show: setting('showdate') && { name: setting('showname'), date: setting('showdate'), piece: p.show }, lessons: all('SELECT date, mark, practise FROM register WHERE pupil=? ORDER BY date DESC LIMIT 12', p.id), bills: all('SELECT month, lessons, total, paid FROM bills WHERE pupil=? ORDER BY month DESC', p.id) })

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), currency: setting('currency'), show: setting('showdate') && { name: setting('showname'), date: setting('showdate') }, days: DAYS, courses: all('SELECT * FROM courses ORDER BY rowid').map((c) => ({ ...c, slots: slots(c) })) }))
  route('POST', '/api/public/pupils', 'anyone', ({ body, req }) => { limit('t:' + req.socket.remoteAddress, 20); return trial(body) })
  route('GET', '/api/public/pupil/:token', 'anyone', ({ params, req }) => { limit('p:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/pupil/:token', 'anyone', ({ params, body, req }) => { limit('pw:' + req.socket.remoteAddress, 20); const p = own(params.token); if (body.what === 'stay') { must(p.state === 'trial', 'Already decided', 409); run("UPDATE pupils SET state='on' WHERE id=?", p.id); emit('pupil.joined', {}) } else if (body.what === 'stop') { must(['trial', 'on'].includes(p.state), 'Already stopped', 409); run("UPDATE pupils SET state='left' WHERE id=?", p.id) } else { must(body.what === 'show' && p.state === 'on' && setting('showdate'), 'No show to join', 409); run('UPDATE pupils SET show=? WHERE id=?', text(body.piece, 120), p.id) } return theirs(own(params.token)) })
  route('GET', '/api/school', 'staff', () => ({ today: today(), currency: setting('currency'), days: DAYS, showdate: setting('showdate'), showname: setting('showname'), tutors: all('SELECT * FROM tutors ORDER BY name'), pupils: all("SELECT p.id, p.name, p.email, p.contact, p.weekday, p.time, p.room, p.trial, p.state, p.show, c.name course, t.name tutor FROM pupils p JOIN courses c ON c.id=p.course JOIN tutors t ON t.id=p.tutor WHERE p.state<>'left' ORDER BY p.weekday, p.time, p.room").map((p) => ({ ...p, marks: all('SELECT date, mark FROM register WHERE pupil=? ORDER BY date DESC LIMIT 4', p.id) })), bills: all('SELECT b.*, p.name FROM bills b JOIN pupils p ON p.id=b.pupil ORDER BY b.month DESC, p.name') }))
  route('POST', '/api/pupils/:id/mark', 'staff', ({ params, body, user }) => mark(params.id, body, user))
  route('POST', '/api/bills', 'owner', ({ body }) => bill(body.month))
  route('POST', '/api/bills/:id/paid', 'owner', ({ params }) => { const b = get('SELECT * FROM bills WHERE id=?', params.id); must(b, 'Not found', 404); run('UPDATE bills SET paid=? WHERE id=?', b.paid ? null : today(), b.id) })
  route('POST', '/api/tutors', 'owner', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM tutors WHERE name=?', name), 'Already added', 409); run('INSERT INTO tutors VALUES(?,?,?)', id(), name, str(body.instruments, 'Instruments', 100)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'room_timetable', description: 'Which rooms are used when, by course and tutor. No pupil names.', inputSchema: object({}), run: () => all("SELECT p.weekday, p.time, p.room, c.name course, t.name tutor, COUNT(*) pupils FROM pupils p JOIN courses c ON c.id=p.course JOIN tutors t ON t.id=p.tutor WHERE p.state IN ('trial','on') GROUP BY p.weekday, p.time, p.room ORDER BY p.weekday, p.time").map((r) => ({ ...r, weekday: DAYS[r.weekday] })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Quillon Music School is running: http://localhost:${await build().listen()}`)
