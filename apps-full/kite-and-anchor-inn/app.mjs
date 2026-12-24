// Kite and Anchor Inn: six rooms above a proper pub. Real availability per room
// and night, a priced stay with the winter midweek and dog rules, confirmation
// by the innkeeper, and a breakfast and housekeeping list for the morning.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, view TEXT NOT NULL, sleeps INTEGER NOT NULL, rate INTEGER NOT NULL, dogs INTEGER NOT NULL, clean INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, room TEXT NOT NULL REFERENCES rooms(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, guests INTEGER NOT NULL, dog INTEGER NOT NULL, sunday INTEGER NOT NULL, arrive TEXT NOT NULL, leave_ TEXT NOT NULL, total INTEGER NOT NULL, breakfast TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'asked', paid TEXT);
CREATE TABLE IF NOT EXISTS closed(room TEXT NOT NULL REFERENCES rooms(id), date TEXT NOT NULL, why TEXT NOT NULL, PRIMARY KEY(room, date));
`
const ROOMS = [['Harbour double', 'Harbour', 2, 16000, 0], ['Garden twin', 'Garden', 2, 11000, 1], ['Family room', 'Garden', 4, 17500, 0], ['Snug single', 'Street', 1, 7500, 0], ['Attic suite', 'Harbour', 2, 18000, 0], ['Street double', 'Street', 2, 10500, 1]]
const DOG = 1500
const SUNDAY = 2500
export const nightsBetween = (a, b) => { const out = []; for (let d = a; d < b; d = addDays(d, 1)) out.push(d); return out }
// Sunday to Thursday nights are a fifth off from November to February.
export const nightRate = (rate, date) => { const m = Number(date.slice(5, 7)), w = new Date(date + 'T12:00:00').getDay(); return (m >= 11 || m <= 2) && w <= 4 ? Math.round(rate * 0.8) : rate }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kite-and-anchor-inn', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3339), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { inn: 'Kite and Anchor Inn', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM rooms LIMIT 1')) for (const r of ROOMS) run('INSERT INTO rooms(id,name,view,sleeps,rate,dogs) VALUES(?,?,?,?,?,?)', id(), ...r) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['inn', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const busy = (room, date) => !!get("SELECT 1 FROM stays WHERE room=? AND state IN ('asked','confirmed','in') AND arrive<=? AND leave_>? UNION SELECT 1 FROM closed WHERE room=? AND date=?", room, date, date, room, date)
  const range = (b) => { const arrive = day(b.arrive), leave = day(b.leave); must(arrive >= today(), 'Choose a future date'); must(leave > arrive && nightsBetween(arrive, leave).length <= 14, 'One to fourteen nights'); return { arrive, leave, nights: nightsBetween(arrive, leave) } }
  const quote = (room, nights, dog, sunday) => nights.reduce((n, d) => n + nightRate(room.rate, d), 0) + (dog ? DOG * nights.length : 0) + (sunday ? SUNDAY * nights.filter((d) => new Date(d + 'T12:00:00').getDay() === 0).length : 0)
  const free = (b) => { const { nights } = range(b); const guests = int(b.guests || 1, 'Guests', 1, 4), dog = b.dog === true || b.dog === 'on' || b.dog === '1', sunday = b.sunday === true || b.sunday === 'on' || b.sunday === '1'; return all('SELECT * FROM rooms ORDER BY rate').filter((r) => r.sleeps >= guests && (!dog || r.dogs) && nights.every((d) => !busy(r.id, d))).map((r) => ({ id: r.id, name: r.name, view: r.view, sleeps: r.sleeps, total: quote(r, nights, dog, sunday), nights: nights.length })) }
  const reserve = (b) => tx(() => { const { arrive, leave } = range(b); const room = free(b).find((r) => r.id === b.room); must(room, 'That room is not free for those nights', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO stays(id,token,room,name,email,phone,guests,dog,sunday,arrive,leave_,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, room.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), int(b.guests || 1, 'Guests', 1, 4), b.dog && b.dog !== '0' ? 1 : 0, b.sunday && b.sunday !== '0' ? 1 : 0, arrive, leave, room.total); notify(mail, 'We have your request', `${room.name}, ${arrive} to ${leave}. We will confirm by email.`); emit('stay.asked', { arrive }); return { token } })
  const stay = (sid) => { const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Stay not found', 404); return s }
  const move = (sid, b, user) => tx(() => {
    const s = stay(sid)
    if (b.what === 'confirm') { must(s.state === 'asked', 'Already answered', 409); run("UPDATE stays SET state='confirmed' WHERE id=?", s.id); notify(s.email, 'Your room is confirmed', `${s.arrive} to ${s.leave_}. Breakfast until ten.`) }
    else if (b.what === 'decline') { must(s.state === 'asked', 'Already answered', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id); notify(s.email, 'Sorry, we cannot take that stay', `Ring us on ${setting('phone')}.`) }
    else if (b.what === 'in') { must(s.state === 'confirmed' && s.arrive <= today() && s.leave_ > today(), 'Not due today', 409); must(get('SELECT clean FROM rooms WHERE id=?', s.room).clean, 'The room is not ready', 409); run("UPDATE stays SET state='in' WHERE id=?", s.id) }
    else if (b.what === 'out') { must(s.state === 'in', 'Not checked in', 409); must(s.paid, 'Take payment first', 409); run("UPDATE stays SET state='gone', leave_=? WHERE id=?", today() < s.leave_ ? today() : s.leave_, s.id); run('UPDATE rooms SET clean=0 WHERE id=?', s.room) }
    else { must(b.what === 'paid', 'Unknown action'); must(['confirmed', 'in'].includes(s.state) && !s.paid, 'Nothing to take', 409); run('UPDATE stays SET paid=? WHERE id=?', today(), s.id) }
    audit(user.name, `${b.what} ${s.name}`)
  })
  const own = (token) => { const s = get('SELECT * FROM stays WHERE token=?', token); must(s, 'Not found', 404); return s }
  const theirs = (s) => ({ inn: setting('inn'), phone: setting('phone'), currency: setting('currency'), room: get('SELECT name FROM rooms WHERE id=?', s.room).name, name: s.name, guests: s.guests, dog: s.dog, arrive: s.arrive, leave: s.leave_, total: s.total, state: s.state, breakfast: s.breakfast, today: today() })

  route('GET', '/api/public/inn', 'anyone', () => ({ inn: setting('inn'), phone: setting('phone'), currency: setting('currency'), today: today(), rooms: all('SELECT name, view, sleeps, rate, dogs FROM rooms ORDER BY rate') }))
  route('GET', '/api/public/free', 'anyone', ({ query, req }) => { limit('f:' + req.socket.remoteAddress, 60); return free(query) })
  route('POST', '/api/public/stays', 'anyone', ({ body, req }) => { limit('s:' + req.socket.remoteAddress, 20); return reserve(body) })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/stay/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const s = own(params.token); tx(() => { must(['asked', 'confirmed'].includes(s.state), 'Too late to change', 409); if (body.what === 'breakfast') run('UPDATE stays SET breakfast=? WHERE id=?', str(body.breakfast, 'Breakfast note', 300), s.id); else { must(body.what === 'cancel', 'Unknown action'); must(s.arrive > addDays(today(), 2), 'Within two days of arrival, please ring us', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => { const t = today(); const list = all("SELECT s.*, r.name room_name FROM stays s JOIN rooms r ON r.id=s.room WHERE s.state IN ('asked','confirmed','in') ORDER BY s.arrive, r.name").map(({ token, leave_, ...s }) => ({ ...s, leave: leave_ })); const days = nightsBetween(t, addDays(t, 14)); return { today: t, currency: setting('currency'), stays: list, breakfasts: all("SELECT s.name, s.guests, s.breakfast, r.name room FROM stays s JOIN rooms r ON r.id=s.room WHERE s.state='in' AND s.arrive<? AND s.leave_>=?", t, t), days, chart: all('SELECT * FROM rooms ORDER BY rate').map((r) => ({ id: r.id, name: r.name, clean: r.clean, cells: days.map((d) => (busy(r.id, d) ? 1 : 0)) })) } })
  route('POST', '/api/stays/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/rooms/:id', 'staff', ({ params, body, user }) => tx(() => { const r = get('SELECT * FROM rooms WHERE id=?', params.id); must(r, 'Room not found', 404); if (body.what === 'clean') run('UPDATE rooms SET clean=1 WHERE id=?', r.id); else { must(body.what === 'close', 'Unknown action'); const date = day(body.date); must(!busy(r.id, date), 'That night is taken', 409); run('INSERT INTO closed VALUES(?,?,?)', r.id, date, str(body.why, 'Why', 80)) } audit(user.name, `${body.what} ${r.name}`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_rooms', description: 'Rooms free for given dates with the price of the stay', inputSchema: object({ arrive: { type: 'string' }, leave: { type: 'string' }, guests: { type: 'integer' } }, ['arrive', 'leave']), run: (a) => free(a).map((r) => ({ room: r.name, view: r.view, total_pence: r.total, nights: r.nights })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kite and Anchor Inn is running: http://localhost:${await build().listen()}`)
