// Hallhire: community rooms by the hour. A request pencils the slot so no one
// else can take it, it lapses if not confirmed, weekly series are all or
// nothing, members pay less, and deposits are returned or kept with a reason.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, seats INTEGER NOT NULL, about TEXT NOT NULL, hourly INTEGER NOT NULL, deposit INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(email TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, room TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, purpose TEXT NOT NULL, people INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'pencilled', expires TEXT NOT NULL, fee INTEGER NOT NULL, deposit INTEGER NOT NULL, paid TEXT, returned INTEGER, kept_why TEXT);
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, request TEXT NOT NULL REFERENCES requests(id), room TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, finish INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'hallhire', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3156), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { hall: 'Hallhire', currency: 'USD', opens: '8', closes: '22', holdDays: '5', memberOff: '30' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM rooms').length) for (const [n, s, a, h, d] of [['Main hall', 120, 'Sprung floor, stage, kitchen hatch', 2800, 10000], ['Garden room', 30, 'Tables, projector, doors to the garden', 1600, 5000], ['Quiet room', 8, 'For meetings and tutoring', 900, 0]]) run('INSERT INTO rooms(id,name,seats,about,hourly,deposit) VALUES(?,?,?,?,?,?)', id(), n, s, a, h, d)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['hall', 'currency', 'opens', 'closes', 'holdDays', 'memberOff'] })
  const today = () => isoDay(now())
  // Pencilled requests nobody confirmed stop holding the room.
  const lapse = () => run("UPDATE requests SET state='lapsed' WHERE state='pencilled' AND expires<?", today())
  const LIVE = "r.state IN ('pencilled','confirmed','finished')"
  const room = (rid) => { const r = get('SELECT * FROM rooms WHERE id=?', String(rid)); must(r, 'Room not found', 404); return r }
  const taken = (rid, date) => { lapse(); return all(`SELECT s.start, s.finish, r.state FROM slots s JOIN requests r ON r.id=s.request WHERE s.room=? AND s.date=? AND ${LIVE} ORDER BY s.start`, rid, date) }
  const isMember = (mail) => !!get('SELECT 1 FROM members WHERE email=?', mail)

  const price = (r, hours, weeks, mail) => { const full = r.hourly * hours * weeks; return isMember(mail) ? Math.round(full * (100 - Number(setting('memberOff'))) / 100) : full }
  const request = (b) => tx(() => { const r = room(b.room); must(!r.closed, `${r.name} is closed for now`, 409); const date = day(b.date), start = int(b.start, 'From', 0, 23), hours = int(b.hours, 'Hours', 1, 14), weeks = int(b.weeks || 1, 'Weeks', 1, 26), people = int(b.people, 'People', 1, 100000); must(date > today() && date <= addDays(today(), 365), 'Choose a date from tomorrow, within a year'); must(start >= Number(setting('opens')) && start + hours <= Number(setting('closes')), `The building is open ${setting('opens')}:00 to ${setting('closes')}:00`); must(people <= r.seats, `${r.name} holds ${r.seats}`, 409); const dates = Array.from({ length: weeks }, (_, i) => addDays(date, 7 * i)); const clash = dates.filter((d) => taken(r.id, d).some((s) => start < s.finish && s.start < start + hours)); must(!clash.length, `Already booked on ${clash.join(', ')}`, 409); const rid = id(), token = id() + id(), ref = 'HH' + String(get('SELECT COUNT(*) n FROM requests').n + 101), to = email(b.email), fee = price(r, hours, weeks, to); run('INSERT INTO requests(id,token,ref,room,name,email,purpose,people,expires,fee,deposit) VALUES(?,?,?,?,?,?,?,?,?,?,?)', rid, token, ref, r.id, str(b.name, 'Name', 60), to, str(b.purpose, 'What it is for', 200), people, addDays(today(), Number(setting('holdDays'))), fee, r.deposit); for (const d of dates) run('INSERT INTO slots VALUES(?,?,?,?,?,?)', id(), rid, r.id, d, start, start + hours); notify(to, `${ref}: ${r.name} is pencilled in`, `/?booking=${token}`); emit('room.requested', { ref }); return { token, ref, fee, deposit: r.deposit } })
  const byId = (rid) => { lapse(); const x = get('SELECT * FROM requests WHERE id=?', String(rid)); must(x, 'Booking not found', 404); return x }
  const slotsOf = (rid) => all('SELECT date, start, finish FROM slots WHERE request=? ORDER BY date', rid)
  const confirm = (rid, user) => tx(() => { const x = byId(rid); must(x.state === 'pencilled', `It is ${x.state}`, 409); run("UPDATE requests SET state='confirmed' WHERE id=?", x.id); notify(x.email, `${x.ref} is confirmed`, `Fee and deposit due before the first date. /?booking=${x.token}`); audit(user.name, `${x.ref} confirmed`) })
  const decline = (x, why, who) => tx(() => { must(['pencilled', 'confirmed'].includes(x.state), `It is ${x.state}`, 409); run("UPDATE requests SET state='cancelled' WHERE id=?", x.id); notify(x.email, `${x.ref} is cancelled`, why); audit(who, `${x.ref} cancelled`); emit('room.freed', { ref: x.ref }) })
  const paid = (rid, user) => tx(() => { const x = byId(rid); must(x.state === 'confirmed' && !x.paid, 'Confirm first, and take it once', 409); run('UPDATE requests SET paid=? WHERE id=?', today(), x.id); audit(user.name, `${x.ref} paid ${x.fee + x.deposit}`) })
  // The deposit is settled only after the last date, and keeping any of it needs a reason.
  const close = (rid, b, user) => tx(() => { const x = byId(rid); must(x.state === 'confirmed' && x.paid, 'Nothing to close', 409); must(slotsOf(x.id).at(-1).date <= today(), 'The last date has not happened yet', 409); const back = int(b.returned, 'Returned', 0, x.deposit); const why = text(b.why, 300); must(back === x.deposit || why, 'Say why part of the deposit is kept'); run("UPDATE requests SET state='finished', returned=?, kept_why=? WHERE id=?", back, why || null, x.id); notify(x.email, `${x.ref}: deposit`, back === x.deposit ? 'Returned in full.' : `${back} of ${x.deposit} returned: ${why}`); audit(user.name, `${x.ref} closed`) })

  const full = (x) => { const { token, ...rest } = x; return { ...rest, room_name: room(x.room).name, member: isMember(x.email), dates: slotsOf(x.id) } }
  route('GET', '/api/desk', 'staff', ({ query }) => { lapse(); const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), opens: Number(setting('opens')), closes: Number(setting('closes')), rooms: all('SELECT * FROM rooms ORDER BY seats DESC'), grid: all(`SELECT s.room, s.start, s.finish, r.state, r.ref, r.name, r.purpose FROM slots s JOIN requests r ON r.id=s.request WHERE s.date=? AND ${LIVE}`, date), requests: all("SELECT * FROM requests WHERE state IN ('pencilled','confirmed') ORDER BY state='confirmed', expires").map(full), members: all('SELECT * FROM members ORDER BY name') } })
  route('POST', '/api/requests/:id/confirm', 'staff', ({ params, user }) => confirm(params.id, user))
  route('POST', '/api/requests/:id/cancel', 'staff', ({ params, body, user }) => decline(byId(params.id), str(body.why, 'Why', 200), user.name))
  route('POST', '/api/requests/:id/paid', 'staff', ({ params, user }) => paid(params.id, user))
  route('POST', '/api/requests/:id/close', 'staff', ({ params, body, user }) => close(params.id, body, user))
  route('POST', '/api/rooms', 'owner', ({ body }) => { run('INSERT INTO rooms(id,name,seats,about,hourly,deposit,closed) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET seats=excluded.seats, about=excluded.about, hourly=excluded.hourly, deposit=excluded.deposit, closed=excluded.closed', id(), str(body.name, 'Room', 60), int(body.seats, 'Seats', 1, 100000), str(body.about, 'About', 200), int(body.hourly, 'An hour', 0, 1e7), int(body.deposit || 0, 'Deposit', 0, 1e7), body.closed ? 1 : 0) })
  route('POST', '/api/members', 'staff', ({ body }) => { const mail = email(body.email); if (body.remove) run('DELETE FROM members WHERE email=?', mail); else run('INSERT INTO members VALUES(?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name', mail, str(body.name, 'Name', 60)) })

  route('GET', '/api/public/rooms', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : addDays(today(), 1); return { hall: setting('hall'), currency: setting('currency'), today: today(), date, opens: Number(setting('opens')), closes: Number(setting('closes')), holdDays: Number(setting('holdDays')), rooms: all('SELECT * FROM rooms ORDER BY seats DESC').map((r) => ({ ...r, taken: taken(r.id, date) })) } })
  route('POST', '/api/public/request', 'anyone', ({ body, req }) => { limit('hall:' + req.socket.remoteAddress, 8); return request(body) })
  const byToken = (t) => { lapse(); const x = get('SELECT * FROM requests WHERE token=?', t); must(x, 'Booking not found', 404); return x }
  const view = (x) => ({ hall: setting('hall'), currency: setting('currency'), ref: x.ref, room: room(x.room).name, state: x.state, expires: x.expires, fee: x.fee, deposit: x.deposit, paid: !!x.paid, returned: x.returned, why: x.kept_why, purpose: x.purpose, dates: slotsOf(x.id), canCancel: ['pencilled', 'confirmed'].includes(x.state) && !x.paid })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params }) => { const x = byToken(params.token); must(view(x).canCancel, 'Paid bookings: please ring the office', 409); decline(x, 'Cancelled by you.', 'hirer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'room_availability', description: 'Booked hours per room on a date, without who booked', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => all('SELECT id, name, seats FROM rooms WHERE closed=0').map((r) => ({ room: r.name, seats: r.seats, taken: taken(r.id, day(a.date)) })) },
    { name: 'waiting_requests', description: 'Pencilled requests still to be confirmed', inputSchema: object({}), run: () => { lapse(); return all("SELECT ref, expires, people FROM requests WHERE state='pencilled' ORDER BY expires") } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Hallhire is running: http://localhost:${await build().listen()}`)
