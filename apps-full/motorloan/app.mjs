// Motorloan: borrow a car by the hour. Members are approved against their
// licence, cars are booked without overlap, fuel or charge and mileage are
// recorded at both ends, late returns and damage are charged and tracked.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cars(id TEXT PRIMARY KEY, reg TEXT UNIQUE NOT NULL, name TEXT NOT NULL, bay TEXT NOT NULL, power TEXT NOT NULL, hour INTEGER NOT NULL, per_mile INTEGER NOT NULL, odometer INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'parked');
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, licence TEXT NOT NULL, licence_until TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting');
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, car TEXT NOT NULL REFERENCES cars(id), member TEXT NOT NULL REFERENCES members(id), starts TEXT NOT NULL, hours INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', out_miles INTEGER, out_level INTEGER, back_miles INTEGER, back_level INTEGER, returned TEXT, time_fee INTEGER, mile_fee INTEGER, late_fee INTEGER, fuel_fee INTEGER, paid TEXT);
CREATE TABLE IF NOT EXISTS damage(id TEXT PRIMARY KEY, car TEXT NOT NULL, member TEXT, what TEXT NOT NULL, reported TEXT NOT NULL, fixed TEXT);
`
const HOUR = 36e5
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'motorloan', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3130), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { club: 'Motorloan', currency: 'USD', lateHour: '1500', refuel: '2000', maxHours: '48' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'lateHour', 'refuel', 'maxHours'] })
  const today = () => isoDay(now())
  const n = (k) => Number(setting(k))
  // Times are local "YYYY-MM-DDTHH:00".
  const local = (d) => `${isoDay(d)}T${String(d.getHours()).padStart(2, '0')}:00`
  const ends = (t) => local(new Date(new Date(t.starts).getTime() + t.hours * HOUR))
  const overlaps = (car, starts, hours, except = '') => { const a = new Date(starts).getTime(), b = a + hours * HOUR; return all("SELECT * FROM trips WHERE car=? AND state IN ('booked','out') AND id<>?", car, except).some((t) => { const c = new Date(t.starts).getTime(), d = t.state === 'out' ? Math.max(c + t.hours * HOUR, now().getTime()) : c + t.hours * HOUR; return a < d && c < b }) }

  const car = (c) => { const x = get('SELECT * FROM cars WHERE id=?', String(c)); must(x, 'Car not found', 404); return x }
  const member = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const stageOf = (c) => { if (c.state === 'off the road') return c.state; if (get("SELECT 1 FROM trips WHERE car=? AND state='out'", c.id)) return 'booked'; return c.state }
  const cars = () => all('SELECT * FROM cars ORDER BY name').map((c) => ({ ...c, stage: stageOf(c), next: all("SELECT starts, hours, state FROM trips WHERE car=? AND state IN ('booked','out') ORDER BY starts LIMIT 6", c.id).map((t) => ({ starts: t.starts, ends: ends(t), state: t.state })) }))

  const join_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You have applied already: use your link', 409); const until = day(b.licence_until, 'Licence expiry'); must(until > today(), 'That licence has expired'); const token = id() + id(); run('INSERT INTO members(id,token,name,email,licence,licence_until) VALUES(?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.licence, 'Licence number', 30), until); notify(to, `Your ${setting('club')} application`, `/?me=${token}`); emit('member.applied', {}); return { token } }
  const book = (m, b) => tx(() => { must(m.state === 'approved', 'Your licence has not been checked yet', 403); const c = car(b.car); must(c.state !== 'off the road', 'That car is off the road', 409); const starts = str(b.starts, 'Start', 16); must(/^\d{4}-\d\d-\d\dT\d\d:00$/.test(starts), 'Start on the hour'); must(starts >= local(now()), 'That time has gone', 409); must(starts <= `${addDays(today(), 30)}T23:00`, 'Book up to 30 days ahead'); const hours = int(b.hours, 'Hours', 1, n('maxHours')); must(m.licence_until >= starts.slice(0, 10), 'Your licence runs out before then', 409); must(!overlaps(c.id, starts, hours), 'Someone has it then', 409); must(get("SELECT COUNT(*) n FROM trips WHERE member=? AND state IN ('booked','out')", m.id).n < 3, 'Three bookings at a time', 409); run('INSERT INTO trips(id,car,member,starts,hours) VALUES(?,?,?,?,?)', id(), c.id, m.id, starts, hours); notify(m.email, `${c.name} from ${starts.replace('T', ' ')}`, `Bay ${c.bay}`); emit('car.booked', { car: c.reg, starts }) })
  const myTrip = (m, tid) => { const t = get('SELECT * FROM trips WHERE id=? AND member=?', String(tid), m.id); must(t, 'Booking not found', 404); return t }
  // Pick-up records the start reading; any damage seen is logged against nobody.
  const pickup = (m, b) => tx(() => { const t = myTrip(m, b.trip); must(t.state === 'booked', 'Not waiting', 409); const c = car(t.car); must(local(now()) >= local(new Date(new Date(t.starts).getTime() - HOUR)) && local(now()) < ends(t), 'Too early or too late to start', 409); must(!get("SELECT 1 FROM trips WHERE car=? AND state='out'", c.id), 'The last driver has not brought it back', 409); const miles = int(b.miles, 'Odometer', c.odometer, c.odometer + 500); run("UPDATE trips SET state='out', out_miles=?, out_level=? WHERE id=?", miles, int(b.level, 'Fuel or charge, percent', 0, 100), t.id); if (b.damage) run('INSERT INTO damage(id,car,what,reported) VALUES(?,?,?,?)', id(), c.id, `Seen at pick-up: ${str(b.damage, 'Damage', 300)}`, today()) })
  const bringBack = (m, b) => tx(() => { const t = myTrip(m, b.trip); must(t.state === 'out', 'You do not have this car out', 409); const c = car(t.car); const miles = int(b.miles, 'Odometer', t.out_miles, t.out_miles + 5000), level = int(b.level, 'Fuel or charge, percent', 0, 100); const late = Math.max(0, Math.ceil((now() - new Date(ends(t))) / HOUR)); const time = t.hours * c.hour, mile = (miles - t.out_miles) * c.per_mile, lateFee = late * (c.hour + n('lateHour')), fuel = level < 25 && level < t.out_level ? n('refuel') : 0; run("UPDATE trips SET state='done', back_miles=?, back_level=?, returned=?, time_fee=?, mile_fee=?, late_fee=?, fuel_fee=? WHERE id=?", miles, level, local(now()), time, mile, lateFee, fuel, t.id); run('UPDATE cars SET odometer=?, state=CASE WHEN state=\'off the road\' THEN state WHEN power=\'electric\' AND ?<40 THEN \'charging\' ELSE \'parked\' END WHERE id=?', miles, level, c.id); if (b.damage) { run('INSERT INTO damage(id,car,member,what,reported) VALUES(?,?,?,?,?)', id(), c.id, m.id, str(b.damage, 'Damage', 300), today()); emit('damage.reported', { car: c.reg }) } notify(m.email, `Trip receipt: ${((time + mile + lateFee + fuel) / 100).toFixed(2)}`, `/?me=${m.token}`) })
  const trips = (where, ...args) => all(`SELECT t.*, c.name car_name, c.reg, c.bay, m.name member_name FROM trips t JOIN cars c ON c.id=t.car JOIN members m ON m.id=t.member ${where} ORDER BY t.starts DESC LIMIT 60`, ...args).map((t) => ({ ...t, ends: ends(t), total: t.time_fee === null ? null : t.time_fee + t.mile_fee + t.late_fee + t.fuel_fee, overdue: t.state === 'out' && ends(t) < local(now()) }))

  route('GET', '/api/fleet', 'staff', () => ({ currency: setting('currency'), now: local(now()), cars: cars(), trips: trips(''), members: all('SELECT id, name, email, licence, licence_until, state FROM members ORDER BY state<>\'waiting\', name'), damage: all('SELECT d.*, c.reg, m.name member FROM damage d JOIN cars c ON c.id=d.car LEFT JOIN members m ON m.id=d.member ORDER BY d.fixed IS NOT NULL, d.reported DESC LIMIT 40') }))
  route('POST', '/api/cars', 'owner', ({ body }) => { must(['petrol', 'diesel', 'electric', 'hybrid'].includes(body.power), 'Power'); run('INSERT INTO cars(id,reg,name,bay,power,hour,per_mile,odometer) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(reg) DO UPDATE SET name=excluded.name, bay=excluded.bay, power=excluded.power, hour=excluded.hour, per_mile=excluded.per_mile', id(), str(body.reg, 'Registration', 12).toUpperCase(), str(body.name, 'Car', 60), str(body.bay, 'Bay', 40), body.power, int(body.hour, 'Per hour', 0, 1e6), int(body.per_mile, 'Per mile', 0, 1e5), int(body.odometer, 'Odometer', 0, 2e6)) })
  route('POST', '/api/cars/:id/state', 'staff', ({ params, body, user }) => tx(() => { const c = car(params.id); must(['parked', 'charging', 'off the road'].includes(body.state), 'Unknown state'); run('UPDATE cars SET state=? WHERE id=?', body.state, c.id); if (body.state === 'off the road') for (const t of all("SELECT t.id, m.email FROM trips t JOIN members m ON m.id=t.member WHERE t.car=? AND t.state='booked'", c.id)) { run("UPDATE trips SET state='cancelled' WHERE id=?", t.id); notify(t.email, `Your booking for ${c.name} is cancelled`, 'The car is off the road.') } audit(user.name, `${c.reg} ${body.state}`) }))
  route('POST', '/api/members/:id/state', 'owner', ({ params, body, user }) => { must(['approved', 'suspended'].includes(body.state), 'approved or suspended'); const m = get('SELECT * FROM members WHERE id=?', params.id); must(m, 'Member not found', 404); run('UPDATE members SET state=? WHERE id=?', body.state, m.id); notify(m.email, `Your membership is ${body.state}`, `/?me=${m.token}`); audit(user.name, `member ${body.state}`) })
  route('POST', '/api/trips/:id/paid', 'staff', ({ params, user }) => { const r = run("UPDATE trips SET paid=? WHERE id=? AND paid IS NULL AND state='done'", today(), params.id); must(r.changes, 'Nothing to pay', 409); audit(user.name, 'trip paid') })
  route('POST', '/api/damage/:id/fixed', 'staff', ({ params, user }) => { const r = run('UPDATE damage SET fixed=? WHERE id=? AND fixed IS NULL', today(), params.id); must(r.changes, 'Already fixed', 409); audit(user.name, 'damage repaired') })

  const publicCars = () => cars().map(({ odometer, state, ...c }) => c)
  route('GET', '/api/public/cars', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), now: local(now()), cars: publicCars() }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 8); return join_(body) })
  const view = (m) => ({ club: setting('club'), currency: setting('currency'), now: local(now()), name: m.name, state: m.state, cars: publicCars(), trips: trips('WHERE t.member=?', m.id).map(({ member_name, ...t }) => t) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(member(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const m = member(params.token); if (body.action === 'book') book(m, body); else if (body.action === 'pickup') pickup(m, body); else if (body.action === 'return') bringBack(m, body); else { must(body.action === 'cancel', 'Unknown action'); const t = myTrip(m, body.trip); must(t.state === 'booked', 'Cannot cancel that', 409); run("UPDATE trips SET state='cancelled' WHERE id=?", t.id) } return view(member(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'fleet_now', description: 'Where each car is and its next bookings', inputSchema: object({}), run: () => publicCars().map((c) => ({ reg: c.reg, car: c.name, bay: c.bay, status: c.stage, next: c.next })) },
    { name: 'overdue_and_damage', description: 'Late cars and unrepaired damage', inputSchema: object({}), run: () => ({ overdue: trips("WHERE t.state='out'").filter((t) => t.overdue).map((t) => ({ reg: t.reg, due: t.ends })), damage: all('SELECT c.reg, d.what, d.reported FROM damage d JOIN cars c ON c.id=d.car WHERE d.fixed IS NULL') }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Motorloan is running: http://localhost:${await build().listen()}`)
