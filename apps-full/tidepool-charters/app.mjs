// Tidepool Charters: days on the water. Trips sell by the seat or whole boat,
// never above the licensed number, waivers and weight are collected for the
// manifest, the skipper can stand a trip down for weather, and refunds follow.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS boats(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, licensed INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, boat TEXT NOT NULL REFERENCES boats(id), date TEXT NOT NULL, departs TEXT NOT NULL, hours INTEGER NOT NULL, title TEXT NOT NULL, seat INTEGER NOT NULL, whole INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open', why TEXT NOT NULL DEFAULT '', UNIQUE(boat, date, departs));
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, trip TEXT NOT NULL REFERENCES trips(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, seats INTEGER NOT NULL, whole INTEGER NOT NULL, price INTEGER NOT NULL, deposit INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, refund INTEGER NOT NULL DEFAULT 0, refunded TEXT, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS aboard(id TEXT PRIMARY KEY, booking TEXT NOT NULL, name TEXT NOT NULL, age INTEGER NOT NULL, contact TEXT NOT NULL, waiver TEXT NOT NULL, boarded TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tidepool-charters', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3171), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Tidepool Charters', currency: 'USD', depositPercent: '25', freeDays: '7' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM boats').length) { const a = id(), b = id(); run('INSERT INTO boats VALUES(?,?,?)', a, 'Kittiwake', 10); run('INSERT INTO boats VALUES(?,?,?)', b, 'Little Auk', 6); const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); for (const [boat, n, t, h_, title, seat, whole] of [[a, 3, '09:00', 6, 'Island day and lunch', 9500, 80000], [a, 10, '18:00', 3, 'Evening seal cruise', 4500, 38000], [b, 5, '07:00', 4, 'Dawn mackerel fishing', 6500, 34000], [b, 12, '10:00', 5, 'Cove hopping and swimming', 7500, 40000]]) run('INSERT INTO trips(id,boat,date,departs,hours,title,seat,whole) VALUES(?,?,?,?,?,?,?,?)', id(), boat, d(n), t, h_, title, seat, whole) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'depositPercent', 'freeDays'] })
  const today = () => isoDay(now())
  const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5)
  const trip = (tid) => { const t = get('SELECT t.*, b.name boat_name, b.licensed FROM trips t JOIN boats b ON b.id=t.boat WHERE t.id=?', String(tid)); must(t, 'Trip not found', 404); return t }
  const taken = (tid) => get("SELECT COALESCE(SUM(seats),0) n, COALESCE(MAX(whole),0) whole FROM bookings WHERE trip=? AND state='booked'", tid)
  const left = (t) => { const x = taken(t.id); return t.state !== 'open' || x.whole ? 0 : t.licensed - x.n }
  const stage = (t) => (left(t) <= 0 ? 'full' : left(t) <= 3 ? 'few seats' : 'open')
  const card = (t) => ({ id: t.id, date: t.date, departs: t.departs, hours: t.hours, title: t.title, boat: t.boat_name, seat: t.seat, whole: t.whole, left: Math.max(0, left(t)), whole_free: t.state === 'open' && taken(t.id).n === 0, stage: stage(t) })
  const upcoming = () => all("SELECT id FROM trips WHERE date>? AND state='open' ORDER BY date, departs", today()).map((x) => card(trip(x.id)))

  const book = (b) => tx(() => { const t = trip(b.trip); must(t.state === 'open' && t.date > today(), 'That trip is not taking bookings', 409); const whole = !!b.whole; const seats = whole ? t.licensed : int(b.seats, 'Seats', 1, 40); if (whole) must(taken(t.id).n === 0, 'Seats are already sold on that trip', 409); else must(seats <= left(t), left(t) > 0 ? `Only ${left(t)} seat(s) left` : 'That trip is full', 409); const price = whole ? t.whole : t.seat * seats; const deposit = Math.round((price * Number(setting('depositPercent'))) / 100); const token = id() + id(), ref = 'TC' + String(get('SELECT COUNT(*) n FROM bookings').n + 101), to = email(b.email); run('INSERT INTO bookings(id,token,ref,trip,name,email,phone,seats,whole,price,deposit) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, t.id, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), seats, whole ? 1 : 0, price, deposit); notify(to, `${ref}: ${t.title}, ${t.date}`, `Name everyone coming: /?booking=${token}`); emit('seats.booked', { ref, date: t.date }); return { token, ref, price, deposit } })
  const booking = (bid) => { const k = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(k, 'Booking not found', 404); return k }
  const byToken = (tk) => { const k = get('SELECT * FROM bookings WHERE token=?', tk); must(k, 'Booking not found', 404); return k }
  const people = (bid) => all('SELECT * FROM aboard WHERE booking=? ORDER BY rowid', bid)
  // Everyone aboard is named, with an emergency contact and an accepted waiver.
  const addPerson = (k, b) => tx(() => { const t = trip(k.trip); must(k.state === 'booked' && t.date >= today(), 'That booking is closed', 409); must(people(k.id).length < k.seats, 'Every seat is already named', 409); const age = int(b.age, 'Age', 0, 110); must(b.waiver === true, 'The waiver must be accepted'); must(age >= 18 || people(k.id).some((p) => p.age >= 18), 'Add an adult before any children', 409); run('INSERT INTO aboard(id,booking,name,age,contact,waiver) VALUES(?,?,?,?,?,?)', id(), k.id, str(b.name, 'Name', 60), age, str(b.contact, 'Emergency contact', 80), now().toISOString()) })
  const cancel = (k) => tx(() => { const t = trip(k.trip); must(k.state === 'booked' && t.date > today(), 'Too late to cancel online', 409); const refund = daysTo(t.date) >= Number(setting('freeDays')) ? k.paid : Math.max(0, k.paid - k.deposit); run("UPDATE bookings SET state='cancelled', refund=? WHERE id=?", refund, k.id); audit('customer', `${k.ref} cancelled, refund ${refund}`) })
  const takeMoney = (bid, b, user) => tx(() => { const k = booking(bid); must(k.state === 'booked', 'Booking is closed', 409); const amount = int(b.amount, 'Amount', 1, k.price - k.paid); run('UPDATE bookings SET paid=paid+? WHERE id=?', amount, k.id); audit(user.name, `${k.ref} took ${amount}`) })
  const standDown = (tid, b, user) => tx(() => { const t = trip(tid); must(t.state === 'open' && t.date >= today(), 'That trip is not open', 409); const why = str(b.why, 'Why', 200); run("UPDATE trips SET state='stood down', why=? WHERE id=?", why, t.id); const hit = all("SELECT * FROM bookings WHERE trip=? AND state='booked'", t.id); for (const k of hit) { run("UPDATE bookings SET state='stood down', refund=paid WHERE id=?", k.id); notify(k.email, `${t.title} on ${t.date} is off`, `${why}. Everything you paid comes back.`) } audit(user.name, `${t.date} ${t.title} stood down`); emit('trip.stood_down', { date: t.date }); return { told: hit.length } })
  const board = (pid, user) => { const p = get('SELECT a.*, k.price, k.paid, k.state, t.date FROM aboard a JOIN bookings k ON k.id=a.booking JOIN trips t ON t.id=k.trip WHERE a.id=?', String(pid)); must(p && p.date === today() && p.state === 'booked' && !p.boarded, 'Not waiting to board', 409); must(p.paid >= p.price, 'The balance is not paid', 409); run('UPDATE aboard SET boarded=? WHERE id=?', now().toISOString(), p.id); audit(user.name, `${p.name} aboard`) }

  route('GET', '/api/harbour', 'staff', () => ({ today: today(), currency: setting('currency'), boats: all('SELECT * FROM boats ORDER BY name'), trips: all("SELECT id FROM trips WHERE date>=? ORDER BY date, departs", today()).map((x) => { const t = trip(x.id); const list = all("SELECT * FROM bookings WHERE trip=? AND state='booked'", t.id).map(({ token, ...k }) => ({ ...k, people: people(k.id) })); return { ...t, left: Math.max(0, left(t)), stage: t.state === 'open' ? stage(t) : t.state, sold: taken(t.id).n, bookings: list } }), refunds: all('SELECT id, ref, name, email, refund FROM bookings WHERE refund>0 AND refunded IS NULL') }))
  route('POST', '/api/bookings/:id/pay', 'staff', ({ params, body, user }) => takeMoney(params.id, body, user))
  route('POST', '/api/bookings/:id/refunded', 'staff', ({ params, user }) => { must(run('UPDATE bookings SET refunded=? WHERE id=? AND refund>0 AND refunded IS NULL', today(), params.id).changes, 'Nothing to refund', 409); audit(user.name, 'refund sent') })
  route('POST', '/api/trips/:id/standdown', 'staff', ({ params, body, user }) => standDown(params.id, body, user))
  route('POST', '/api/aboard/:id/board', 'staff', ({ params, user }) => board(params.id, user))
  route('POST', '/api/trips', 'owner', ({ body }) => tx(() => { const boat = get('SELECT * FROM boats WHERE id=?', String(body.boat)); must(boat, 'Boat not found', 404); const date = day(body.date); must(date > today(), 'A day after today'); const departs = str(body.departs, 'Departs', 5); must(/^\d\d:\d\d$/.test(departs), 'A time like 09:00'); const hours = int(body.hours, 'Hours', 1, 12); const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3)); must(!all("SELECT * FROM trips WHERE boat=? AND date=? AND state='open'", boat.id, date).some((x) => mins(departs) < mins(x.departs) + x.hours * 60 + 30 && mins(x.departs) < mins(departs) + hours * 60 + 30), `${boat.name} is out then`, 409); run('INSERT INTO trips(id,boat,date,departs,hours,title,seat,whole) VALUES(?,?,?,?,?,?,?,?)', id(), boat.id, date, departs, hours, str(body.title, 'Trip', 80), int(body.seat, 'Seat price', 0, 1e7), int(body.whole, 'Whole boat price', 0, 1e8)) }))
  route('POST', '/api/boats', 'owner', ({ body }) => { run('INSERT INTO boats VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET licensed=excluded.licensed', id(), str(body.name, 'Boat', 40), int(body.licensed, 'Licensed passengers', 1, 500)) })

  route('GET', '/api/public/trips', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), depositPercent: Number(setting('depositPercent')), freeDays: Number(setting('freeDays')), trips: upcoming() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('sail:' + req.socket.remoteAddress, 10); return book(body) })
  const view = (k) => { const t = trip(k.trip); return { company: setting('company'), currency: setting('currency'), ref: k.ref, state: k.state, title: t.title, date: t.date, departs: t.departs, hours: t.hours, boat: t.boat_name, why: t.why, seats: k.seats, whole: !!k.whole, price: k.price, deposit: k.deposit, paid: k.paid, refund: k.refund, refunded: k.refunded, people: people(k.id).map((p) => ({ name: p.name, age: p.age })), canCancel: k.state === 'booked' && t.date > today() } }
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token', 'anyone', ({ params, body, req }) => { limit('crew:' + req.socket.remoteAddress, 60); const k = byToken(params.token); if (body.action === 'person') addPerson(k, body); else { must(body.action === 'cancel', 'Unknown action'); cancel(k) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'trips', description: 'Upcoming charter trips with seats left', inputSchema: object({}), run: () => upcoming().map(({ id: _, ...t }) => t) },
    { name: 'unnamed_seats', description: 'Bookings that still have passengers to be named', inputSchema: object({}), run: () => all("SELECT k.ref, k.seats - (SELECT COUNT(*) FROM aboard a WHERE a.booking=k.id) missing, t.date FROM bookings k JOIN trips t ON t.id=k.trip WHERE k.state='booked' AND t.date>=?", today()).filter((x) => x.missing > 0) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tidepool Charters is running: http://localhost:${await build().listen()}`)
