// Tutorfinder: the right teacher, first try. Families say what they need, the
// matcher ranks tutors and says why, a trial lesson is requested, lessons are
// logged with progress notes, and tutor pay is worked out.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tutors(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, email TEXT NOT NULL, subjects TEXT NOT NULL, levels TEXT NOT NULL, days TEXT NOT NULL, online INTEGER NOT NULL, rate INTEGER NOT NULL, pay INTEGER NOT NULL, places INTEGER NOT NULL, about TEXT NOT NULL, checked TEXT, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS pupils(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, tutor TEXT NOT NULL REFERENCES tutors(id), child TEXT NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL, level TEXT NOT NULL, day TEXT NOT NULL, goal TEXT NOT NULL, state TEXT NOT NULL, asked TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, pupil TEXT NOT NULL REFERENCES pupils(id), date TEXT NOT NULL, minutes INTEGER NOT NULL, note TEXT NOT NULL, score INTEGER NOT NULL, charge INTEGER NOT NULL, pay INTEGER NOT NULL, paid TEXT, paid_out TEXT, UNIQUE(pupil, date));
`
export const LEVELS = ['primary', 'secondary', 'exam year', 'adult']
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const list = (s) => [...new Set(String(s ?? '').split(',').map((w) => w.trim()).filter(Boolean))]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tutorfinder', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3128), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { agency: 'Tutorfinder', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['agency', 'currency'] })
  const today = () => isoDay(now())

  const taking = (tid) => get("SELECT COUNT(*) n FROM pupils WHERE tutor=? AND state IN ('trial','regular')", tid).n
  const shape = (t) => { const free = t.places - taking(t.id); return { ...t, subjects: list(t.subjects), levels: list(t.levels), days: list(t.days), free, stage: free <= 0 ? 'full' : free <= 1 ? 'few slots' : 'taking students' } }
  const tutors = () => all('SELECT * FROM tutors ORDER BY name').map(shape)
  // Only checked tutors who teach the subject at that level are offered; the
  // rest of the ranking says why one fits better than another.
  const match = (q) => tutors().filter((t) => t.live && t.checked && t.free > 0 && t.subjects.some((s) => s.toLowerCase() === String(q.subject).toLowerCase()) && t.levels.includes(q.level)).map((t) => { const why = [`teaches ${q.subject}, ${q.level}`]; let score = 10; if (q.day && t.days.includes(q.day)) { score += 5; why.push(`free on ${q.day}`) } if (q.budget && t.rate <= Number(q.budget)) { score += 3; why.push('within budget') } if (q.online === '1' && t.online) { score += 1; why.push('teaches online') } score += Math.min(2, t.free); const { token, email: _, pay, places, checked, live, ...pub } = t; return { ...pub, score, why } }).sort((a, b) => b.score - a.score || a.rate - b.rate)

  const request = (b) => tx(() => { const t = shape(get('SELECT * FROM tutors WHERE id=?', String(b.tutor)) ?? {  id: '', subjects: '', levels: '', days: '', places: 0 }); must(t.id && t.live && t.checked && t.free > 0, 'That tutor is not taking students', 409); must(t.levels.includes(b.level) && t.subjects.includes(b.subject), 'They do not teach that'); must(t.days.includes(b.day), 'They do not teach that day'); const to = email(b.email), child = str(b.child, "Child's name", 40); must(!get("SELECT 1 FROM pupils WHERE email=? AND child=? AND subject=? AND state<>'ended'", to, child, b.subject), 'You already have a request for this', 409); const pid = id(), token = id() + id(); run("INSERT INTO pupils VALUES(?,?,?,?,?,?,?,?,?,?,'trial',?)", pid, token, t.id, child, str(b.parent, 'Your name', 60), to, b.subject, b.level, b.day, text(b.goal, 300), today()); notify(to, `Trial lesson with ${t.name}`, `/?family=${token}`); notify(t.email, `New trial: ${child}, ${b.subject}`, ''); emit('trial.requested', { subject: b.subject }); return { token } })
  const log = (pid, b) => tx(() => { const p = get('SELECT * FROM pupils WHERE id=?', String(pid)); must(p && p.state !== 'ended', 'Pupil not found', 404); const t = get('SELECT * FROM tutors WHERE id=?', p.tutor); const date = day(b.date); must(date <= today() && date >= addDays(today(), -30), 'Log lessons from the last month'); const minutes = int(b.minutes, 'Minutes', 30, 180); must(!get('SELECT 1 FROM lessons WHERE pupil=? AND date=?', p.id, date), 'Already logged', 409); const trial = !get('SELECT 1 FROM lessons WHERE pupil=?', p.id); const charge = trial ? Math.round(t.rate * minutes / 120) : Math.round(t.rate * minutes / 60); run('INSERT INTO lessons(id,pupil,date,minutes,note,score,charge,pay) VALUES(?,?,?,?,?,?,?,?)', id(), p.id, date, minutes, str(b.note, 'What did you cover?', 600), int(b.score, 'How it went', 1, 5), charge, Math.round(t.pay * minutes / 60)); notify(p.email, `${p.child}'s lesson notes`, `/?family=${p.token}`) })
  const lessonsOf = (pid) => all('SELECT id, date, minutes, note, score, charge, paid FROM lessons WHERE pupil=? ORDER BY date DESC', pid)
  const pupils = (where = '', ...args) => all(`SELECT p.*, t.name tutor_name FROM pupils p JOIN tutors t ON t.id=p.tutor ${where} ORDER BY p.state, p.child`, ...args).map(({ token, ...p }) => ({ ...p, lessons: lessonsOf(p.id) }))
  const payroll = () => all('SELECT t.id, t.name, SUM(l.pay) due, COUNT(*) lessons FROM lessons l JOIN pupils p ON p.id=l.pupil JOIN tutors t ON t.id=p.tutor WHERE l.paid_out IS NULL GROUP BY t.id ORDER BY t.name')
  const setState = (p, state) => { must(['regular', 'ended'].includes(state), 'regular or ended'); must(p.state !== 'ended', 'Already ended', 409); run('UPDATE pupils SET state=? WHERE id=?', state, p.id) }

  route('GET', '/api/agency', 'staff', () => ({ today: today(), currency: setting('currency'), tutors: tutors().map(({ token, ...t }) => ({ ...t, link: token })), pupils: pupils() }))
  route('GET', '/api/money', 'owner', () => ({ currency: setting('currency'), payroll: payroll(), owing: all('SELECT l.id, l.date, l.charge, p.child, p.parent, p.email FROM lessons l JOIN pupils p ON p.id=l.pupil WHERE l.paid IS NULL ORDER BY l.date') }))
  route('POST', '/api/tutors', 'owner', ({ body }) => { const levels = list(body.levels), days = list(body.days); must(levels.length && levels.every((l) => LEVELS.includes(l)), `Levels: ${LEVELS.join(', ')}`); must(days.length && days.every((d) => DAYS.includes(d)), 'Days like Mon, Wed'); must(list(body.subjects).length, 'Subjects'); const rate = int(body.rate, 'Hourly price', 1, 1e7), pay = int(body.pay, 'Hourly pay', 0, 1e7); must(pay <= rate, 'Pay cannot be above the price'); run('INSERT INTO tutors(id,token,name,email,subjects,levels,days,online,rate,pay,places,about) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET email=excluded.email, subjects=excluded.subjects, levels=excluded.levels, days=excluded.days, online=excluded.online, rate=excluded.rate, pay=excluded.pay, places=excluded.places, about=excluded.about', id(), id() + id(), str(body.name, 'Name', 60), email(body.email), list(body.subjects).join(','), levels.join(','), days.join(','), body.online ? 1 : 0, rate, pay, int(body.places, 'Places', 0, 100), text(body.about, 300)) })
  route('POST', '/api/tutors/:id/check', 'owner', ({ params, body, user }) => { const ref = str(body.ref, 'Background check reference', 60); const r = run('UPDATE tutors SET checked=? WHERE id=?', `${today()} ${ref}`, params.id); must(r.changes, 'Tutor not found', 404); audit(user.name, 'recorded a background check') })
  route('POST', '/api/pupils/:id/state', 'staff', ({ params, body }) => { const p = get('SELECT * FROM pupils WHERE id=?', params.id); must(p, 'Pupil not found', 404); setState(p, body.state) })
  route('POST', '/api/pupils/:id/lessons', 'staff', ({ params, body }) => log(params.id, body))
  route('POST', '/api/lessons/:id/paid', 'owner', ({ params, user }) => { const r = run('UPDATE lessons SET paid=? WHERE id=? AND paid IS NULL', today(), params.id); must(r.changes, 'Already paid', 409); audit(user.name, 'lesson fee received') })
  route('POST', '/api/payroll/:id', 'owner', ({ params, user }) => { const r = run('UPDATE lessons SET paid_out=? WHERE paid_out IS NULL AND pupil IN (SELECT id FROM pupils WHERE tutor=?)', today(), params.id); must(r.changes, 'Nothing owed', 409); audit(user.name, 'tutor paid') })

  route('GET', '/api/public/match', 'anyone', ({ query }) => ({ agency: setting('agency'), currency: setting('currency'), subjects: [...new Set(tutors().flatMap((t) => t.subjects))].sort(), matches: query.subject ? match(query) : [] }))
  route('POST', '/api/public/request', 'anyone', ({ body, req }) => { limit('trial:' + req.socket.remoteAddress, 8); return request(body) })
  const tutorBy = (t) => { const x = get('SELECT * FROM tutors WHERE token=?', t); must(x, 'That link does not work', 404); return x }
  const tutorView = (t) => ({ name: t.name, today: today(), pupils: pupils('WHERE p.tutor=? AND p.state<>\'ended\'', t.id).map(({ email: _, lessons, ...p }) => ({ ...p, lessons: lessons.map(({ charge, paid, ...l }) => l) })) })
  route('GET', '/api/public/tutor/:token', 'anyone', ({ params }) => tutorView(tutorBy(params.token)))
  route('POST', '/api/public/tutor/:token', 'anyone', ({ params, body, req }) => { limit('tutor:' + req.socket.remoteAddress, 40); const t = tutorBy(params.token); must(get('SELECT 1 FROM pupils WHERE id=? AND tutor=?', String(body.pupil), t.id), 'Not your pupil', 404); log(body.pupil, body); return tutorView(t) })
  const family = (t) => { const p = get('SELECT p.*, t.name tutor_name FROM pupils p JOIN tutors t ON t.id=p.tutor WHERE p.token=?', t); must(p, 'That link does not work', 404); return p }
  const familyView = (p) => ({ agency: setting('agency'), currency: setting('currency'), child: p.child, subject: p.subject, tutor: p.tutor_name, day: p.day, goal: p.goal, state: p.state, lessons: lessonsOf(p.id).map(({ id: _, ...l }) => l) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params }) => familyView(family(params.token)))
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body }) => { const p = family(params.token); setState(p, body.state); return familyView(family(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'find_tutor', description: 'Checked tutors for a subject and level, ranked with reasons', inputSchema: object({ subject: { type: 'string' }, level: { type: 'string' }, day: { type: 'string' } }, ['subject', 'level']), run: (a) => match(a).map((t) => ({ name: t.name, rate: t.rate, status: t.stage, why: t.why })) },
    { name: 'unpaid_and_payroll', description: 'Lesson fees owed and tutor pay due, in cents', inputSchema: object({}), run: () => ({ owed_to_us: get('SELECT COALESCE(SUM(charge),0) n FROM lessons WHERE paid IS NULL').n, tutors: payroll().map(({ id: _, ...p }) => p) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tutorfinder is running: http://localhost:${await build().listen()}`)
