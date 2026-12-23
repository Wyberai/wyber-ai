// Vanta Strength Club: coached lifting without the mirrors. A weekly timetable
// capped at ten, a free first session, a coach's movement check before barbell
// classes, waiting lists that move up, and training numbers for each lifter.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, name TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, coach TEXT NOT NULL, cap INTEGER NOT NULL DEFAULT 10, barbell INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lifters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, goal TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'trial', checked TEXT, joined INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, class TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE, lifter TEXT NOT NULL REFERENCES lifters(id) ON DELETE CASCADE, date TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(class, lifter, date));
CREATE TABLE IF NOT EXISTS lifts(lifter TEXT NOT NULL REFERENCES lifters(id) ON DELETE CASCADE, date TEXT NOT NULL, lift TEXT NOT NULL, kg REAL NOT NULL, reps INTEGER NOT NULL);
`
const LIFTS = ['Squat', 'Bench', 'Deadlift', 'Press']
const WEEK = [['Foundations', 1, '07:00', 0], ['Barbell hour', 1, '18:00', 1], ['Women’s strength', 2, '09:30', 1], ['Conditioning', 2, '18:30', 0], ['Over fifties', 3, '10:00', 0], ['Barbell hour', 3, '18:00', 1], ['Olympic lifts', 4, '19:00', 1], ['Foundations', 4, '07:00', 0], ['Open gym', 5, '16:00', 0], ['Foundations', 6, '10:00', 0]]
// The estimate of a one-rep best from a set of up to ten (Epley).
export const best = (kg, reps) => Math.round((reps === 1 ? kg : kg * (1 + reps / 30)) * 2) / 2
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'vanta-strength-club', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3306), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { club: 'Vanta Strength Club', currency: 'GBP', monthly: '8500' }); if (!get('SELECT 1 FROM classes LIMIT 1')) for (const [n, d, t, b] of WEEK) run('INSERT INTO classes(id,name,weekday,time,coach,barbell) VALUES(?,?,?,?,?,?)', id(), n, d, t, 'Duty coach', b) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'monthly'] })
  const today = () => isoDay(now())
  const startsAt = (date, time) => new Date(`${date}T${time}:00`).getTime()
  const count = (cid, date, state = 'in') => get('SELECT COUNT(*) n FROM places WHERE class=? AND date=? AND state=?', cid, date, state).n
  const sessions = (days = 7) => { const out = []; for (let i = 0; i < days; i++) { const date = addDays(today(), i), wd = new Date(date + 'T12:00:00').getDay(); for (const c of all('SELECT * FROM classes WHERE weekday=? ORDER BY time', wd)) if (startsAt(date, c.time) > now().getTime()) out.push({ ...c, date, left: c.cap - count(c.id, date), waiting: count(c.id, date, 'wait') }) } return out }
  // Trials may book one class that is not a barbell class; barbell classes wait
  // for the movement check.
  // Callers hold the transaction: a new trial books in the same one.
  const bookIn = (l, b) => {
    const s = sessions(14).find((x) => x.id === b.class && x.date === b.date); must(s, 'That class cannot be booked', 404)
    must(!s.barbell || l.checked, 'A coach checks your movement before barbell classes', 409)
    must(l.state !== 'left', 'Your membership has ended', 409)
    if (l.state === 'trial') must(!get('SELECT 1 FROM places WHERE lifter=?', l.id), 'The free session is one class. Join to book more.', 409)
    must(!get('SELECT 1 FROM places WHERE class=? AND lifter=? AND date=?', s.id, l.id, s.date), 'Already booked', 409)
    const state = s.left > 0 ? 'in' : 'wait'
    run('INSERT INTO places VALUES(?,?,?,?,?,?)', id(), s.id, l.id, s.date, state, now().getTime())
    return state
  }
  const book = (l, b) => tx(() => bookIn(l, b))
  // Giving up a place moves the first person waiting into it.
  const leave = (l, b) => tx(() => {
    const p = get('SELECT p.*, c.time, c.name FROM places p JOIN classes c ON c.id=p.class WHERE p.id=? AND p.lifter=?', String(b.place), l.id); must(p, 'Booking not found', 404)
    must(startsAt(p.date, p.time) - now().getTime() > 2 * 3600000 || p.state === 'wait', 'Within two hours of the class, please ring', 409)
    run('DELETE FROM places WHERE id=?', p.id)
    if (p.state !== 'in') return
    const next = get("SELECT p.id, x.email FROM places p JOIN lifters x ON x.id=p.lifter WHERE p.class=? AND p.date=? AND p.state='wait' ORDER BY p.at, p.rowid LIMIT 1", p.class, p.date)
    if (next) { run("UPDATE places SET state='in' WHERE id=?", next.id); notify(next.email, `You are in: ${p.name}`, `${p.date} at ${p.time}.`) }
  })
  const log = (l, b) => { must(LIFTS.includes(b.lift), 'Pick a lift'); const kg = Number(b.kg); must(Number.isFinite(kg) && kg > 0 && kg <= 500, 'Weight in kg'); run('INSERT INTO lifts VALUES(?,?,?,?,?)', l.id, today(), b.lift, kg, int(b.reps, 'Reps', 1, 10)) }
  const bests = (lid) => LIFTS.map((name) => { const rows = all('SELECT kg, reps FROM lifts WHERE lifter=? AND lift=?', lid, name); return { name, value: rows.length ? Math.max(...rows.map((r) => best(r.kg, r.reps))) : 0 } }).filter((x) => x.value)
  const own = (token) => { const l = get('SELECT * FROM lifters WHERE token=?', token); must(l, 'Not found', 404); return l }
  const theirs = (l) => ({ club: setting('club'), name: l.name, state: l.state, checked: l.checked, lifts: LIFTS, bests: bests(l.id), booked: all('SELECT p.id, p.date, p.state, c.name, c.time FROM places p JOIN classes c ON c.id=p.class WHERE p.lifter=? AND p.date>=? ORDER BY p.date, c.time', l.id, today()), sessions: sessions().map(({ id: i, name, date, time, left, barbell, coach }) => ({ id: i, name, date, time, left, barbell, coach })) })

  route('GET', '/api/public/club', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), monthly: Number(setting('monthly')), sessions: sessions().map(({ id: i, name, date, time, left, barbell }) => ({ id: i, name, date, time, left, barbell })) }))
  route('POST', '/api/public/trial', 'anyone', ({ body, req }) => { limit('trial:' + req.socket.remoteAddress, 8); return tx(() => { const mail = email(body.email); must(!get('SELECT 1 FROM lifters WHERE email=?', mail), 'We know that email. Use your member link.', 409); const token = id() + id(), lid = id(); run('INSERT INTO lifters(id,token,name,email,goal,joined) VALUES(?,?,?,?,?,?)', lid, token, str(body.name, 'Your name', 60), mail, text(body.goal, 300), now().getTime()); if (body.class) bookIn(get('SELECT * FROM lifters WHERE id=?', lid), body); notify(mail, 'Come to a free session', 'Your member link is on the page you just saw.'); emit('trial.asked', {}); return { token } }) })
  route('GET', '/api/public/lifter/:token', 'anyone', ({ params, req }) => { limit('l:' + req.socket.remoteAddress, 200); return theirs(own(params.token)) })
  route('POST', '/api/public/lifter/:token', 'anyone', ({ params, body, req }) => { limit('lw:' + req.socket.remoteAddress, 60); const l = own(params.token); if (body.what === 'book') book(l, body); else if (body.what === 'cancel') leave(l, body); else { must(body.what === 'lift', 'Unknown action'); log(l, body) } return theirs(own(params.token)) })
  route('GET', '/api/gym', 'staff', () => ({ today: today(), monthly: Number(setting('monthly')), currency: setting('currency'), sessions: sessions().map((s) => ({ ...s, roster: all('SELECT p.id, p.state, l.name, l.checked, l.state lifter_state FROM places p JOIN lifters l ON l.id=p.lifter WHERE p.class=? AND p.date=? ORDER BY p.state, p.at', s.id, s.date) })), lifters: all('SELECT id, name, email, goal, state, checked FROM lifters ORDER BY joined DESC') }))
  route('POST', '/api/lifters/:id', 'staff', ({ params, body, user }) => { const l = get('SELECT * FROM lifters WHERE id=?', params.id); must(l, 'Not found', 404); if (body.what === 'check') run('UPDATE lifters SET checked=? WHERE id=?', `${today()} ${user.name}`, l.id); else if (body.what === 'join') run("UPDATE lifters SET state='member' WHERE id=?", l.id); else { must(body.what === 'leave', 'Unknown action'); run("UPDATE lifters SET state='left' WHERE id=?", l.id); run('DELETE FROM places WHERE lifter=? AND date>=?', l.id, today()) } audit(user.name, `${body.what} ${l.name}`) })
  route('POST', '/api/classes/:id', 'owner', ({ params, body }) => { must(run('UPDATE classes SET coach=?, cap=? WHERE id=?', str(body.coach, 'Coach', 40), int(body.cap, 'Places', 1, 30), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'club_week', description: 'Classes in the next seven days with places left and waiting lists', inputSchema: object({}), run: () => sessions().map((s) => ({ class: s.name, date: s.date, time: s.time, coach: s.coach, places_left: s.left, waiting: s.waiting })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Vanta Strength Club is running: http://localhost:${await build().listen()}`)
