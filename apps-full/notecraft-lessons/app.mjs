// Notecraft Lessons: instruments for hire with lessons. Each instrument is a
// numbered unit that is in store, out on hire or in repair; hire runs by the
// month with a deposit; lessons clash-check the teacher; charges are raised
// monthly and returns settle the deposit.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS units(id TEXT PRIMARY KEY, tag TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, size TEXT NOT NULL, monthly INTEGER NOT NULL, deposit INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'in store', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, payer TEXT NOT NULL, email TEXT NOT NULL, instrument TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hires(id TEXT PRIMARY KEY, unit TEXT NOT NULL REFERENCES units(id), student TEXT NOT NULL REFERENCES students(id), started TEXT NOT NULL, ended TEXT, monthly INTEGER NOT NULL, deposit INTEGER NOT NULL, returned_deposit INTEGER);
CREATE TABLE IF NOT EXISTS teachers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, teaches TEXT NOT NULL, fee INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, student TEXT NOT NULL, teacher TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, minutes INTEGER NOT NULL, fee INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS charges(id TEXT PRIMARY KEY, student TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL, due TEXT NOT NULL, paid TEXT, key TEXT UNIQUE);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'notecraft-lessons', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3172), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { school: 'Notecraft Lessons', currency: 'USD', noticeHours: '24' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM units').length) { for (const [t, k, s, m, d] of [['VN-01', 'Violin', 'half', 1800, 6000], ['VN-02', 'Violin', 'full', 2200, 8000], ['CL-01', 'Clarinet', 'full', 2800, 10000], ['CE-01', 'Cello', 'three quarter', 3500, 15000], ['GT-01', 'Guitar', 'half', 1400, 4000]]) run('INSERT INTO units(id,tag,kind,size,monthly,deposit) VALUES(?,?,?,?,?,?)', id(), t, k, s, m, d); run('INSERT INTO teachers VALUES(?,?,?,?)', id(), 'Ms Adler', 'Violin, Cello', 3600); run('INSERT INTO teachers VALUES(?,?,?,?)', id(), 'Mr Osei', 'Clarinet, Guitar', 3200) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'noticeHours'] })
  const today = () => isoDay(now())
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const clock = (v) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)), 'A time like 16:30'); return String(v) }
  const student = (sid) => { const s = get('SELECT * FROM students WHERE id=?', String(sid)); must(s, 'Student not found', 404); return s }
  const unit = (uid) => { const u = get('SELECT * FROM units WHERE id=?', String(uid)); must(u, 'Instrument not found', 404); return u }
  const owed = (sid) => get('SELECT COALESCE(SUM(amount),0) n FROM charges WHERE student=? AND paid IS NULL', sid).n
  const charge = (sid, label, amount, key) => run('INSERT OR IGNORE INTO charges(id,student,label,amount,due,key) VALUES(?,?,?,?,?,?)', id(), sid, label, amount, today(), key).changes

  const hire = (b, user) => tx(() => { const u = unit(b.unit), s = student(b.student); must(u.state === 'in store', `${u.tag} is ${u.state}`, 409); must(!get('SELECT 1 FROM hires h JOIN units x ON x.id=h.unit WHERE h.student=? AND h.ended IS NULL AND x.kind=?', s.id, u.kind), `${s.name} already has a ${u.kind.toLowerCase()} out`, 409); const hid = id(); run('INSERT INTO hires(id,unit,student,started,monthly,deposit) VALUES(?,?,?,?,?,?)', hid, u.id, s.id, today(), u.monthly, u.deposit); run("UPDATE units SET state='out on hire' WHERE id=?", u.id); charge(s.id, `Deposit, ${u.kind} ${u.tag}`, u.deposit, `dep:${hid}`); charge(s.id, `Hire ${u.tag}, ${today().slice(0, 7)}`, u.monthly, `hire:${hid}:${today().slice(0, 7)}`); notify(s.email, `${u.kind} ${u.tag} is with ${s.name}`, `/?student=${s.token}`); audit(user.name, `${u.tag} hired to ${s.name}`); emit('instrument.hired', { tag: u.tag }) })
  // Damage comes out of the deposit; anything beyond it is charged.
  const giveBack = (hid, b, user) => tx(() => { const h_ = get('SELECT * FROM hires WHERE id=? AND ended IS NULL', String(hid)); must(h_, 'Not out on hire', 404); const u = unit(h_.unit), s = student(h_.student); const damage = int(b.damage || 0, 'Damage', 0, 1e7); const note = text(b.note, 200); must(!damage || note, 'Say what is damaged'); const dep = get('SELECT * FROM charges WHERE key=?', `dep:${h_.id}`); const held = dep.paid ? dep.amount : 0; if (!dep.paid) run('DELETE FROM charges WHERE id=?', dep.id); const back = Math.max(0, held - damage - (b.keepOwed ? Math.min(held, owed(s.id)) : 0)); if (damage > held) charge(s.id, `Repair beyond deposit, ${u.tag}`, damage - held, `rep:${h_.id}`); run('UPDATE hires SET ended=?, returned_deposit=? WHERE id=?', today(), back, h_.id); run('UPDATE units SET state=?, note=? WHERE id=?', damage ? 'repair' : 'in store', note, u.id); if (b.keepOwed && held - damage > back) run('UPDATE charges SET paid=? WHERE student=? AND paid IS NULL', today(), s.id); audit(user.name, `${u.tag} back, ${back} deposit returned`); return { returned: back } })
  const bill = () => tx(() => { const month = today().slice(0, 7); let made = 0; for (const h_ of all('SELECT h.*, u.tag FROM hires h JOIN units u ON u.id=h.unit WHERE h.ended IS NULL')) made += charge(h_.student, `Hire ${h_.tag}, ${month}`, h_.monthly, `hire:${h_.id}:${month}`); return { made } })
  const lesson = (b, user) => tx(() => { const s = student(b.student); const t = get('SELECT * FROM teachers WHERE id=?', String(b.teacher)); must(t, 'Teacher not found', 404); must(t.teaches.split(',').map((x) => x.trim()).includes(s.instrument), `${t.name} does not teach ${s.instrument.toLowerCase()}`, 409); const date = day(b.date), time = clock(b.time), minutes = int(b.minutes, 'Minutes', 15, 120), weeks = int(b.weeks || 1, 'Weeks', 1, 16); must(date >= today(), 'That day has passed'); let made = 0; const skipped = []; for (let w = 0; w < weeks; w++) { const d = addDays(date, 7 * w); const clash = all("SELECT time, minutes FROM lessons WHERE (teacher=? OR student=?) AND date=? AND state='booked'", t.id, s.id, d).some((x) => mins(time) < mins(x.time) + x.minutes && mins(x.time) < mins(time) + minutes); if (clash) { skipped.push(d); continue } run('INSERT INTO lessons(id,student,teacher,date,time,minutes,fee) VALUES(?,?,?,?,?,?,?)', id(), s.id, t.id, d, time, minutes, Math.round((t.fee * minutes) / 60)); made++ } must(made, 'Those times clash', 409); notify(s.email, `${made} lesson(s) with ${t.name} from ${date} at ${time}`, `/?student=${s.token}`); audit(user.name, `${made} lessons for ${s.name}`); return { made, skipped } })
  const mark = (lid, b, user) => tx(() => { const l = get('SELECT * FROM lessons WHERE id=?', String(lid)); must(l && l.state === 'booked', 'Nothing to mark', 404); must(['taught', 'missed', 'cancelled'].includes(b.state), 'taught, missed or cancelled'); must(b.state === 'cancelled' || l.date <= today(), 'It has not happened yet', 409); run('UPDATE lessons SET state=? WHERE id=?', b.state, l.id); if (b.state !== 'cancelled') charge(l.student, `Lesson ${l.date}${b.state === 'missed' ? ' (missed)' : ''}`, l.fee, `les:${l.id}`); audit(user.name, `lesson ${b.state}`) })

  route('GET', '/api/school', 'staff', () => ({ today: today(), currency: setting('currency'), units: all('SELECT u.*, h.id hire, h.started, s.name holder FROM units u LEFT JOIN hires h ON h.unit=u.id AND h.ended IS NULL LEFT JOIN students s ON s.id=h.student ORDER BY u.kind, u.tag'), students: all('SELECT id, name, payer, email, instrument, token FROM students ORDER BY name').map((s) => ({ ...s, owed: owed(s.id) })), teachers: all('SELECT * FROM teachers ORDER BY name'), lessons: all("SELECT l.*, s.name student_name, t.name teacher_name FROM lessons l JOIN students s ON s.id=l.student JOIN teachers t ON t.id=l.teacher WHERE l.state='booked' AND l.date<=? ORDER BY l.date, l.time", addDays(today(), 14)), charges: all('SELECT c.*, s.name FROM charges c JOIN students s ON s.id=c.student WHERE c.paid IS NULL ORDER BY c.due') }))
  route('POST', '/api/students', 'staff', ({ body }) => { const token = id() + id(), to = email(body.email), name = str(body.name, 'Student', 60); run('INSERT INTO students VALUES(?,?,?,?,?,?)', id(), token, name, str(body.payer || body.name, 'Who pays', 60), to, str(body.instrument, 'Instrument', 30)); notify(to, `${name} at ${setting('school')}`, `/?student=${token}`); return { token } })
  route('POST', '/api/hires', 'staff', ({ body, user }) => hire(body, user))
  route('POST', '/api/hires/:id/return', 'staff', ({ params, body, user }) => giveBack(params.id, body, user))
  route('POST', '/api/units/:id/repaired', 'staff', ({ params, user }) => { const u = unit(params.id); must(u.state === 'repair', 'Not in repair', 409); run("UPDATE units SET state='in store', note='' WHERE id=?", u.id); audit(user.name, `${u.tag} repaired`) })
  route('POST', '/api/units', 'owner', ({ body }) => { const tag = str(body.tag, 'Tag', 20).toUpperCase(); must(!get('SELECT 1 FROM units WHERE tag=?', tag), 'That tag is used', 409); run('INSERT INTO units(id,tag,kind,size,monthly,deposit) VALUES(?,?,?,?,?,?)', id(), tag, str(body.kind, 'Instrument', 30), str(body.size, 'Size', 30), int(body.monthly, 'Monthly', 1, 1e7), int(body.deposit, 'Deposit', 0, 1e7)) })
  route('POST', '/api/teachers', 'owner', ({ body }) => { run('INSERT INTO teachers VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET teaches=excluded.teaches, fee=excluded.fee', id(), str(body.name, 'Name', 60), str(body.teaches, 'Teaches', 200), int(body.fee, 'Hourly fee', 0, 1e7)) })
  route('POST', '/api/lessons', 'staff', ({ body, user }) => lesson(body, user))
  route('POST', '/api/lessons/:id/mark', 'staff', ({ params, body, user }) => mark(params.id, body, user))
  route('POST', '/api/billing', 'staff', () => bill())
  route('POST', '/api/charges/:id/paid', 'staff', ({ params, user }) => { must(run('UPDATE charges SET paid=? WHERE id=? AND paid IS NULL', today(), params.id).changes, 'Already paid', 409); audit(user.name, 'payment received') })

  const inStore = () => all("SELECT kind, size, monthly, deposit, COUNT(*) free FROM units WHERE state='in store' GROUP BY kind, size, monthly, deposit ORDER BY kind, monthly")
  route('GET', '/api/public/instruments', 'anyone', () => ({ school: setting('school'), currency: setting('currency'), instruments: inStore(), teachers: all('SELECT name, teaches, fee FROM teachers ORDER BY name') }))
  const byToken = (tk) => { const s = get('SELECT * FROM students WHERE token=?', tk); must(s, 'That link does not work', 404); return s }
  const view = (s) => ({ school: setting('school'), currency: setting('currency'), today: today(), name: s.name, noticeHours: Number(setting('noticeHours')), owed: owed(s.id), hires: all('SELECT u.tag, u.kind, u.size, h.started, h.ended, h.monthly, h.deposit, h.returned_deposit FROM hires h JOIN units u ON u.id=h.unit WHERE h.student=? ORDER BY h.started DESC', s.id), lessons: all("SELECT l.id, l.date, l.time, l.minutes, l.fee, l.state, t.name teacher FROM lessons l JOIN teachers t ON t.id=l.teacher WHERE l.student=? AND l.date>=? ORDER BY l.date, l.time", s.id, addDays(today(), -30)), charges: all('SELECT label, amount, paid FROM charges WHERE student=? ORDER BY due DESC LIMIT 30', s.id) })
  route('GET', '/api/public/student/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/student/:token/cancel', 'anyone', ({ params, body, req }) => { limit('note:' + req.socket.remoteAddress, 20); const s = byToken(params.token); const l = get("SELECT * FROM lessons WHERE id=? AND student=? AND state='booked'", String(body.lesson), s.id); must(l, 'Nothing to cancel', 404); must((new Date(`${l.date}T${l.time}:00`) - now()) / 36e5 >= Number(setting('noticeHours')), `We need ${setting('noticeHours')} hours notice`, 409); run("UPDATE lessons SET state='cancelled' WHERE id=?", l.id); return view(s) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'instruments_free', description: 'Instruments available to hire with monthly price and deposit', inputSchema: object({}), run: () => inStore() },
    { name: 'balances', description: 'Who owes money, by student', inputSchema: object({}), run: () => all('SELECT s.name, SUM(c.amount) owed FROM charges c JOIN students s ON s.id=c.student WHERE c.paid IS NULL GROUP BY s.id ORDER BY owed DESC') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Notecraft Lessons is running: http://localhost:${await build().listen()}`)
