// Parishbook: halls and services. Rooms, a service rota, hire requests checked
// for clashes, approval, deposit and fee, and a public what's-on calendar.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, seats INTEGER NOT NULL, rate INTEGER NOT NULL, deposit INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, room_id TEXT NOT NULL REFERENCES rooms(id), title TEXT NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL, fee INTEGER NOT NULL DEFAULT 0, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, deposit_back INTEGER NOT NULL DEFAULT 0, leader TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
`
const time = (t) => { must(/^([01]\d|2[0-3]):(00|15|30|45)$/.test(t ?? ''), 'Times are to the quarter hour'); return t }
const hours = (a, b) => (Number(b.slice(0, 2)) * 60 + Number(b.slice(3)) - Number(a.slice(0, 2)) * 60 - Number(a.slice(3))) / 60
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'parishbook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3059), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { parish: 'St Aidan’s', currency: 'USD', buffer: '30' })
      if (process.env.SAMPLE !== 'off') for (const r of [['church', 'Church', 180, 4000, 10000], ['hall', 'Church hall', 90, 2500, 7500], ['room', 'Upper room', 20, 1000, 0]]) run('INSERT OR IGNORE INTO rooms VALUES(?,?,?,?,?)', ...r)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['parish', 'currency', 'buffer'] })
  const today = () => isoDay(now())

  const room = (r) => { const x = get('SELECT * FROM rooms WHERE id=?', String(r)); must(x, 'Choose a room'); return x }
  const booking = (b) => { const x = get('SELECT * FROM bookings WHERE id=?', String(b)); must(x, 'Booking not found', 404); return x }
  const shift = (t, min) => { const m = Math.max(0, Math.min(1439, Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + min)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
  // Services and confirmed hires hold the room, with time either side to set up and clear.
  const clash = (roomId, date, start, end, skip = '') => { const gap = Number(setting('buffer')); return get("SELECT title, start, end FROM bookings WHERE room_id=? AND date=? AND id<>? AND stage IN ('approved','confirmed','held') AND start<? AND end>?", roomId, date, skip, shift(end, gap), shift(start, -gap)) }
  const slot = (b) => { const date = day(b.date), start = time(b.start), end = time(b.end); must(end > start, 'It must end after it starts'); must(date >= today(), 'That day has passed'); return { date, start, end } }
  const service = (b) => tx(() => {
    const r = room(b.roomId), s = slot(b), weeks = int(b.weeks ?? 1, 'Weeks', 1, 26)
    for (let w = 0; w < weeks; w++) {
      const date = addDays(s.date, w * 7), hit = clash(r.id, date, s.start, s.end)
      must(!hit, `${date}: clashes with ${hit?.title} at ${hit?.start}`, 409)
      run("INSERT INTO bookings(id,token,room_id,title,kind,date,start,end,stage,leader,created) VALUES(?,?,?,?,'service',?,?,?,'confirmed',?,?)", id(), id() + id(), r.id, str(b.title, 'Service', 120), date, s.start, s.end, text(b.leader, 120), now().getTime())
    }
  })
  const request = (b) => tx(() => {
    const r = room(b.roomId), s = slot(b)
    const hit = clash(r.id, s.date, s.start, s.end)
    must(!hit, 'The room is not free then. Please try another time.', 409)
    const bid = id(), token = id() + id(), to = email(b.email)
    const fee = Math.round(hours(s.start, s.end) * r.rate)
    run("INSERT INTO bookings(id,token,room_id,title,kind,date,start,end,contact,email,stage,fee,deposit,created) VALUES(?,?,?,?,'hire',?,?,?,?,?,'requested',?,?,?)", bid, token, r.id, str(b.title, 'What it is for', 120), s.date, s.start, s.end, str(b.contact, 'Your name', 120), to, fee, r.deposit, now().getTime())
    notify(to, `We have your request for ${r.name}`, `Follow it here: /?booking=${token}`)
    emit('booking.requested', { room: r.name, date: s.date })
    return { id: bid, token }
  })
  const decide = (bid, b, user) => tx(() => {
    const x = booking(bid)
    must(x.kind === 'hire', 'Services do not need approval', 409)
    if (b.action === 'approve') {
      must(x.stage === 'requested', 'Already decided', 409)
      const hit = clash(x.room_id, x.date, x.start, x.end, x.id)
      must(!hit, `Clashes with ${hit?.title}`, 409)
      // A waived fee has nothing to wait for.
      const fee = b.fee != null ? int(b.fee, 'Fee', 0, 1e10) : x.fee
      const stage = fee + x.deposit === 0 ? 'confirmed' : 'approved'
      run('UPDATE bookings SET stage=?, fee=? WHERE id=?', stage, fee, x.id)
      notify(x.email, `Approved: ${x.title}`, `Please pay to confirm. /?booking=${x.token}`)
    } else if (b.action === 'decline') {
      must(['requested', 'approved'].includes(x.stage), 'Too late to decline', 409)
      run("UPDATE bookings SET stage='declined' WHERE id=?", x.id)
      notify(x.email, `About your request: ${x.title}`, str(b.reason, 'Give a reason', 500))
    } else {
      must(b.action === 'cancel', 'Unknown action')
      must(!['declined', 'cancelled'].includes(x.stage), 'Already closed', 409)
      run("UPDATE bookings SET stage='cancelled' WHERE id=?", x.id)
    }
    audit(user.name, `${b.action} ${x.title} on ${x.date}`)
  })
  const pay = (bid, amount, user) => tx(() => {
    const x = booking(bid)
    must(['approved', 'confirmed'].includes(x.stage), 'Approve it first', 409)
    const due = x.fee + x.deposit - x.paid
    const n = int(amount, 'Amount', 1, 1e10)
    must(n <= due, `Only ${(due / 100).toFixed(2)} is owed`, 409)
    const paid = x.paid + n
    run('UPDATE bookings SET paid=?, stage=? WHERE id=?', paid, paid >= x.fee + x.deposit ? 'confirmed' : x.stage, x.id)
    audit(user.name, `received ${(n / 100).toFixed(2)} for ${x.title}`)
  })
  const refund = (bid, user) => tx(() => { const x = booking(bid); must(x.deposit && x.paid >= x.fee + x.deposit && !x.deposit_back, 'No deposit to return', 409); must(x.date < today() || x.stage === 'cancelled', 'Return it after the event', 409); run('UPDATE bookings SET deposit_back=1 WHERE id=?', x.id); audit(user.name, `returned deposit for ${x.title}`) })
  const list = (from, to) => all('SELECT b.*, r.name room FROM bookings b JOIN rooms r ON r.id=b.room_id WHERE date BETWEEN ? AND ? ORDER BY date, start', from, to)

  route('GET', '/api/week', 'staff', ({ query }) => { const from = day(query.from || today()); return { from, today: today(), rooms: all('SELECT * FROM rooms ORDER BY seats DESC'), bookings: list(from, addDays(from, 6)).filter((b) => !['declined', 'cancelled'].includes(b.stage)) } })
  route('GET', '/api/hires', 'staff', () => all("SELECT b.*, r.name room FROM bookings b JOIN rooms r ON r.id=b.room_id WHERE kind='hire' ORDER BY stage='requested' DESC, date DESC LIMIT 200"))
  route('POST', '/api/services', 'staff', ({ body }) => service(body))
  route('POST', '/api/hires', 'staff', ({ body }) => ({ id: request(body).id }))
  route('POST', '/api/hires/:id', 'staff', ({ params, body, user }) => decide(params.id, body, user))
  route('POST', '/api/hires/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/hires/:id/refund', 'owner', ({ params, user }) => refund(params.id, user))
  route('POST', '/api/rooms', 'owner', ({ body }) => { const name = str(body.name, 'Room', 80); must(!get('SELECT 1 FROM rooms WHERE name=?', name), 'That room exists', 409); run('INSERT INTO rooms VALUES(?,?,?,?,?)', id(), name, int(body.seats, 'Seats', 1, 5000), int(body.rate, 'Hourly rate', 0, 1e9), int(body.deposit, 'Deposit', 0, 1e9)) })

  // The public sees services, when rooms are busy, and nothing about who hired them.
  route('GET', '/api/public/whats-on', 'anyone', () => ({ parish: setting('parish'), currency: setting('currency'), today: today(), rooms: all('SELECT * FROM rooms ORDER BY seats DESC'), days: list(today(), addDays(today(), 27)).filter((b) => ['approved', 'confirmed', 'held'].includes(b.stage)).map((b) => ({ date: b.date, start: b.start, end: b.end, room: b.room, title: b.kind === 'service' ? b.title : 'Private booking', service: b.kind === 'service' })) }))
  route('POST', '/api/public/request', 'anyone', ({ body, req }) => { limit('hire:' + req.socket.remoteAddress, 5); request(body); return { ok: true } })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => { const x = get('SELECT b.*, r.name room FROM bookings b JOIN rooms r ON r.id=b.room_id WHERE token=?', params.token); must(x, 'That link does not work', 404); return { parish: setting('parish'), currency: setting('currency'), title: x.title, room: x.room, date: x.date, start: x.start, end: x.end, stage: x.stage, fee: x.fee, deposit: x.deposit, paid: x.paid, depositBack: !!x.deposit_back } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'calendar', description: 'Services and hires between two dates', inputSchema: object({ from: s, to: s }, ['from', 'to']), run: (a) => list(day(a.from), day(a.to)).map(({ token, email: e, ...b }) => b) },
    { name: 'request_hire', description: 'Make a hire request (roomId, title, date, start, end, contact, email)', inputSchema: object({ roomId: s, title: s, date: s, start: s, end: s, contact: s, email: s }, ['roomId', 'title', 'date', 'start', 'end', 'contact', 'email']), run: (a) => ({ id: request(a).id }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Parishbook is running: http://localhost:${await build().listen()}`)
