// Reelhouse: a small cinema. Screenings in screens with real seat maps, seats
// held while you pay at the desk, tickets by code, door check-in, box office.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS screens(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, rows INTEGER NOT NULL, width INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shows(id TEXT PRIMARY KEY, film TEXT NOT NULL, minutes INTEGER NOT NULL, rating TEXT NOT NULL, screen TEXT NOT NULL REFERENCES screens(id), date TEXT NOT NULL, time TEXT NOT NULL, price INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, show TEXT NOT NULL REFERENCES shows(id), name TEXT NOT NULL, email TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS seats(show TEXT NOT NULL, seat TEXT NOT NULL, booking TEXT NOT NULL, PRIMARY KEY(show, seat));
`
export const minutes = (t) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t)), 'Times look like 19:30'); const [h, m] = t.split(':').map(Number); return h * 60 + m }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'reelhouse', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3104), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { cinema: 'The Reelhouse', currency: 'USD', turnaround: '20' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM screens').length) { run('INSERT INTO screens VALUES(?,?,?,?)', id(), 'The Velvet Room', 6, 10); run('INSERT INTO screens VALUES(?,?,?,?)', id(), 'Attic', 4, 6) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['cinema', 'currency', 'turnaround'] })
  const today = () => isoDay(now())
  const past = (s) => s.date < today() || (s.date === today() && minutes(s.time) <= now().getHours() * 60 + now().getMinutes())

  const show = (s) => { const x = get('SELECT w.*, s.name screen_name, s.rows, s.width FROM shows w JOIN screens s ON s.id=w.screen WHERE w.id=?', String(s)); must(x, 'Screening not found', 404); return x }
  const sold = (sid) => all('SELECT seat FROM seats WHERE show=?', sid).map((r) => r.seat)
  const shape = (s) => { const size = s.rows * s.width, n = sold(s.id).length; return { ...s, size, sold: n, stage: n >= size ? 'sold out' : size - n <= size * 0.15 ? 'few left' : 'on sale' } }
  const listing = (from, to) => all('SELECT w.*, s.name screen_name, s.rows, s.width FROM shows w JOIN screens s ON s.id=w.screen WHERE w.date>=? AND w.date<=? AND w.off=0 ORDER BY w.date, w.time', from, to).map(shape)

  const schedule = (b) => tx(() => {
    const screen = get('SELECT * FROM screens WHERE id=?', String(b.screen)); must(screen, 'Choose a screen')
    const date = day(b.date), start = minutes(b.time), length = int(b.minutes, 'Running time', 1, 400), gap = Number(setting('turnaround'))
    must(date >= today(), 'That day has gone')
    for (const o of all('SELECT film, time, minutes FROM shows WHERE screen=? AND date=? AND off=0', screen.id, date)) { const s = minutes(o.time); must(start >= s + o.minutes + gap || start + length + gap <= s, `Clashes with ${o.film} at ${o.time}`, 409) }
    run('INSERT INTO shows(id,film,minutes,rating,screen,date,time,price) VALUES(?,?,?,?,?,?,?,?)', id(), str(b.film, 'Film', 120), length, str(b.rating, 'Certificate', 10), screen.id, date, b.time, int(b.price, 'Ticket price', 0, 1e7))
  })
  const book = (b) => tx(() => {
    const s = show(b.show); must(!s.off, 'That screening is cancelled', 409); must(!past(s), 'It has started', 409)
    const seats = [...new Set(Array.isArray(b.seats) ? b.seats.map(String) : [])]
    must(seats.length >= 1 && seats.length <= 8, 'Choose 1 to 8 seats')
    const taken = new Set(sold(s.id))
    for (const seat of seats) { const m = seat.match(/^([A-Z])(\d{1,2})$/); must(m && m[1].charCodeAt(0) - 65 < s.rows && Number(m[2]) >= 1 && Number(m[2]) <= s.width, `There is no seat ${seat}`); must(!taken.has(seat), `${seat} has just been taken`, 409) }
    const bid = id(), token = id() + id(), code = 'R' + id().replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase(), to = email(b.email)
    run('INSERT INTO bookings(id,token,code,show,name,email,total) VALUES(?,?,?,?,?,?,?)', bid, token, code, s.id, str(b.name, 'Name', 60), to, s.price * seats.length)
    for (const seat of seats) run('INSERT INTO seats VALUES(?,?,?)', s.id, seat, bid)
    notify(to, `${s.film}, ${s.date} ${s.time}`, `Seats ${seats.join(', ')} · ${code}\n/?ticket=${token}`); emit('tickets.booked', { film: s.film, seats: seats.length })
    return { token, code }
  })
  const release = (b) => { run('DELETE FROM seats WHERE booking=?', b.id); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id) }
  const admit = (code, sid, user) => { const b = get('SELECT b.*, w.date, w.film FROM bookings b JOIN shows w ON w.id=b.show WHERE b.code=?', String(code ?? '').trim().toUpperCase()); must(b, 'No ticket with that code', 404); must(b.show === sid, `That ticket is for ${b.film} on ${b.date}`, 409); must(b.state !== 'used', 'Already used', 409); must(b.state === 'booked', 'That booking was cancelled', 409); must(b.date === today(), 'Not today', 409); run("UPDATE bookings SET state='used' WHERE id=?", b.id); audit(user.name, `admitted ${b.code}`); return { name: b.name, seats: all('SELECT seat FROM seats WHERE booking=?', b.id).map((r) => r.seat), due: b.total } }
  const cancelShow = (sid, user) => tx(() => { const s = show(sid); must(!s.off, 'Already cancelled', 409); run('UPDATE shows SET off=1 WHERE id=?', s.id); const list = all("SELECT * FROM bookings WHERE show=? AND state='booked'", s.id); for (const b of list) { release(b); notify(b.email, `Cancelled: ${s.film} on ${s.date}`, 'Your seats have been released.') } audit(user.name, `cancelled ${s.film} ${s.date} ${s.time}`); return { told: list.length } })
  const office = () => all("SELECT w.film, COUNT(s.seat) tickets, COALESCE(SUM(w.price),0) takings FROM shows w JOIN seats s ON s.show=w.id WHERE w.date>=? GROUP BY w.film ORDER BY takings DESC", addDays(today(), -30))

  route('GET', '/api/house', 'staff', () => ({ today: today(), currency: setting('currency'), screens: all('SELECT * FROM screens ORDER BY rows*width DESC'), shows: listing(today(), addDays(today(), 14)) }))
  route('GET', '/api/shows/:id', 'staff', ({ params }) => ({ ...shape(show(params.id)), taken: sold(params.id), bookings: all("SELECT b.code, b.name, b.state, b.total, (SELECT group_concat(seat, ', ') FROM seats WHERE booking=b.id) seats FROM bookings b WHERE b.show=? AND b.state<>'cancelled' ORDER BY b.name", params.id) }))
  route('GET', '/api/office', 'owner', () => office())
  route('POST', '/api/shows', 'staff', ({ body }) => schedule(body))
  route('POST', '/api/shows/:id/cancel', 'owner', ({ params, user }) => cancelShow(params.id, user))
  route('POST', '/api/shows/:id/admit', 'staff', ({ params, body, user }) => admit(body.code, params.id, user))
  route('POST', '/api/screens', 'owner', ({ body }) => run('INSERT INTO screens VALUES(?,?,?,?)', id(), str(body.name, 'Name', 40), int(body.rows, 'Rows', 1, 20), int(body.width, 'Seats in a row', 1, 30)))

  route('GET', '/api/public/listing', 'anyone', () => ({ cinema: setting('cinema'), currency: setting('currency'), shows: listing(today(), addDays(today(), 14)).filter((s) => !past(s)).map(({ id, film, minutes, rating, date, time, price, screen_name, stage }) => ({ id, film, minutes, rating, date, time, price, screen: screen_name, stage })) }))
  route('GET', '/api/public/shows/:id', 'anyone', ({ params }) => { const s = show(params.id); must(!s.off && !past(s), 'Not on sale', 409); return { currency: setting('currency'), id: s.id, film: s.film, date: s.date, time: s.time, price: s.price, screen: s.screen_name, rows: s.rows, width: s.width, taken: sold(s.id) } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 20); return book(body) })
  const byToken = (t) => { const b = get('SELECT b.*, w.film, w.date, w.time, w.minutes, w.off, s.name screen FROM bookings b JOIN shows w ON w.id=b.show JOIN screens s ON s.id=w.screen WHERE b.token=?', t); must(b, 'Ticket not found', 404); return b }
  const view = (b) => ({ cinema: setting('cinema'), currency: setting('currency'), code: b.code, film: b.film, date: b.date, time: b.time, screen: b.screen, total: b.total, state: b.state, seats: all('SELECT seat FROM seats WHERE booking=?', b.id).map((r) => r.seat), canCancel: b.state === 'booked' && !past(b) })
  route('GET', '/api/public/ticket/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/ticket/:token/cancel', 'anyone', ({ params, req }) => { limit('uncancel:' + req.socket.remoteAddress, 10); const b = byToken(params.token); must(view(b).canCancel, 'Too late to cancel', 409); tx(() => release(b)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'screenings', description: 'Screenings for the next 14 days with seats sold', inputSchema: object({}), run: () => listing(today(), addDays(today(), 14)).map((s) => ({ film: s.film, date: s.date, time: s.time, screen: s.screen_name, sold: s.sold, seats: s.size })) },
    { name: 'box_office', description: 'Tickets and takings in cents by film over 30 days and ahead', inputSchema: object({}), run: () => office() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Reelhouse is running: http://localhost:${await build().listen()}`)
