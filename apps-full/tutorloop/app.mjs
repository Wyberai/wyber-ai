// Tutorloop: private tutoring. Weekly lessons that cannot overlap, notes and
// homework for families, late-cancellation charges and monthly statements.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL, rate INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id), tutor_id TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, minutes INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', charge INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', homework TEXT NOT NULL DEFAULT '', private TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id), amount INTEGER NOT NULL, date TEXT NOT NULL, method TEXT NOT NULL);
`
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tutorloop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3042), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { business: 'Loop Tutoring', currency: 'USD', notice: '24' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['business', 'currency', 'notice'] })
  const today = () => isoDay(now())

  const student = (sid) => { const s = get('SELECT * FROM students WHERE id=?', String(sid)); must(s, 'Student not found', 404); return s }
  const lesson = (lid) => { const l = get('SELECT l.*, s.name student, s.rate FROM lessons l JOIN students s ON s.id=l.student_id WHERE l.id=?', String(lid)); must(l, 'Lesson not found', 404); return l }
  const price = (s, minutes) => Math.round(s.rate * minutes / 60)
  const balance = (sid) => get('SELECT COALESCE(SUM(charge),0) n FROM lessons WHERE student_id=?', sid).n - get('SELECT COALESCE(SUM(amount),0) n FROM payments WHERE student_id=?', sid).n
  const overlap = (tutor, date, time, minutes, skip = '') => all("SELECT l.*, s.name student FROM lessons l JOIN students s ON s.id=l.student_id WHERE tutor_id=? AND date=? AND l.id<>? AND state IN ('booked','taught','noted')", tutor, date, skip).find((o) => mins(time) < mins(o.time) + o.minutes && mins(o.time) < mins(time) + minutes)
  // A weekly series is booked whole or not at all.
  const book = (b, user) => tx(() => {
    const s = student(b.studentId)
    must(s.active, 'That student has stopped', 409)
    const date = day(b.date), weeks = int(b.weeks ?? 1, 'Weeks', 1, 26), minutes = int(b.minutes, 'Minutes', 15, 240)
    must(/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time), 'Time must look like 16:30')
    must(date >= today(), 'Choose today or later')
    const tutor = user.role === 'owner' && b.tutorId ? String(b.tutorId) : user.id
    must(get('SELECT 1 FROM users WHERE id=?', tutor), 'Unknown tutor')
    for (let w = 0; w < weeks; w++) {
      const d = addDays(date, w * 7)
      const clash = overlap(tutor, d, b.time, minutes)
      must(!clash, `${d} clashes with ${clash?.student} at ${clash?.time}`, 409)
      run('INSERT INTO lessons(id,student_id,tutor_id,date,time,minutes) VALUES(?,?,?,?,?,?)', id(), s.id, tutor, d, b.time, minutes)
    }
    return { booked: weeks }
  })
  const mine = (l, user) => must(user.role === 'owner' || l.tutor_id === user.id, 'That is another tutor’s lesson', 403)
  const finish = (lid, b, user) => tx(() => {
    const l = lesson(lid)
    mine(l, user)
    must(['booked', 'taught', 'noted'].includes(l.state), 'This lesson was cancelled', 409)
    must(l.date <= today(), 'It has not happened yet', 409)
    const notes = text(b.notes, 3000), homework = text(b.homework, 1000), charge = l.state === 'booked' ? price(student(l.student_id), l.minutes) : l.charge
    run('UPDATE lessons SET state=?, charge=?, notes=?, homework=?, private=? WHERE id=?', notes ? 'noted' : 'taught', charge, notes, homework, text(b.private, 3000), l.id)
    if (notes && l.state !== 'noted') { const s = student(l.student_id); notify(s.email, `${s.name}: notes from ${l.date}`, `Read them at /?family=${s.token}`); emit('lesson.noted', { student: s.name }) }
  })
  const noShow = (lid, user) => tx(() => { const l = lesson(lid); mine(l, user); must(l.state === 'booked' && l.date <= today(), 'Only a past booked lesson can be missed', 409); run("UPDATE lessons SET state='missed', charge=? WHERE id=?", price(student(l.student_id), l.minutes), l.id) })
  // Cancelling inside the notice period is charged; the tutor cancelling never is.
  const cancel = (lid, byFamily, who) => tx(() => {
    const l = lesson(lid)
    must(l.state === 'booked', 'Only a booked lesson can be cancelled', 409)
    const hours = (new Date(`${l.date}T${l.time}:00`) - now()) / 36e5
    must(!byFamily || hours > 0, 'It has already started', 409)
    const late = byFamily && hours < Number(setting('notice'))
    run('UPDATE lessons SET state=?, charge=? WHERE id=?', late ? 'late cancel' : 'cancelled', late ? price(student(l.student_id), l.minutes) : 0, l.id)
    audit(who, `cancelled ${l.student} on ${l.date}`)
    return { charged: late }
  })
  const pay = (sid, b, user) => tx(() => { const s = student(sid); must(['bank', 'cash', 'card'].includes(b.method), 'How was it paid?'); const a = int(b.amount, 'Amount', -1e9, 1e9); must(a !== 0, 'Enter an amount'); run('INSERT INTO payments VALUES(?,?,?,?,?)', id(), s.id, a, today(), b.method); audit(user.name, `payment from ${s.name}`) })
  const students = (user) => all('SELECT * FROM students ORDER BY active DESC, name').map(({ token, ...s }) => ({ ...s, ...(user.role === 'owner' ? { balance: balance(s.id) } : { rate: undefined, email: undefined }), next: get("SELECT date, time FROM lessons WHERE student_id=? AND state='booked' AND date>=? ORDER BY date, time LIMIT 1", s.id, today()) ?? null }))
  const week = (from, user) => all(`SELECT l.id, l.date, l.time, l.minutes, l.state, l.notes, l.homework, l.private, l.tutor_id, s.name student, s.subject, u.name tutor FROM lessons l JOIN students s ON s.id=l.student_id LEFT JOIN users u ON u.id=l.tutor_id WHERE l.date>=? AND l.date<? ${user.role === 'owner' ? '' : 'AND l.tutor_id=?'} ORDER BY l.date, l.time`, from, addDays(from, 7), ...(user.role === 'owner' ? [] : [user.id]))
  const toWrite = (user) => all(`SELECT l.id, l.date, l.time, s.name student FROM lessons l JOIN students s ON s.id=l.student_id WHERE l.date<=? AND l.state IN ('booked','taught') ${user.role === 'owner' ? '' : 'AND l.tutor_id=?'} ORDER BY l.date`, today(), ...(user.role === 'owner' ? [] : [user.id]))

  route('GET', '/api/students', 'staff', ({ user }) => students(user))
  route('POST', '/api/students', 'owner', ({ body }) => { const sid = id(); run('INSERT INTO students(id,token,name,parent,email,subject,rate) VALUES(?,?,?,?,?,?,?)', sid, id() + id(), str(body.name, 'Student', 100), str(body.parent, 'Parent or carer', 100), email(body.email), str(body.subject, 'Subject', 80), int(body.rate, 'Hourly rate', 0, 1e8)); return { id: sid } })
  route('GET', '/api/students/:id', 'owner', ({ params }) => { const s = student(params.id); return { ...s, balance: balance(s.id), lessons: all('SELECT date, time, minutes, state, charge FROM lessons WHERE student_id=? ORDER BY date DESC LIMIT 40', s.id), payments: all('SELECT amount, date, method FROM payments WHERE student_id=? ORDER BY date DESC LIMIT 40', s.id) } })
  route('POST', '/api/students/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body, user))
  route('POST', '/api/students/:id/active', 'owner', ({ params, body }) => { const s = student(params.id); tx(() => { run('UPDATE students SET active=? WHERE id=?', body.on ? 1 : 0, s.id); if (!body.on) run("UPDATE lessons SET state='cancelled' WHERE student_id=? AND state='booked' AND date>=?", s.id, today()) }) })
  route('GET', '/api/week', 'staff', ({ query, user }) => ({ lessons: week(query.from ? day(query.from) : today(), user), toWrite: toWrite(user) }))
  route('POST', '/api/lessons', 'staff', ({ body, user }) => book(body, user))
  route('POST', '/api/lessons/:id/finish', 'staff', ({ params, body, user }) => finish(params.id, body, user))
  route('POST', '/api/lessons/:id/missed', 'staff', ({ params, user }) => noShow(params.id, user))
  route('POST', '/api/lessons/:id/cancel', 'staff', ({ params, body, user }) => { mine(lesson(params.id), user); return cancel(params.id, !!body.byFamily, user.name) })

  const byToken = (t) => { const s = get('SELECT * FROM students WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const family = (s) => ({ business: setting('business'), currency: setting('currency'), notice: Number(setting('notice')), name: s.name, subject: s.subject, balance: balance(s.id), upcoming: all("SELECT id, date, time, minutes FROM lessons WHERE student_id=? AND state='booked' AND date>=? ORDER BY date, time LIMIT 12", s.id, today()), past: all("SELECT date, state, notes, homework, charge FROM lessons WHERE student_id=? AND state<>'booked' ORDER BY date DESC, time DESC LIMIT 12", s.id) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params }) => family(byToken(params.token)))
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body }) => { const s = byToken(params.token); const l = lesson(body.lesson); must(l.student_id === s.id, 'Lesson not found', 404); cancel(l.id, true, s.parent); emit('lesson.cancelled', { student: s.name, date: l.date }); return family(s) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'week', description: 'Lessons for the next seven days and ones needing notes', inputSchema: object({ from: { type: 'string' } }), run: (a, _c, user) => ({ lessons: week(a.from ? day(a.from) : today(), user), toWrite: toWrite(user) }) },
    { name: 'students', description: 'Students with their next lesson', inputSchema: object({}), run: (_a, _c, user) => students(user) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tutorloop is running: http://localhost:${await build().listen()}`)
