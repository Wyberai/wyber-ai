// Rentadesk: a coworking space. Members with plans and included hours, meeting
// rooms booked without clashes, door check-in by code, a monthly bill that does
// not change once raised.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(name TEXT PRIMARY KEY, fee INTEGER NOT NULL, hours INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, plan TEXT NOT NULL REFERENCES plans(name), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, seats INTEGER NOT NULL, rate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(id), member TEXT NOT NULL REFERENCES members(id), date TEXT NOT NULL, start INTEGER NOT NULL, hours INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', billed TEXT);
CREATE TABLE IF NOT EXISTS visits(member TEXT NOT NULL, date TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(member, date));
CREATE TABLE IF NOT EXISTS invoices(member TEXT NOT NULL, month TEXT NOT NULL, fee INTEGER NOT NULL, hours INTEGER NOT NULL, extra INTEGER NOT NULL, total INTEGER NOT NULL, lines TEXT NOT NULL, paid TEXT, PRIMARY KEY(member, month));
`
export const OPEN = 8, CLOSE = 20
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'rentadesk', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3089), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { space: 'The Foundry Coworking', currency: 'USD' })
      for (const [n, f, hrs] of [['Flex', 9000, 2], ['Desk', 22000, 8], ['Studio', 48000, 20]]) run('INSERT OR IGNORE INTO plans VALUES(?,?,?)', n, f, hrs)
      if (process.env.SAMPLE !== 'off') for (const [n, s, r] of [['Anvil', 4, 1500], ['Bellows', 8, 2800], ['Phone booth', 1, 500]]) run('INSERT OR IGNORE INTO rooms VALUES(?,?,?,?)', id(), n, s, r)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['space', 'currency'] })
  const today = () => isoDay(now())

  const member = (m) => { const x = get('SELECT * FROM members WHERE id=?', String(m)); must(x, 'Member not found', 404); return x }
  const room = (r) => { const x = get('SELECT * FROM rooms WHERE id=?', String(r)); must(x, 'Room not found', 404); return x }
  const plan = (n) => { const x = get('SELECT * FROM plans WHERE name=?', String(n)); must(x, 'Choose a plan'); return x }
  const used = (mid, month) => get("SELECT COALESCE(SUM(hours),0) n FROM bookings WHERE member=? AND state='booked' AND date LIKE ?", mid, month + '%').n
  const book = (m, b, staff = false) => tx(() => {
    must(m.active, 'This membership has ended', 409)
    const r = room(b.room), date = day(b.date), start = int(b.start, 'Start hour', OPEN, CLOSE - 1), hours = int(b.hours, 'Hours', 1, 8)
    // The desk can log a room already used earlier today; members cannot.
    must(date >= today() && (staff || date > today() || start >= now().getHours()), 'That time has passed', 409)
    must(date <= addDays(today(), 60), 'No more than two months ahead')
    must(start + hours <= CLOSE, `The space closes at ${CLOSE}:00`)
    must(!get("SELECT 1 FROM bookings WHERE room=? AND date=? AND state='booked' AND start < ? AND start+hours > ?", r.id, date, start + hours, start), `${r.name} is taken then`, 409)
    must(!get("SELECT 1 FROM invoices WHERE member=? AND month=?", m.id, date.slice(0, 7)), 'That month has already been billed', 409)
    run('INSERT INTO bookings(id,room,member,date,start,hours) VALUES(?,?,?,?,?,?)', id(), r.id, m.id, date, start, hours)
  })
  // A booking can be dropped free until the day before; after that it counts.
  const cancel = (bid, m, staff) => { const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b && (staff || b.member === m.id), 'Booking not found', 404); must(b.state === 'booked' && !b.billed, 'It cannot be cancelled now', 409); must(staff || b.date > today(), 'Too late to cancel: ask at the desk', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id) }
  const bill = (m, month) => {
    const p = plan(m.plan)
    const bookings = all("SELECT b.*, r.name room_name, r.rate FROM bookings b JOIN rooms r ON r.id=b.room WHERE member=? AND state='booked' AND date LIKE ? ORDER BY date, start", m.id, month + '%')
    let free = p.hours, extra = 0
    const lines = bookings.map((b) => { const covered = Math.min(free, b.hours); free -= covered; const charge = (b.hours - covered) * b.rate; extra += charge; return { date: b.date, room: b.room_name, hours: b.hours, covered, charge } })
    return { fee: p.fee, hours: lines.reduce((a, l) => a + l.hours, 0), extra, total: p.fee + extra, lines }
  }
  const raise = (month, user) => tx(() => { must(/^\d{4}-\d{2}$/.test(month), 'Month looks like 2027-03'); must(month < today().slice(0, 7), 'Bill a month once it has ended', 409); let n = 0; for (const m of all('SELECT * FROM members')) { if (get('SELECT 1 FROM invoices WHERE member=? AND month=?', m.id, month)) continue; const b = bill(m, month); if (!m.active && !b.hours) continue; run('INSERT INTO invoices(member,month,fee,hours,extra,total,lines) VALUES(?,?,?,?,?,?,?)', m.id, month, b.fee, b.hours, b.extra, b.total, JSON.stringify(b.lines)); run('UPDATE bookings SET billed=? WHERE member=? AND date LIKE ?', month, m.id, month + '%'); notify(m.email, `Your ${month} statement`, `/?me=${m.token}`); n++ } audit(user.name, `billed ${n} member(s) for ${month}`); emit('invoices.raised', { month, count: n }); return { raised: n } })
  const shape = (m) => ({ ...m, used: used(m.id, today().slice(0, 7)), included: plan(m.plan).hours, here: !!get('SELECT 1 FROM visits WHERE member=? AND date=?', m.id, today()) })
  const dayView = (date) => all("SELECT b.*, m.name member_name FROM bookings b JOIN members m ON m.id=b.member WHERE date=? AND state='booked' ORDER BY start", date)

  route('GET', '/api/space', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), open: OPEN, close: CLOSE, rooms: all('SELECT * FROM rooms ORDER BY seats'), plans: all('SELECT * FROM plans ORDER BY fee'), members: all('SELECT * FROM members WHERE active=1 ORDER BY name').map(shape), bookings: dayView(date) } })
  route('POST', '/api/members', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'Already a member', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email,plan) VALUES(?,?,?,?,?)', id(), token, str(body.name, 'Name', 80), to, plan(body.plan).name); notify(to, `Welcome to ${setting('space')}`, `/?me=${token}`) })
  route('POST', '/api/members/:id/plan', 'owner', ({ params, body }) => { run('UPDATE members SET plan=? WHERE id=?', plan(body.plan).name, member(params.id).id) })
  route('POST', '/api/members/:id/end', 'owner', ({ params, user }) => tx(() => { const m = member(params.id); must(m.active, 'Already ended', 409); run('UPDATE members SET active=0 WHERE id=?', m.id); run("UPDATE bookings SET state='cancelled' WHERE member=? AND date>? AND state='booked'", m.id, today()); audit(user.name, `ended ${m.name}`) }))
  route('POST', '/api/rooms', 'owner', ({ body }) => { const name = str(body.name, 'Room', 60); must(!get('SELECT 1 FROM rooms WHERE name=?', name), 'That room exists', 409); run('INSERT INTO rooms VALUES(?,?,?,?)', id(), name, int(body.seats, 'Seats', 1, 500), int(body.rate, 'Hourly rate', 0, 1e8)) })
  route('POST', '/api/bookings', 'staff', ({ body }) => book(member(body.member), body, true))
  route('POST', '/api/bookings/:id/cancel', 'staff', ({ params }) => cancel(params.id, null, true))
  route('POST', '/api/billing', 'owner', ({ body, user }) => raise(String(body.month ?? ''), user))
  route('GET', '/api/invoices', 'owner', () => all('SELECT i.*, m.name FROM invoices i JOIN members m ON m.id=i.member ORDER BY month DESC, m.name').map((i) => ({ ...i, lines: JSON.parse(i.lines) })))
  route('POST', '/api/invoices/paid', 'owner', ({ body, user }) => { const r = run('UPDATE invoices SET paid=? WHERE member=? AND month=? AND paid IS NULL', today(), String(body.member), String(body.month)); must(r.changes, 'Already paid', 409); audit(user.name, `recorded payment for ${body.month}`) })

  const byToken = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  // Others' bookings show as busy, with no names.
  const mine = (m, date) => ({ space: setting('space'), currency: setting('currency'), today: today(), date, open: OPEN, close: CLOSE, name: m.name, active: !!m.active, plan: plan(m.plan), used: used(m.id, today().slice(0, 7)), here: !!get('SELECT 1 FROM visits WHERE member=? AND date=?', m.id, today()), rooms: all('SELECT * FROM rooms ORDER BY seats'), busy: dayView(date).map((b) => ({ room: b.room, start: b.start, hours: b.hours, mine: b.member === m.id })), bookings: all("SELECT b.id, b.date, b.start, b.hours, r.name room_name FROM bookings b JOIN rooms r ON r.id=b.room WHERE member=? AND date>=? AND state='booked' ORDER BY date, start", m.id, today()), invoices: all('SELECT month, fee, extra, total, paid FROM invoices WHERE member=? ORDER BY month DESC', m.id) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, query }) => mine(byToken(params.token), query.date ? day(query.date) : today()))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 60); const m = byToken(params.token); if (body.action === 'checkin') { must(m.active, 'This membership has ended', 409); run('INSERT OR IGNORE INTO visits VALUES(?,?,?)', m.id, today(), now().getTime()) } else if (body.action === 'cancel') cancel(body.booking, m, false); else book(m, body); return mine(m, body.date ? day(body.date) : today()) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'in_today', description: 'Members checked in today and room bookings today', inputSchema: object({}), run: () => ({ here: all('SELECT m.name FROM visits v JOIN members m ON m.id=v.member WHERE date=?', today()).map((x) => x.name), bookings: dayView(today()).map((b) => ({ room: room(b.room).name, member: b.member_name, from: b.start, hours: b.hours })) }) },
    { name: 'unpaid_statements', description: 'Statements not yet paid, totals in cents', inputSchema: object({}), run: () => all('SELECT m.name, i.month, i.total FROM invoices i JOIN members m ON m.id=i.member WHERE paid IS NULL ORDER BY month') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Rentadesk is running: http://localhost:${await build().listen()}`)
