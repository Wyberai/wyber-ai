// Juniper Yoga Loft: a slower hour above the bookshop. Twelve mats a class, a
// ten class card that is only used when you have a mat, a waiting list that
// moves up by itself, and the class back on your card if you cancel in time.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, style TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, teacher TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, credits INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS mats(id TEXT PRIMARY KEY, class TEXT NOT NULL REFERENCES classes(id), date TEXT NOT NULL, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, state TEXT NOT NULL, paid TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(class, date, member));
CREATE TABLE IF NOT EXISTS offs(class TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(class, date));
`
const CLASSES = [['Gentle start', 'Gentle', 1, '09:30', 'Teacher A'], ['Morning flow', 'Flow', 2, '07:00', 'Teacher B'], ['Yin evening', 'Restorative', 3, '19:00', 'Teacher A'], ['Prenatal', 'Gentle', 4, '10:00', 'Teacher C'], ['Over sixties', 'Gentle', 5, '11:00', 'Teacher C'], ['Breathwork', 'Restorative', 0, '17:00', 'Teacher B']]
const MATS = 12
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'juniper-yoga-loft', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3333), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { studio: 'Juniper Yoga Loft', currency: 'GBP', dropin: '1100', card: '9500' }); if (!get('SELECT 1 FROM classes LIMIT 1')) for (const c of CLASSES) run('INSERT INTO classes VALUES(?,?,?,?,?,?)', id(), ...c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'dropin', 'card'] })
  const today = () => isoDay(now())
  const starts = (date, time) => Date.parse(`${date}T${time}:00`)
  const klass = (cid) => { const c = get('SELECT * FROM classes WHERE id=?', String(cid)); must(c, 'Class not found', 404); return c }
  const filled = (cid, date) => get("SELECT COUNT(*) n FROM mats WHERE class=? AND date=? AND state IN ('in','came')", cid, date).n
  const coming = () => Array.from({ length: 15 }, (_, i) => addDays(today(), i)).flatMap((date) => all('SELECT * FROM classes WHERE weekday=? ORDER BY time', new Date(date + 'T12:00:00').getDay()).filter((c) => starts(date, c.time) > now().getTime() && !get('SELECT 1 FROM offs WHERE class=? AND date=?', c.id, date)).map((c) => ({ class: c.id, name: c.name, style: c.style, teacher: c.teacher, date, time: c.time, left: MATS - filled(c.id, date) })))
  const member = (mid) => { const m = get('SELECT * FROM members WHERE id=?', String(mid)); must(m, 'Member not found', 404); return m }
  const join_ = (b) => tx(() => { const mail = email(b.email); const known = get('SELECT token FROM members WHERE email=?', mail); if (known) { notify(mail, 'Your loft page', `/?me=${known.token}`); return { sent: true } } const token = id() + id(); run('INSERT INTO members(id,token,name,email,note) VALUES(?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, text(b.note, 300)); return { token } })
  // A card class is taken when the mat is taken, never while waiting.
  const take = (m) => { if (m.credits > 0) { run('UPDATE members SET credits=credits-1 WHERE id=?', m.id); return 'card' } return 'door' }
  const save = (m, b) => tx(() => { const slot = coming().find((s) => s.class === b.class && s.date === b.date); must(slot, 'That class is not open', 404); const old = get('SELECT * FROM mats WHERE class=? AND date=? AND member=?', slot.class, slot.date, m.id); must(!old || old.state === 'cancelled', 'You already have that one', 409); if (old) run('DELETE FROM mats WHERE id=?', old.id); const inNow = slot.left > 0; run('INSERT INTO mats VALUES(?,?,?,?,?,?,?)', id(), slot.class, slot.date, m.id, inNow ? 'in' : 'wait', inNow ? take(m) : '', now().getTime()); if (inNow) emit('mat.saved', { date: slot.date }) })
  const moveUp = (cid, date) => { while (filled(cid, date) < MATS) { const next = get("SELECT * FROM mats WHERE class=? AND date=? AND state='wait' ORDER BY at, rowid LIMIT 1", cid, date); if (!next) return; const m = member(next.member); run("UPDATE mats SET state='in', paid=? WHERE id=?", take(m), next.id); notify(m.email, 'A mat has come free', `You are in on ${date}.`) } }
  const drop = (m, mid) => tx(() => { const b = get('SELECT * FROM mats WHERE id=? AND member=?', String(mid), m.id); must(b && ['in', 'wait'].includes(b.state), 'Nothing to cancel', 409); const c = klass(b.class); must(starts(b.date, c.time) > now().getTime(), 'That class has started', 409); const late = b.state === 'in' && starts(b.date, c.time) - now().getTime() < 12 * 3600000; run("UPDATE mats SET state=? WHERE id=?", late ? 'late' : 'cancelled', b.id); if (!late && b.paid === 'card') run('UPDATE members SET credits=credits+1 WHERE id=?', m.id); if (b.state === 'in') moveUp(b.class, b.date) })
  const callOff = (b, user) => tx(() => { const c = klass(b.class), date = day(b.date); must(starts(date, c.time) > now().getTime(), 'Too late', 409); must(!get('SELECT 1 FROM offs WHERE class=? AND date=?', c.id, date), 'Already off', 409); run('INSERT INTO offs VALUES(?,?)', c.id, date); for (const x of all("SELECT * FROM mats WHERE class=? AND date=? AND state IN ('in','wait')", c.id, date)) { run("UPDATE mats SET state='cancelled' WHERE id=?", x.id); if (x.paid === 'card') run('UPDATE members SET credits=credits+1 WHERE id=?', x.member); notify(member(x.member).email, `${c.name} on ${date} is off`, 'Sorry. Your card has the class back.') } audit(user.name, `called off ${c.name} ${date}`) })
  const own = (token) => { const m = get('SELECT * FROM members WHERE token=?', token); must(m, 'Not found', 404); return m }
  const theirs = (m) => ({ studio: setting('studio'), currency: setting('currency'), name: m.name, credits: m.credits, classes: coming(), mats: all("SELECT b.id, b.date, b.state, b.paid, c.name, c.time FROM mats b JOIN classes c ON c.id=b.class WHERE b.member=? AND b.date>=? AND b.state IN ('in','wait') ORDER BY b.date", m.id, today()) })

  route('GET', '/api/public/loft', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), dropin: Number(setting('dropin')), card: Number(setting('card')), week: all('SELECT * FROM classes ORDER BY CASE weekday WHEN 0 THEN 7 ELSE weekday END').map((c) => ({ ...c, day: DAYS[c.weekday] })) }))
  route('POST', '/api/public/members', 'anyone', ({ body, req }) => { limit('m:' + req.socket.remoteAddress, 20); return join_(body) })
  route('GET', '/api/public/member/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/member/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); const m = own(params.token); if (body.what === 'save') save(m, body); else { must(body.what === 'cancel', 'Unknown action'); drop(m, body.mat) } return theirs(own(params.token)) })
  route('GET', '/api/studio', 'staff', () => ({ currency: setting('currency'), sessions: coming().map((s) => ({ ...s, people: all("SELECT b.id, b.state, b.paid, m.name, m.note FROM mats b JOIN members m ON m.id=b.member WHERE b.class=? AND b.date=? AND b.state IN ('in','wait','came') ORDER BY b.state, b.at", s.class, s.date) })), members: all('SELECT id, name, email, credits, note FROM members ORDER BY name') }))
  route('POST', '/api/members/:id/card', 'staff', ({ params, user }) => { const m = member(params.id); run('UPDATE members SET credits=credits+10 WHERE id=?', m.id); audit(user.name, `sold a ten class card to ${m.name}`) })
  route('POST', '/api/mats/:id/came', 'staff', ({ params }) => { must(run("UPDATE mats SET state='came' WHERE id=? AND state='in' AND date=?", params.id, today()).changes, 'Not on today’s list', 409) })
  route('POST', '/api/offs', 'staff', ({ body, user }) => callOff(body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_mats', description: 'Classes in the next two weeks and mats left. No member details.', inputSchema: object({}), run: () => coming().map((s) => ({ class: s.name, date: s.date, time: s.time, left: s.left })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Juniper Yoga Loft is running: http://localhost:${await build().listen()}`)
