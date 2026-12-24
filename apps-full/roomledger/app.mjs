// Roomledger: hotel rooms. Stays that cannot collide, check-in only into an
// inspected room, housekeeping tasks created by departures, and maintenance.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(number TEXT PRIMARY KEY, type TEXT NOT NULL, floor INTEGER NOT NULL, rate INTEGER NOT NULL, clean TEXT NOT NULL DEFAULT 'inspected', cleaner_id TEXT, out_of_order TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(number), guest TEXT NOT NULL, arrive TEXT NOT NULL, depart TEXT NOT NULL, rate INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS extras(id TEXT PRIMARY KEY, stay_id TEXT NOT NULL REFERENCES stays(id), what TEXT NOT NULL, amount INTEGER NOT NULL);
`
const nightsBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5)

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'roomledger', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3028), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { hotel: 'The Gannet Rooms', currency: 'USD' })
      if (process.env.SAMPLE !== 'off') for (const floor of [1, 2]) for (const n of [1, 2, 3, 4, 5, 6]) run('INSERT OR IGNORE INTO rooms(number,type,floor,rate) VALUES(?,?,?,?)', `${floor}0${n}`, n > 4 ? 'Suite' : n % 2 ? 'Double' : 'Twin', floor, n > 4 ? 21000 : 12500)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['hotel', 'currency'], onRemove: (uid) => run('UPDATE rooms SET cleaner_id=NULL WHERE cleaner_id=?', uid) })
  const today = () => isoDay(now())

  const room = (n) => { const r = get('SELECT * FROM rooms WHERE number=?', String(n)); must(r, 'No such room', 404); return r }
  const stay = (sid) => { const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Stay not found', 404); return s }
  // Departure day is free for the next arrival.
  const clash = (n, arrive, depart, except = '') => get("SELECT * FROM stays WHERE room=? AND id<>? AND state IN ('booked','in') AND arrive<? AND (CASE WHEN state='in' AND depart<=? THEN ? ELSE depart END)>?", n, except, depart, today(), addDays(today(), 1), arrive)
  const bill = (s) => {
    const nights = Math.max(1, nightsBetween(s.arrive, s.depart))
    const extras = all('SELECT what, amount FROM extras WHERE stay_id=?', s.id)
    return { nights, room: nights * s.rate, extras, total: nights * s.rate + extras.reduce((n, e) => n + e.amount, 0) }
  }
  const board = () => all('SELECT r.*, u.name cleaner FROM rooms r LEFT JOIN users u ON u.id=r.cleaner_id ORDER BY r.floor, r.number').map((r) => {
    const inHouse = get("SELECT * FROM stays WHERE room=? AND state='in'", r.number)
    const next = get("SELECT * FROM stays WHERE room=? AND state='booked' AND arrive=?", r.number, today())
    const status = r.out_of_order ? 'out of order' : inHouse ? (inHouse.depart <= today() ? 'due out' : 'occupied') : r.clean
    return { ...r, status, stay: inHouse ? { id: inHouse.id, guest: inHouse.guest, depart: inHouse.depart } : null, arrival: next ? { id: next.id, guest: next.guest } : null, priority: !!next && r.clean !== 'inspected' }
  })

  function reserve(b) {
    return tx(() => {
      const r = room(b.room)
      const arrive = day(b.arrive), depart = day(b.depart)
      must(arrive >= today(), 'Arrival cannot be in the past')
      must(depart > arrive && nightsBetween(arrive, depart) <= 90, 'Departure must be after arrival, up to 90 nights')
      must(!r.out_of_order, `Room ${r.number} is out of order`, 409)
      const c = clash(r.number, arrive, depart)
      must(!c, `Room ${r.number} is taken by ${c?.guest} until ${c?.depart}`, 409)
      const sid = id()
      run('INSERT INTO stays(id,room,guest,arrive,depart,rate,note) VALUES(?,?,?,?,?,?,?)', sid, r.number, str(b.guest, 'Guest', 120), arrive, depart, b.rate ? int(b.rate, 'Rate', 0, 1e8) : r.rate, text(b.note, 300))
      return { id: sid }
    })
  }
  const act = (sid, b, user) => tx(() => {
    const s = stay(sid)
    if (b.action === 'checkin') {
      must(s.state === 'booked' && s.arrive <= today() && s.depart > today(), 'This booking is not due in today', 409)
      const r = room(s.room)
      must(r.clean === 'inspected' && !r.out_of_order, `Room ${r.number} is not ready (${r.out_of_order ? 'out of order' : r.clean})`, 409)
      must(!get("SELECT 1 FROM stays WHERE room=? AND state='in'", r.number), `Room ${r.number} is still occupied`, 409)
      run("UPDATE stays SET state='in' WHERE id=?", s.id)
    } else if (b.action === 'checkout') {
      must(s.state === 'in', 'Not checked in', 409)
      // Leaving early charges only the nights stayed, at least one.
      const depart = today() < s.depart ? (today() > s.arrive ? today() : addDays(s.arrive, 1)) : today()
      run("UPDATE stays SET state='out', depart=? WHERE id=?", depart, s.id)
      run("UPDATE rooms SET clean='dirty' WHERE number=?", s.room)
      emit('guest.departed', { room: s.room })
    } else if (b.action === 'cancel') {
      must(s.state === 'booked', 'Only a booking can be cancelled', 409)
      run("UPDATE stays SET state='cancelled' WHERE id=?", s.id)
    } else must(false, 'Unknown action')
    audit(user.name, `${b.action} room ${s.room}`)
    return bill(stay(sid))
  })
  // dirty -> cleaning -> clean -> inspected, and only a supervisor inspects.
  const house = (n, b, user) => tx(() => {
    const r = room(n)
    const next = { dirty: 'cleaning', cleaning: 'clean', clean: 'inspected' }[r.clean]
    if (b.to === 'dirty') run("UPDATE rooms SET clean='dirty' WHERE number=?", r.number)
    else {
      must(b.to === next, `Room ${r.number} is ${r.clean}`, 409)
      must(b.to !== 'inspected' || (user.role === 'owner' && !user.viaKey), 'A supervisor inspects rooms', 403)
      run('UPDATE rooms SET clean=?, cleaner_id=CASE WHEN ?=\'cleaning\' THEN ? ELSE cleaner_id END WHERE number=?', b.to, b.to, user.id, r.number)
    }
    audit(user.name, `room ${r.number} ${b.to}`)
  })
  const fault = (n, b, user) => { const r = room(n); run('UPDATE rooms SET out_of_order=? WHERE number=?', text(b.fault, 300), r.number); audit(user.name, `room ${r.number}: ${b.fault || 'back in service'}`); if (b.fault) emit('room.out_of_order', { room: r.number, fault: b.fault }) }
  const figures = () => {
    const total = get('SELECT COUNT(*) n FROM rooms').n
    const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i))
    return days.map((d) => { const sold = all("SELECT rate FROM stays WHERE state IN ('booked','in','out') AND arrive<=? AND depart>?", d, d); return { date: d, sold: sold.length, occupancy: total ? Math.round(sold.length / total * 100) : 0, revenue: sold.reduce((n, s) => n + s.rate, 0) } })
  }

  route('GET', '/api/board', 'staff', board)
  route('GET', '/api/stays', 'staff', () => all("SELECT * FROM stays WHERE state<>'cancelled' AND depart>=? ORDER BY arrive, room", addDays(today(), -7)).map((s) => ({ ...s, ...bill(s) })))
  route('POST', '/api/stays', 'staff', ({ body }) => reserve(body))
  route('POST', '/api/stays/:id/act', 'staff', ({ params, body, user }) => act(params.id, body, user))
  route('POST', '/api/stays/:id/extras', 'staff', ({ params, body }) => { const s = stay(params.id); must(s.state === 'in', 'Extras are added while the guest is in', 409); run('INSERT INTO extras VALUES(?,?,?,?)', id(), s.id, str(body.what, 'Item', 120), int(body.amount, 'Amount', 1, 1e8)) })
  route('POST', '/api/rooms/:n/house', 'staff', ({ params, body, user }) => house(params.n, body, user))
  route('POST', '/api/rooms/:n/fault', 'staff', ({ params, body, user }) => fault(params.n, body, user))
  route('POST', '/api/rooms', 'owner', ({ body }) => { const n = str(body.number, 'Number', 10); must(!get('SELECT 1 FROM rooms WHERE number=?', n), 'That room exists', 409); run('INSERT INTO rooms(number,type,floor,rate) VALUES(?,?,?,?)', n, str(body.type, 'Type', 40), int(body.floor, 'Floor', 0, 200), int(body.rate, 'Rate', 0, 1e8)) })
  route('GET', '/api/figures', 'owner', figures)

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'room_board', description: 'Every room with status, guest and today’s arrival', inputSchema: object({}), run: () => board() },
    { name: 'book_room', description: 'Reserve a room (dates YYYY-MM-DD)', inputSchema: object({ room: s, guest: s, arrive: s, depart: s, note: s }, ['room', 'guest', 'arrive', 'depart']), run: (a) => reserve(a) },
    { name: 'occupancy', description: 'Rooms sold and revenue (cents) for the next 14 days', inputSchema: object({}), run: () => figures() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Roomledger is running: http://localhost:${await build().listen()}`)
