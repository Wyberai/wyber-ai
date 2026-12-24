// Ferrybook: small ferry. Sailings with passenger and vehicle limits, online
// booking without overselling, check-in, a manifest with names, and departure.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sailings(id TEXT PRIMARY KEY, date TEXT NOT NULL, time TEXT NOT NULL, origin TEXT NOT NULL, destination TEXT NOT NULL, seats INTEGER NOT NULL, lane INTEGER NOT NULL, adult INTEGER NOT NULL, child INTEGER NOT NULL, car INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'scheduled', cancelled TEXT, UNIQUE(date, time, origin));
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, sailing TEXT NOT NULL REFERENCES sailings(id), email TEXT NOT NULL, names TEXT NOT NULL, children INTEGER NOT NULL, cars TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ferrybook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3092), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { operator: 'Sound Ferry Co', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['operator', 'currency'] })
  const today = () => isoDay(now())
  const clockNow = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`

  const sailing = (s) => { const x = get('SELECT * FROM sailings WHERE id=?', String(s)); must(x, 'Sailing not found', 404); return x }
  const bookingsOf = (s) => all("SELECT * FROM bookings WHERE sailing=? AND state<>'cancelled' ORDER BY ref", s).map((b) => ({ ...b, names: JSON.parse(b.names), cars: JSON.parse(b.cars) }))
  const shape = (s) => { const b = bookingsOf(s.id); const pax = b.reduce((a, x) => a + x.names.length, 0), cars = b.reduce((a, x) => a + x.cars.length, 0); const aboard = b.filter((x) => x.state === 'aboard').reduce((a, x) => a + x.names.length, 0); return { ...s, pax, cars, aboard, freeSeats: s.seats - pax, freeCars: s.lane - cars } }
  const gone = (s) => s.date < today() || (s.date === today() && s.time <= clockNow())

  const add = (b) => tx(() => {
    const date = day(b.date), time = String(b.time)
    must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Times look like 08:30')
    const origin = str(b.origin, 'From', 60), destination = str(b.destination, 'To', 60)
    const repeat = int(b.days ?? 1, 'Days', 1, 60)
    let made = 0
    for (let i = 0; i < repeat; i++) { const d = addDays(date, i); must(d >= today(), 'That day has passed'); made += run('INSERT OR IGNORE INTO sailings(id,date,time,origin,destination,seats,lane,adult,child,car) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), d, time, origin, destination, int(b.seats, 'Passengers', 1, 2000), int(b.lane, 'Vehicles', 0, 500), int(b.adult, 'Adult fare', 0, 1e8), int(b.child, 'Child fare', 0, 1e8), int(b.car, 'Vehicle fare', 0, 1e8)).changes }
    return { made }
  })
  const book = (b) => tx(() => {
    const s = sailing(b.sailing); must(!s.cancelled && s.stage === 'scheduled' && !gone(s), 'Booking is closed for that sailing', 409)
    const names = (Array.isArray(b.names) ? b.names : []).map((n) => String(n).trim()).filter(Boolean)
    must(names.length >= 1 && names.length <= 9, 'Between one and nine named passengers')
    const children = int(b.children ?? 0, 'Children', 0, names.length - 1)
    const cars = (Array.isArray(b.cars) ? b.cars : []).map((r) => str(r, 'Registration', 12).toUpperCase()).filter(Boolean)
    must(cars.length <= names.length - children, 'Each vehicle needs an adult driver')
    const free = shape(s)
    must(names.length <= free.freeSeats, `Only ${free.freeSeats} seats left`, 409)
    must(cars.length <= free.freeCars, `Only ${free.freeCars} vehicle spaces left`, 409)
    const total = (names.length - children) * s.adult + children * s.child + cars.length * s.car
    let ref; do ref = id().replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase(); while (ref.length < 6 || get('SELECT 1 FROM bookings WHERE ref=?', ref))
    const token = id() + id(), to = email(b.email)
    run('INSERT INTO bookings(id,token,ref,sailing,email,names,children,cars,total) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, ref, s.id, to, JSON.stringify(names.map((n) => n.slice(0, 80))), children, JSON.stringify(cars), total)
    notify(to, `Booking ${ref}: ${s.origin} to ${s.destination}`, `${s.date} ${s.time}\n/?booking=${token}`)
    emit('booking.made', { ref, passengers: names.length, date: s.date })
    return { token, ref, total }
  })
  const cancelBooking = (b) => { const s = sailing(b.sailing); must(b.state === 'booked', 'It cannot be cancelled now', 409); must(!gone(s), 'That sailing has gone', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id) }
  const stage = (sid, to, user) => tx(() => {
    const s = sailing(sid); must(!s.cancelled, 'Cancelled', 409)
    const path = { scheduled: 'boarding', boarding: 'under way', 'under way': 'docked' }
    must(path[s.stage] === to, `Cannot go from ${s.stage} to ${to}`, 409); must(s.date === today(), 'Only today’s sailings', 409)
    run('UPDATE sailings SET stage=? WHERE id=?', to, s.id); audit(user.name, `${s.origin} ${s.time}: ${to}`)
    // Anyone not checked in when it leaves is recorded as not travelled.
    if (to === 'under way') run("UPDATE bookings SET state='no show' WHERE sailing=? AND state='booked'", s.id)
  })
  const cancelSailing = (sid, reason, user) => tx(() => { const s = sailing(sid); must(!s.cancelled && ['scheduled', 'boarding'].includes(s.stage), 'It cannot be cancelled now', 409); const why = str(reason, 'Reason', 200); run('UPDATE sailings SET cancelled=? WHERE id=?', why, s.id); for (const b of bookingsOf(s.id)) notify(b.email, `Cancelled: ${s.date} ${s.time} ${s.origin} to ${s.destination}`, `${why}\nBooking ${b.ref}`); emit('sailing.cancelled', { date: s.date, time: s.time, reason: why }); audit(user.name, `cancelled ${s.date} ${s.time}`) })
  const checkin = (ref, user) => { const b = get('SELECT * FROM bookings WHERE ref=?', String(ref).trim().toUpperCase()); must(b, 'No booking with that reference', 404); const s = sailing(b.sailing); must(s.date === today(), `That booking is for ${s.date}`, 409); must(!s.cancelled && ['scheduled', 'boarding'].includes(s.stage), 'Check-in is closed', 409); must(b.state === 'booked', `Already ${b.state}`, 409); run("UPDATE bookings SET state='aboard' WHERE id=?", b.id); audit(user.name, `checked in ${b.ref}`); return { ref: b.ref, names: JSON.parse(b.names), cars: JSON.parse(b.cars), time: s.time, total: b.total } }

  route('GET', '/api/sailings', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), sailings: all('SELECT * FROM sailings WHERE date=? ORDER BY time', date).map(shape) } })
  route('GET', '/api/sailings/:id/manifest', 'staff', ({ params }) => { const s = shape(sailing(params.id)); return { ...s, bookings: bookingsOf(s.id).map((b) => ({ ref: b.ref, names: b.names, children: b.children, cars: b.cars, state: b.state, total: b.total })) } })
  route('POST', '/api/sailings', 'owner', ({ body }) => add(body))
  route('POST', '/api/sailings/:id/stage', 'staff', ({ params, body, user }) => stage(params.id, body.stage, user))
  route('POST', '/api/sailings/:id/cancel', 'owner', ({ params, body, user }) => cancelSailing(params.id, body.reason, user))
  route('POST', '/api/checkin', 'staff', ({ body, user }) => checkin(body.ref, user))

  route('GET', '/api/public/sailings', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : today(); return { operator: setting('operator'), currency: setting('currency'), today: today(), date, sailings: all('SELECT * FROM sailings WHERE date=? ORDER BY time', date).map(shape).map((s) => ({ id: s.id, time: s.time, origin: s.origin, destination: s.destination, adult: s.adult, child: s.child, car: s.car, freeSeats: s.freeSeats, freeCars: s.freeCars, cancelled: s.cancelled, closed: gone(s) || s.stage !== 'scheduled' })) } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 20); return book(body) })
  const byToken = (t) => { const b = get('SELECT * FROM bookings WHERE token=?', t); must(b, 'Booking not found', 404); return b }
  const view = (b) => { const s = sailing(b.sailing); return { operator: setting('operator'), currency: setting('currency'), ref: b.ref, date: s.date, time: s.time, origin: s.origin, destination: s.destination, cancelled: s.cancelled, names: JSON.parse(b.names), cars: JSON.parse(b.cars), total: b.total, state: b.state } }
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params, req }) => { limit('cancel:' + req.socket.remoteAddress, 8); tx(() => cancelBooking(byToken(params.token))); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push({ name: 'sailings', description: 'Sailings on a date (YYYY-MM-DD) with bookings and stage', inputSchema: object({ date: s }), run: (a) => all('SELECT * FROM sailings WHERE date=? ORDER BY time', a.date ? day(a.date) : today()).map(shape).map((x) => ({ time: x.time, from: x.origin, to: x.destination, stage: x.cancelled ? 'cancelled' : x.stage, passengers: x.pax, seats: x.seats, vehicles: x.cars })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ferrybook is running: http://localhost:${await build().listen()}`)
