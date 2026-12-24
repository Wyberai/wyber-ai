// Pebblecove Surf School: stand up on the first morning. Lessons hang off the
// tide: staff set each day's surf window, coaches set how many can be in the
// water, wetsuits are counted by size, and the school calls off rough days.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, ratio INTEGER NOT NULL, minage INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tides(id TEXT PRIMARY KEY, date TEXT NOT NULL, time TEXT NOT NULL, coaches INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'on', note TEXT NOT NULL DEFAULT '', UNIQUE(date, time));
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, tide TEXT NOT NULL REFERENCES tides(id), lesson TEXT NOT NULL REFERENCES lessons(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS surfers(booking TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, name TEXT NOT NULL, age INTEGER NOT NULL, size TEXT NOT NULL, medical TEXT NOT NULL);
`
const LESSONS = [['Taster lesson', 3500, 8, 8], ['Family lesson', 3000, 8, 6], ['Kids club', 3000, 6, 6], ['Private coaching', 11000, 1, 8], ['Paddleboard tour', 4200, 8, 12], ['Winter sessions', 4000, 6, 16]]
export const SUITS = { XXS: 4, XS: 6, S: 8, M: 10, L: 8, XL: 4 }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pebblecove-surf-school', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3329), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Pebblecove Surf School', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM lessons LIMIT 1')) for (const l of LESSONS) run('INSERT INTO lessons VALUES(?,?,?,?,?)', id(), ...l) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const lesson = (lid) => { const l = get('SELECT * FROM lessons WHERE id=?', String(lid)); must(l, 'Choose a lesson', 404); return l }
  const tide = (tid) => { const t = get('SELECT * FROM tides WHERE id=?', String(tid)); must(t, 'Session not found', 404); return t }
  // Each booking uses a share of the coaches: heads divided by that lesson's ratio.
  const coachUse = (tid) => all("SELECT l.ratio, COUNT(*) n FROM surfers s JOIN bookings b ON b.id=s.booking JOIN lessons l ON l.id=b.lesson WHERE b.tide=? AND b.state='booked' GROUP BY l.id", tid).reduce((u, r) => u + Math.ceil(r.n / r.ratio), 0)
  const inGroup = (tid, lid) => get("SELECT COUNT(*) n FROM surfers s JOIN bookings b ON b.id=s.booking WHERE b.tide=? AND b.lesson=? AND b.state='booked'", tid, lid).n
  const room = (t, l) => { const mine = inGroup(t.id, l.id); const others = coachUse(t.id) - Math.ceil(mine / l.ratio); return Math.max(0, (t.coaches - others) * l.ratio - mine) }
  const suitsOut = (tid, size) => get("SELECT COUNT(*) n FROM surfers s JOIN bookings b ON b.id=s.booking WHERE b.tide=? AND b.state='booked' AND s.size=?", tid, size).n
  const coming = () => all("SELECT * FROM tides WHERE date>? AND date<=? ORDER BY date, time", today(), addDays(today(), 21))
  const book = (b) => tx(() => {
    const t = tide(b.tide), l = lesson(b.lesson)
    must(t.state === 'on' && t.date > today(), 'That session is not open', 409)
    must(Array.isArray(b.surfers) && b.surfers.length >= 1 && b.surfers.length <= 8, 'Who is surfing?')
    must(b.swim === true || b.swim === 'on', 'Everyone must be able to swim 25 metres')
    const who = b.surfers.map((s) => { const size = String(s.size); must(SUITS[size], 'Choose a wetsuit size'); const age = int(s.age, 'Age', 1, 99); must(age >= l.minage, `${l.name} is for age ${l.minage} and over`, 409); return { name: str(s.name, 'Surfer’s name', 60), age, size, medical: text(s.medical, 300) } })
    must(who.length <= room(t, l), 'Not enough coached places left', 409)
    for (const size of new Set(who.map((s) => s.size))) must(suitsOut(t.id, size) + who.filter((s) => s.size === size).length <= SUITS[size], `We are out of ${size} wetsuits for that session`, 409)
    const bid = id(), token = id() + id(), mail = email(b.email)
    run('INSERT INTO bookings(id,token,tide,lesson,name,email,phone,total) VALUES(?,?,?,?,?,?,?,?)', bid, token, t.id, l.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), l.price * who.length)
    for (const s of who) run('INSERT INTO surfers VALUES(?,?,?,?,?)', bid, s.name, s.age, s.size, s.medical)
    notify(mail, `${l.name}: ${t.date} at ${t.time}`, 'Come fifteen minutes early. Wetsuit, board and hot shower included.')
    emit('lesson.booked', { date: t.date })
    return { token }
  })
  const callOff = (t, why, user) => tx(() => { must(t.state === 'on', 'Already called off', 409); run("UPDATE tides SET state='off', note=? WHERE id=?", why, t.id); for (const b of all("SELECT * FROM bookings WHERE tide=? AND state='booked'", t.id)) { run("UPDATE bookings SET state='called off' WHERE id=?", b.id); notify(b.email, `Lesson on ${t.date} is called off`, `${why} Anything paid is returned.`) } audit(user.name, `called off ${t.date} ${t.time}`) })
  const own = (token) => { const b = get('SELECT * FROM bookings WHERE token=?', token); must(b, 'Not found', 404); return b }
  const theirs = (b) => { const t = tide(b.tide); return { school: setting('school'), phone: setting('phone'), currency: setting('currency'), today: today(), lesson: lesson(b.lesson).name, date: t.date, time: t.time, note: t.note, state: b.state, total: b.total, surfers: all('SELECT name, age, size FROM surfers WHERE booking=? ORDER BY rowid', b.id) } }

  route('GET', '/api/public/bay', 'anyone', () => { const lessons = all('SELECT * FROM lessons ORDER BY rowid'); return { school: setting('school'), phone: setting('phone'), currency: setting('currency'), sizes: Object.keys(SUITS), lessons, tides: coming().filter((t) => t.state === 'on').map((t) => ({ id: t.id, date: t.date, time: t.time, room: Object.fromEntries(lessons.map((l) => [l.id, room(t, l)])) })) } })
  route('POST', '/api/public/bookings', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/booking/:token', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 10); const b = own(params.token), t = tide(b.tide); must(b.state === 'booked' && t.date > addDays(today(), 1), 'Within two days, please ring us', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); return theirs(own(params.token)) })
  route('GET', '/api/beach', 'staff', () => ({ today: today(), currency: setting('currency'), stock: SUITS, tides: all('SELECT * FROM tides WHERE date>=? ORDER BY date, time LIMIT 30', today()).map((t) => ({ ...t, used: coachUse(t.id), suits: all("SELECT s.size, COUNT(*) n FROM surfers s JOIN bookings b ON b.id=s.booking WHERE b.tide=? AND b.state='booked' GROUP BY s.size", t.id), surfers: all("SELECT s.name, s.age, s.size, s.medical, b.name booker, b.phone, l.name lesson FROM surfers s JOIN bookings b ON b.id=s.booking JOIN lessons l ON l.id=b.lesson WHERE b.tide=? AND b.state='booked' ORDER BY l.name, s.name", t.id) })) }))
  route('POST', '/api/tides', 'staff', ({ body, user }) => { const date = day(body.date); must(date >= today(), 'Not in the past'); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time), 'Time as 09:30'); must(!get('SELECT 1 FROM tides WHERE date=? AND time=?', date, body.time), 'Already added', 409); run('INSERT INTO tides(id,date,time,coaches) VALUES(?,?,?,?)', id(), date, body.time, int(body.coaches, 'Coaches', 1, 10)); audit(user.name, `added ${date} ${body.time}`) })
  route('POST', '/api/tides/:id/off', 'staff', ({ params, body, user }) => callOff(tide(params.id), str(body.why, 'Why', 200), user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'surf_sessions', description: 'Coming sessions with coaches and how many are booked. No names.', inputSchema: object({}), run: () => coming().map((t) => ({ date: t.date, time: t.time, state: t.state, coaches: t.coaches, surfers: get("SELECT COUNT(*) n FROM surfers s JOIN bookings b ON b.id=s.booking WHERE b.tide=? AND b.state='booked'", t.id).n })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pebblecove Surf School is running: http://localhost:${await build().listen()}`)
