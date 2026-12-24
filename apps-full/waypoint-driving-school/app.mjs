// Waypoint Driving School: pass without dreading the next lesson. Lessons with
// an instructor, a lesson block used up as you go, and after each one a written
// note of what to practise plus a skill record that shows when you are ready.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS instructors(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, gear TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pupils(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, gear TEXT NOT NULL, licence TEXT NOT NULL, instructor TEXT REFERENCES instructors(id), credit INTEGER NOT NULL DEFAULT 0, testdate TEXT);
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, pupil TEXT NOT NULL REFERENCES pupils(id) ON DELETE CASCADE, instructor TEXT NOT NULL REFERENCES instructors(id), date TEXT NOT NULL, hour INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', paid TEXT NOT NULL, practise TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS skills(pupil TEXT NOT NULL REFERENCES pupils(id) ON DELETE CASCADE, skill TEXT NOT NULL, level INTEGER NOT NULL, PRIMARY KEY(pupil, skill));
`
export const SKILLS = ['Moving off and stopping', 'Junctions', 'Roundabouts', 'Dual carriageways', 'Parking', 'Emergency stop', 'Independent driving', 'Hazard awareness']
const HOURS = [8, 9, 10, 11, 13, 14, 15, 16, 17, 18]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'waypoint-driving-school', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3343), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Waypoint Driving School', currency: 'GBP', lesson: '3800', block: '35000', phone: '01234 000000' }); if (!get('SELECT 1 FROM instructors LIMIT 1')) for (const i of [['Instructor A', 'Manual'], ['Instructor B', 'Automatic']]) run('INSERT INTO instructors VALUES(?,?,?)', id(), ...i) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'lesson', 'block', 'phone'] })
  const today = () => isoDay(now())
  const pupil = (pid) => { const p = get('SELECT * FROM pupils WHERE id=?', String(pid)); must(p, 'Pupil not found', 404); return p }
  const free = (iid) => Array.from({ length: 14 }, (_, i) => addDays(today(), i + 1)).filter((d) => new Date(d + 'T12:00:00').getDay() !== 0).flatMap((date) => { const taken = new Set(all("SELECT hour FROM lessons WHERE instructor=? AND date=? AND state IN ('booked','done')", iid, date).map((l) => l.hour)); return HOURS.filter((h) => !taken.has(h)).map((hour) => ({ date, hour })) })
  const join_ = (b) => tx(() => { const mail = email(b.email); const known = get('SELECT token FROM pupils WHERE email=?', mail); if (known) { notify(mail, 'Your lesson page', `/?pupil=${known.token}`); return { sent: true } } const ins = get('SELECT * FROM instructors WHERE gear=?', String(b.gear)); must(ins, 'Manual or automatic?'); const licence = str(b.licence, 'Licence number', 30); must(licence.length >= 5, 'Your provisional licence number'); const token = id() + id(); run('INSERT INTO pupils(id,token,name,email,phone,gear,licence,instructor) VALUES(?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), ins.gear, licence, ins.id); emit('pupil.joined', {}); return { token } })
  const book = (p, b) => tx(() => { const date = day(b.date), hour = int(b.hour, 'Time', 0, 23); must(free(p.instructor).some((s) => s.date === date && s.hour === hour), 'That hour has gone', 409); must(!get("SELECT 1 FROM lessons WHERE pupil=? AND date=? AND state IN ('booked','done')", p.id, date), 'One lesson a day', 409); let paid = 'on the day'; if (p.credit > 0) { run('UPDATE pupils SET credit=credit-1 WHERE id=?', p.id); paid = 'block' } run('INSERT INTO lessons(id,pupil,instructor,date,hour,paid) VALUES(?,?,?,?,?,?)', id(), p.id, p.instructor, date, hour, paid); notify(p.email, `Lesson ${date} at ${hour}:00`, 'Bring your provisional licence.'); emit('lesson.booked', { date }) })
  // Less than 48 hours notice uses the lesson.
  const cancel = (p, lid) => tx(() => { const l = get("SELECT * FROM lessons WHERE id=? AND pupil=? AND state='booked'", String(lid), p.id); must(l, 'Nothing to cancel', 409); const late = new Date(`${l.date}T${String(l.hour).padStart(2, '0')}:00:00`) - now() < 48 * 3600000; run('UPDATE lessons SET state=? WHERE id=?', late ? 'late' : 'cancelled', l.id); if (!late && l.paid === 'block') run('UPDATE pupils SET credit=credit+1 WHERE id=?', p.id) })
  const record = (pid) => { const have = new Map(all('SELECT * FROM skills WHERE pupil=?', pid).map((s) => [s.skill, s.level])); return SKILLS.map((skill) => ({ skill, level: have.get(skill) ?? 0 })) }
  const ready = (pid) => record(pid).every((s) => s.level >= 3)
  const own = (token) => { const p = get('SELECT * FROM pupils WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ school: setting('school'), phone: setting('phone'), name: p.name, credit: p.credit, testdate: p.testdate, instructor: get('SELECT name FROM instructors WHERE id=?', p.instructor).name, skills: record(p.id), ready: ready(p.id), free: free(p.instructor), lessons: all("SELECT id, date, hour, state, paid, practise FROM lessons WHERE pupil=? AND state<>'cancelled' ORDER BY date DESC", p.id) })

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), phone: setting('phone'), currency: setting('currency'), lesson: Number(setting('lesson')), block: Number(setting('block')), gears: all('SELECT gear FROM instructors ORDER BY rowid').map((g) => g.gear) }))
  route('POST', '/api/public/pupils', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return join_(body) })
  route('GET', '/api/public/pupil/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/pupil/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); const p = own(params.token); if (body.what === 'book') book(p, body); else { must(body.what === 'cancel', 'Unknown action'); cancel(p, body.lesson) } return theirs(own(params.token)) })
  route('GET', '/api/diary', 'staff', () => ({ today: today(), lessons: all("SELECT l.id, l.date, l.hour, l.paid, p.name pupil, p.phone, i.name instructor, p.id pid FROM lessons l JOIN pupils p ON p.id=l.pupil JOIN instructors i ON i.id=l.instructor WHERE l.state='booked' ORDER BY l.date, l.hour"), pupils: all('SELECT id, name, email, phone, gear, licence, credit, testdate FROM pupils ORDER BY name').map((p) => ({ ...p, skills: record(p.id), ready: ready(p.id) })) }))
  route('POST', '/api/lessons/:id', 'staff', ({ params, body, user }) => tx(() => { const l = get("SELECT * FROM lessons WHERE id=? AND state='booked'", params.id); must(l, 'Not an open lesson', 409); must(l.date <= today(), 'Not yet', 409); run("UPDATE lessons SET state='done', practise=? WHERE id=?", str(body.practise, 'What to practise', 800), l.id); for (const [skill, level] of Object.entries(body.skills || {})) { if (level === '' || level == null) continue; must(SKILLS.includes(skill), 'Unknown skill'); run('INSERT INTO skills VALUES(?,?,?) ON CONFLICT(pupil,skill) DO UPDATE SET level=excluded.level', l.pupil, skill, int(level, skill, 0, 4)) } notify(pupil(l.pupil).email, 'What to practise', body.practise); audit(user.name, 'finished a lesson') }))
  route('POST', '/api/pupils/:id', 'staff', ({ params, body, user }) => tx(() => { const p = pupil(params.id); if (body.what === 'block') { run('UPDATE pupils SET credit=credit+10 WHERE id=?', p.id); audit(user.name, `sold a ten lesson block to ${p.name}`) } else { must(body.what === 'test', 'Unknown action'); must(ready(p.id), 'Every skill should be at level 3 before a test is booked', 409); const date = day(body.date); must(date > today(), 'A future date'); run('UPDATE pupils SET testdate=? WHERE id=?', date, p.id) } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_hours', description: 'Free lesson hours in the next two weeks for manual or automatic', inputSchema: object({ gear: { type: 'string', description: 'Manual or Automatic' } }, ['gear']), run: (a) => { const i = get('SELECT id FROM instructors WHERE gear=?', String(a.gear)); must(i, 'Manual or Automatic'); return free(i.id).slice(0, 40) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Waypoint Driving School is running: http://localhost:${await build().listen()}`)
