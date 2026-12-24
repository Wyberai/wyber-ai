// Highfield Equestrian: calm horses, patient teaching. Riders matched to horses
// by level and weight, lessons of four at most, horses that are never worked past
// their daily limit, and a hat check and consent for under eighteens.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS horses(name TEXT PRIMARY KEY, level INTEGER NOT NULL, max_kg INTEGER NOT NULL, per_day INTEGER NOT NULL, rest INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS rides(id TEXT PRIMARY KEY, date TEXT NOT NULL, time TEXT NOT NULL, kind TEXT NOT NULL, level INTEGER NOT NULL, price INTEGER NOT NULL, teacher TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0, UNIQUE(date, time, teacher));
CREATE TABLE IF NOT EXISTS riders(id TEXT PRIMARY KEY, token TEXT NOT NULL, ride TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE, rider TEXT NOT NULL, age INTEGER NOT NULL, kg INTEGER NOT NULL, level INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, guardian TEXT NOT NULL, medical TEXT NOT NULL, horse TEXT REFERENCES horses(name), state TEXT NOT NULL DEFAULT 'booked', paid INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
`
export const LEVELS = ['First time', 'Improving', 'Advanced']
const HORSES = [['Biscuit', 0, 80, 3], ['Maple', 0, 70, 3], ['Domino', 1, 90, 3], ['Juniper', 1, 75, 3], ['Captain', 2, 95, 2], ['Pepper', 0, 45, 4]]
const MAX = 4
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'highfield-equestrian', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3363), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { yard: 'Highfield Equestrian', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM horses LIMIT 1')) for (const x of HORSES) run('INSERT INTO horses(name,level,max_kg,per_day) VALUES(?,?,?,?)', ...x) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['yard', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const ride = (rid) => { const r = get('SELECT * FROM rides WHERE id=?', String(rid)); must(r, 'Ride not found', 404); return r }
  const booked = (r) => all("SELECT * FROM riders WHERE ride=? AND state<>'cancelled'", r.id)
  const worked = (horse, date) => get("SELECT COUNT(*) n FROM riders b JOIN rides r ON r.id=b.ride WHERE b.horse=? AND r.date=? AND r.off=0 AND b.state<>'cancelled'", horse, date).n
  const busy = (horse, r) => !!get("SELECT 1 FROM riders b JOIN rides x ON x.id=b.ride WHERE b.horse=? AND x.date=? AND x.time=? AND x.off=0 AND b.state<>'cancelled'", horse, r.date, r.time)
  // A horse suits a rider when it can carry them, is no sharper than their level, has not done its day and is free that hour.
  const suited = (r, level, kg) => all('SELECT * FROM horses WHERE rest=0 AND max_kg>=? AND level<=? ORDER BY level DESC, max_kg, name', kg, level).find((x) => !busy(x.name, r) && worked(x.name, r.date) < x.per_day)
  const lvl = (v) => int(v, 'Level', 0, 2)
  const book = (b) => tx(() => { const r = ride(b.ride); must(!r.off && r.date > today(), 'That ride is closed', 409); must(booked(r).length < MAX, 'That ride is full', 409); const age = int(b.age, 'Age', 5, 99), kg = int(b.kg, 'Weight in kilograms', 15, 150), level = lvl(b.level); must(level >= r.level, `This ride is for ${LEVELS[r.level].toLowerCase()} riders and up`, 409); const guardian = text(b.guardian, 80); must(age >= 18 || guardian, 'A parent or guardian must sign for under eighteens'); const horse = suited(r, level, kg); must(horse, 'No suitable horse is free for that ride. Ring us.', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO riders(id,token,ride,rider,age,kg,level,email,phone,guardian,medical,horse) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, r.id, str(b.rider, 'Rider name', 80), age, kg, level, mail, str(b.phone, 'Phone', 30), guardian, text(b.medical, 400), horse.name); notify(mail, `${r.kind} on ${r.date} at ${r.time}`, `Your horse is ${horse.name}. Arrive fifteen minutes early. /?ride=${token}`); emit('ride.booked', { date: r.date }); return { token } })
  const open = (level) => all('SELECT * FROM rides WHERE off=0 AND date>? ORDER BY date, time LIMIT 30', today()).filter((r) => level === undefined || level >= r.level).map((r) => ({ id: r.id, date: r.date, time: r.time, kind: r.kind, level: r.level, price: r.price, places: MAX - booked(r).length }))
  const cancelRide = (r, why) => { run('UPDATE rides SET off=1 WHERE id=?', r.id); for (const b of booked(r)) { run("UPDATE riders SET state='cancelled', note=? WHERE id=?", why, b.id); notify(b.email, `${r.kind} on ${r.date} is off`, why) } }
  const own = (token) => { const b = get('SELECT * FROM riders WHERE token=?', token); must(b, 'Not found', 404); return b }
  const theirs = (b) => { const r = ride(b.ride); return { yard: setting('yard'), phone: setting('phone'), currency: setting('currency'), rider: b.rider, horse: b.horse, state: b.state, note: b.note, paid: !!b.paid, kind: r.kind, date: r.date, time: r.time, price: r.price, canCancel: b.state === 'booked' && r.date > addDays(today(), 1) } }

  route('GET', '/api/public/yard', 'anyone', () => ({ yard: setting('yard'), phone: setting('phone'), currency: setting('currency'), levels: LEVELS, rides: open() }))
  route('POST', '/api/public/riders', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/ride/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/ride/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 30); tx(() => { const b = own(params.token); must(theirs(b).canCancel, 'Within a day of the ride, please ring us', 409); run("UPDATE riders SET state='cancelled' WHERE id=?", b.id) }); return theirs(own(params.token)) })
  route('GET', '/api/tackroom', 'staff', () => { const t = today(); return { today: t, currency: setting('currency'), levels: LEVELS, horses: all('SELECT * FROM horses ORDER BY name').map((x) => ({ ...x, today: worked(x.name, t) })), rides: all('SELECT * FROM rides WHERE date>=? AND off=0 ORDER BY date, time LIMIT 30', t).map((r) => ({ ...r, riders: booked(r).map(({ token, ...b }) => b) })) } })
  route('POST', '/api/rides', 'staff', ({ body }) => { const date = day(body.date); must(date > today(), 'A future date'); const time = str(body.time, 'Time', 5); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Time like 10:00'); const teacher = str(body.teacher, 'Teacher', 60); must(!get('SELECT 1 FROM rides WHERE date=? AND time=? AND teacher=? AND off=0', date, time, teacher), 'They are already teaching then', 409); run('DELETE FROM rides WHERE date=? AND time=? AND teacher=? AND off=1', date, time, teacher); run('INSERT INTO rides(id,date,time,kind,level,price,teacher) VALUES(?,?,?,?,?,?,?)', id(), date, time, str(body.kind, 'Kind of ride', 60), lvl(body.level), int(body.price, 'Price', 0, 1e7), teacher) })
  route('POST', '/api/rides/:id/off', 'staff', ({ params, body, user }) => tx(() => { const r = ride(params.id); must(!r.off, 'Already cancelled', 409); cancelRide(r, str(body.why, 'Why', 200)); audit(user.name, `cancelled ${r.date} ${r.time}`) }))
  route('POST', '/api/riders/:id', 'staff', ({ params, body, user }) => tx(() => { const b = get('SELECT * FROM riders WHERE id=?', params.id); must(b && b.state !== 'cancelled', 'Not an open booking', 409); const r = ride(b.ride); if (body.what === 'horse') { const x = get('SELECT * FROM horses WHERE name=?', String(body.horse)); must(x && !x.rest, 'That horse is resting', 409); must(x.max_kg >= b.kg, `${x.name} cannot carry ${b.kg} kg`, 409); must(x.level <= b.level, `${x.name} is too sharp for this rider`, 409); must(x.name === b.horse || !busy(x.name, r) && worked(x.name, r.date) < x.per_day, `${x.name} has done enough`, 409); run('UPDATE riders SET horse=? WHERE id=?', x.name, b.id) } else if (body.what === 'hat') { must(r.date <= today(), 'Check on the day', 409); run("UPDATE riders SET state='riding' WHERE id=?", b.id) } else { must(body.what === 'paid' && !b.paid, 'Nothing to do', 409); run('UPDATE riders SET paid=1 WHERE id=?', b.id) } audit(user.name, `${body.what} ${b.rider}`) }))
  route('POST', '/api/horses/:name/rest', 'staff', ({ params, body, user }) => tx(() => { const x = get('SELECT * FROM horses WHERE name=?', params.name); must(x, 'No such horse', 404); const rest = body.rest ? 1 : 0; run('UPDATE horses SET rest=?, note=? WHERE name=?', rest, rest ? str(body.note, 'Why', 200) : '', x.name); let moved = 0, stuck = 0; if (rest) for (const b of all("SELECT b.* FROM riders b JOIN rides r ON r.id=b.ride WHERE b.horse=? AND b.state='booked' AND r.date>=? AND r.off=0", x.name, today())) { const other = suited(ride(b.ride), b.level, b.kg); run('UPDATE riders SET horse=? WHERE id=?', other?.name ?? null, b.id); if (other) { moved++; notify(b.email, 'A change of horse', `You will ride ${other.name}.`) } else stuck++ } audit(user.name, `${rest ? 'rested' : 'returned'} ${x.name}`); return { moved, stuck } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'rides_with_places', description: 'Upcoming rides with places. No rider details.', inputSchema: object({ level: { type: 'integer' } }), run: (a) => open(a.level).filter((r) => r.places > 0).map(({ id: _, level, ...r }) => ({ ...r, level: LEVELS[level] })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Highfield Equestrian is running: http://localhost:${await build().listen()}`)
