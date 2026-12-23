// Studio Sweat: claim a mat. A weekly timetable makes dated classes, class
// packs pay for them, late cancellation keeps the credit, the waitlist moves up
// by itself, and teachers take the register.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, weekday INTEGER NOT NULL, time TEXT NOT NULL, name TEXT NOT NULL, teacher TEXT NOT NULL, mats INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, UNIQUE(weekday, time));
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, slot TEXT NOT NULL REFERENCES slots(id), date TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0, UNIQUE(slot, date));
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, credits INTEGER NOT NULL DEFAULT 0, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mats(id TEXT PRIMARY KEY, class TEXT NOT NULL REFERENCES classes(id), member TEXT NOT NULL REFERENCES members(id), state TEXT NOT NULL, at INTEGER NOT NULL);
`
export const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'studio-sweat', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3109), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { studio: 'Studio Sweat', lateHours: '8', packDays: '90', trial: '1' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM slots').length) return
      for (let d = 0; d < 7; d++) for (const [t, n, who, m] of [['07:00', 'Sunrise flow', 'Ana', 14], ['12:15', 'Lunch burn', 'Bo', 10], ['18:30', 'Strength and stretch', 'Cleo', 12]]) if (d !== 0 || t === '07:00') run('INSERT INTO slots(id,weekday,time,name,teacher,mats) VALUES(?,?,?,?,?,?)', id(), d, t, n, who, m)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'lateHours', 'packDays', 'trial'] })
  const today = () => isoDay(now())
  const startsAt = (c) => new Date(`${c.date}T${c.time}:00`).getTime()

  // Dated classes for the next week come from the weekly timetable.
  const roll = () => tx(() => { for (let i = 0; i < 7; i++) { const date = addDays(today(), i); for (const s of all('SELECT id FROM slots WHERE weekday=? AND active=1', weekday(date))) run('INSERT OR IGNORE INTO classes(id,slot,date) VALUES(?,?,?)', id(), s.id, date) } })
  const load = (c) => { const x = get('SELECT c.*, s.time, s.name, s.teacher, s.mats FROM classes c JOIN slots s ON s.id=c.slot WHERE c.id=?', String(c)); must(x, 'Class not found', 404); return x }
  const count = (cid, state) => get('SELECT COUNT(*) n FROM mats WHERE class=? AND state=?', cid, state).n
  const inRoom = (cid) => get("SELECT COUNT(*) n FROM mats WHERE class=? AND state IN ('booked','attended','missed')", cid).n
  const shape = (c) => { const booked = inRoom(c.id); return { ...c, booked, waiting: count(c.id, 'waiting'), stage: booked >= c.mats ? (count(c.id, 'waiting') ? 'waitlist' : 'filling') : booked >= c.mats * 0.6 ? 'filling' : 'open', full: booked >= c.mats } }
  const week = () => { roll(); return all('SELECT c.*, s.time, s.name, s.teacher, s.mats FROM classes c JOIN slots s ON s.id=c.slot WHERE c.date>=? AND c.off=0 ORDER BY c.date, s.time', today()).filter((c) => startsAt(c) > now().getTime() || c.date === today()).map(shape) }

  const member = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const join_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You are already a member: use your link', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email,credits,expires) VALUES(?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, Number(setting('trial')), addDays(today(), 14)); notify(to, `Welcome to ${setting('studio')}`, `/?me=${token}`); return { token } }
  const usable = (m) => m.expires >= today() ? m.credits : 0
  const claim = (m, cid) => tx(() => { const c = load(cid); must(!c.off, 'That class is off', 409); must(startsAt(c) > now().getTime(), 'It has started', 409); must(!get("SELECT 1 FROM mats WHERE class=? AND member=? AND state IN ('booked','waiting')", c.id, m.id), 'You are already on the list', 409); must(usable(m) > 0, 'No class credits left', 409); const full = inRoom(c.id) >= c.mats; if (!full) run('UPDATE members SET credits=credits-1 WHERE id=?', m.id); run('INSERT INTO mats VALUES(?,?,?,?,?)', id(), c.id, m.id, full ? 'waiting' : 'booked', now().getTime()); return { waiting: full } })
  const fill = (cid) => { const c = load(cid); for (const w of all("SELECT x.id, m.id member, m.email, m.credits, m.expires FROM mats x JOIN members m ON m.id=x.member WHERE x.class=? AND x.state='waiting' ORDER BY x.at", cid)) { if (inRoom(cid) >= c.mats) return; if (w.expires < today() || w.credits < 1) continue; run("UPDATE mats SET state='booked' WHERE id=?", w.id); run('UPDATE members SET credits=credits-1 WHERE id=?', w.member); notify(w.email, `A mat is yours: ${c.name} ${c.date} ${c.time}`, 'Cancel from your page if you cannot come.') } }
  const drop = (m, mid) => tx(() => { const x = get("SELECT * FROM mats WHERE id=? AND member=? AND state IN ('booked','waiting')", String(mid), m.id); must(x, 'Nothing to cancel', 404); const c = load(x.class); must(startsAt(c) > now().getTime(), 'It has started', 409); const late = startsAt(c) - now().getTime() < Number(setting('lateHours')) * 36e5; run("UPDATE mats SET state=? WHERE id=?", x.state === 'booked' && late ? 'late' : 'cancelled', x.id); if (x.state === 'booked' && !late) run('UPDATE members SET credits=credits+1 WHERE id=?', m.id); fill(c.id); return { refunded: x.state === 'booked' && !late } })
  const callOff = (cid, user) => tx(() => { const c = load(cid); must(!c.off, 'Already off', 409); run('UPDATE classes SET off=1 WHERE id=?', c.id); for (const x of all("SELECT x.id, x.state, m.id member, m.email FROM mats x JOIN members m ON m.id=x.member WHERE x.class=? AND x.state IN ('booked','waiting')", c.id)) { if (x.state === 'booked') run('UPDATE members SET credits=credits+1 WHERE id=?', x.member); run("UPDATE mats SET state='cancelled' WHERE id=?", x.id); notify(x.email, `Cancelled: ${c.name} ${c.date} ${c.time}`, 'Your credit is back.') } audit(user.name, `cancelled ${c.name} ${c.date}`) })
  const mark = (mid, came, user) => { const x = get('SELECT * FROM mats WHERE id=?', String(mid)); must(x && ['booked', 'attended', 'missed'].includes(x.state), 'Not on the register', 404); must(load(x.class).date <= today(), 'That class is still to come', 409); run('UPDATE mats SET state=? WHERE id=?', came ? 'attended' : 'missed', x.id); audit(user.name, came ? 'marked present' : 'marked missed') }
  const top = (mid, b, user) => { const m = get('SELECT * FROM members WHERE id=?', String(mid)); must(m, 'Member not found', 404); const n = int(b.credits, 'Classes', 1, 100); const until = addDays(today(), Number(setting('packDays'))); run('UPDATE members SET credits=?, expires=? WHERE id=?', usable(m) + n, until, m.id); audit(user.name, `added ${n} classes for ${m.name}`); notify(m.email, `${n} classes added`, `Use them by ${until}`) }

  route('GET', '/api/studio', 'staff', () => ({ today: today(), classes: week(), members: all('SELECT id, name, email, credits, expires, token FROM members ORDER BY name').map((m) => ({ ...m, usable: usable(m), attended: get("SELECT COUNT(*) n FROM mats WHERE member=? AND state='attended'", m.id).n })), slots: all('SELECT * FROM slots WHERE active=1 ORDER BY weekday, time') }))
  route('GET', '/api/classes/:id', 'staff', ({ params }) => ({ ...shape(load(params.id)), register: all("SELECT x.id, x.state, m.name FROM mats x JOIN members m ON m.id=x.member WHERE x.class=? AND x.state<>'cancelled' ORDER BY x.state='waiting', x.at", params.id) }))
  route('POST', '/api/mats/:id', 'staff', ({ params, body, user }) => mark(params.id, !!body.came, user))
  route('POST', '/api/members/:id/pack', 'staff', ({ params, body, user }) => top(params.id, body, user))
  route('POST', '/api/classes/:id/off', 'owner', ({ params, user }) => callOff(params.id, user))
  route('POST', '/api/slots', 'owner', ({ body }) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time), 'Times look like 07:00'); run('INSERT INTO slots(id,weekday,time,name,teacher,mats) VALUES(?,?,?,?,?,?) ON CONFLICT(weekday,time) DO UPDATE SET name=excluded.name, teacher=excluded.teacher, mats=excluded.mats, active=1', id(), int(body.weekday, 'Weekday', 0, 6), body.time, str(body.name, 'Class', 60), str(body.teacher, 'Teacher', 40), int(body.mats, 'Mats', 1, 100)) })

  route('GET', '/api/public/week', 'anyone', () => ({ studio: setting('studio'), classes: week().filter((c) => startsAt(c) > now().getTime()).map((c) => ({ id: c.id, date: c.date, time: c.time, name: c.name, teacher: c.teacher, left: Math.max(0, c.mats - c.booked), mats: c.mats, stage: c.stage })) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 6); return join_(body) })
  const mine = (m) => ({ studio: setting('studio'), name: m.name, credits: usable(m), expires: m.expires, lateHours: Number(setting('lateHours')), mats: all("SELECT x.id, x.state, x.class, c.date, s.time, s.name FROM mats x JOIN classes c ON c.id=x.class JOIN slots s ON s.id=c.slot WHERE x.member=? AND x.state<>'cancelled' AND c.date>=? ORDER BY c.date, s.time", m.id, today()) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(member(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const m = member(params.token); const r = body.action === 'cancel' ? drop(m, body.mat) : claim(m, body.class); return { ...mine(member(params.token)), ...r } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'classes_this_week', description: 'Classes in the next seven days with places taken', inputSchema: object({}), run: () => week().map((c) => ({ date: c.date, time: c.time, name: c.name, teacher: c.teacher, booked: c.booked, mats: c.mats, waiting: c.waiting })) },
    { name: 'running_low', description: 'Members with one class credit or fewer', inputSchema: object({}), run: () => all('SELECT name, credits, expires FROM members').filter((m) => usable(m) <= 1).map((m) => ({ name: m.name, left: usable(m) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Studio Sweat is running: http://localhost:${await build().listen()}`)
