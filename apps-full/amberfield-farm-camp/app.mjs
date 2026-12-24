// Amberfield Farm Camp: feed the lambs before breakfast. Places to sleep booked
// by the night, and a morning round with a limited number of places that guests
// claim for their own nights, with wellies by size.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stays_(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, units INTEGER NOT NULL, sleeps INTEGER NOT NULL, night INTEGER NOT NULL, lambing INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, kind TEXT NOT NULL REFERENCES stays_(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, adults INTEGER NOT NULL, children INTEGER NOT NULL, arrive TEXT NOT NULL, leave_ TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', arriving TEXT NOT NULL DEFAULT '', paid TEXT);
CREATE TABLE IF NOT EXISTS round_(booking TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, date TEXT NOT NULL, people INTEGER NOT NULL, wellies TEXT NOT NULL, PRIMARY KEY(booking, date));
CREATE TABLE IF NOT EXISTS notes(date TEXT PRIMARY KEY, note TEXT NOT NULL);
`
const STAYS = [['Bell tent', 3, 4, 7500], ['Shepherd wagon', 1, 2, 9500], ['Farmhouse room', 2, 2, 11000], ['Barn loft', 1, 6, 16500], ['Tent pitch', 6, 6, 5500]]
const ROUND = 8
export const nights = (a, b) => { const out = []; for (let d = a; d < b; d = addDays(d, 1)) out.push(d); return out }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'amberfield-farm-camp', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3352), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { farm: 'Amberfield Farm Camp', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM stays_ LIMIT 1')) for (const s of STAYS) run('INSERT INTO stays_(id,name,units,sleeps,night) VALUES(?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['farm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const kind = (kid) => { const k = get('SELECT * FROM stays_ WHERE id=?', String(kid)); must(k, 'Choose where to sleep', 404); return k }
  const used = (kid, date) => get("SELECT COUNT(*) n FROM bookings WHERE kind=? AND state IN ('booked','here') AND arrive<=? AND leave_>?", kid, date, date).n
  const free = (q) => { const arrive = day(q.arrive), leave = day(q.leave); must(arrive >= today(), 'Choose a future date'); const n = nights(arrive, leave); must(n.length >= 1 && n.length <= 21, 'One to twenty one nights'); const party = int(q.party || 2, 'People', 1, 6); return all('SELECT * FROM stays_ ORDER BY night').filter((k) => k.sleeps >= party && n.every((d) => used(k.id, d) < k.units)).map((k) => ({ id: k.id, name: k.name, sleeps: k.sleeps, nights: n.length, total: k.night * n.length })) }
  const book = (b) => tx(() => { const adults = int(b.adults, 'Adults', 1, 6), children = int(b.children || 0, 'Children', 0, 5); const found = free({ arrive: b.arrive, leave: b.leave, party: adults + children }).find((k) => k.id === b.kind); must(found, 'Not free for those nights', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO bookings(id,token,kind,name,email,phone,adults,children,arrive,leave_,total) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, found.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), adults, children, b.arrive, b.leave, found.total); notify(mail, `${found.name}, ${b.arrive}`, `Arrive after three. Claim the morning round on your page: /?stay=${token}`); emit('stay.booked', { arrive: b.arrive }); return { token } })
  const places = (date, except = '') => ROUND - get("SELECT COALESCE(SUM(people),0) n FROM round_ r JOIN bookings b ON b.id=r.booking WHERE r.date=? AND b.state IN ('booked','here') AND b.id<>?", date, except).n
  // The round is the morning after a night slept here.
  const mornings = (b) => nights(b.arrive, b.leave_).map((d) => addDays(d, 1))
  const own = (token) => { const b = get('SELECT * FROM bookings WHERE token=?', token); must(b, 'Not found', 404); return b }
  const theirs = (b) => ({ farm: setting('farm'), phone: setting('phone'), currency: setting('currency'), today: today(), name: b.name, kind: kind(b.kind).name, arrive: b.arrive, leave: b.leave_, people: b.adults + b.children, total: b.total, state: b.state, arriving: b.arriving, mornings: mornings(b).map((date) => { const mine = get('SELECT people, wellies FROM round_ WHERE booking=? AND date=?', b.id, date); return { date, left: places(date, b.id), people: mine?.people ?? 0, wellies: mine?.wellies ?? '', note: get('SELECT note FROM notes WHERE date=?', date)?.note ?? '' } }) })
  const change = (b, body) => tx(() => {
    must(['booked', 'here'].includes(b.state), 'This stay is over', 409)
    if (body.what === 'round') { const date = day(body.date); must(mornings(b).includes(date), 'Not one of your mornings', 409); must(date > today(), 'Ask at the farmhouse for today', 409); const people = int(body.people, 'People', 0, b.adults + b.children); must(people <= places(date, b.id), 'Not enough places that morning', 409); run('DELETE FROM round_ WHERE booking=? AND date=?', b.id, date); if (people) run('INSERT INTO round_ VALUES(?,?,?,?)', b.id, date, people, text(body.wellies, 200)) }
    else if (body.what === 'arriving') run('UPDATE bookings SET arriving=? WHERE id=?', str(body.arriving, 'Arrival time', 40), b.id)
    else { must(body.what === 'cancel' && b.state === 'booked', 'Unknown action'); must(b.arrive > addDays(today(), 7), 'Within a week of arrival, please ring us', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); run('DELETE FROM round_ WHERE booking=?', b.id) }
  })

  route('GET', '/api/public/farm', 'anyone', () => ({ farm: setting('farm'), phone: setting('phone'), currency: setting('currency'), today: today(), stays: all('SELECT name, sleeps, night FROM stays_ ORDER BY night') }))
  route('GET', '/api/public/free', 'anyone', ({ query, req }) => { limit('f:' + req.socket.remoteAddress, 60); return free(query) })
  route('POST', '/api/public/bookings', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/stay/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); change(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/farmhouse', 'staff', () => { const t = today(); return { today: t, currency: setting('currency'), bookings: all("SELECT b.*, s.name kind_name FROM bookings b JOIN stays_ s ON s.id=b.kind WHERE b.state IN ('booked','here') ORDER BY b.arrive").map(({ token, leave_, ...b }) => ({ ...b, leave: leave_ })), rounds: [t, addDays(t, 1), addDays(t, 2)].map((date) => ({ date, left: places(date), note: get('SELECT note FROM notes WHERE date=?', date)?.note ?? '', parties: all("SELECT b.name, r.people, r.wellies, s.name kind FROM round_ r JOIN bookings b ON b.id=r.booking JOIN stays_ s ON s.id=b.kind WHERE r.date=? AND b.state IN ('booked','here') ORDER BY b.name", date) })) } })
  route('POST', '/api/bookings/:id', 'staff', ({ params, body, user }) => tx(() => { const b = get('SELECT * FROM bookings WHERE id=?', params.id); must(b && ['booked', 'here'].includes(b.state), 'Not an open stay', 409); if (body.what === 'arrived') { must(b.state === 'booked' && b.arrive <= today(), 'Not due yet', 409); run("UPDATE bookings SET state='here' WHERE id=?", b.id) } else if (body.what === 'paid') { must(!b.paid, 'Already paid', 409); run('UPDATE bookings SET paid=? WHERE id=?', today(), b.id) } else { must(body.what === 'left', 'Unknown action'); must(b.state === 'here', 'Not here', 409); must(b.paid, 'Take payment first', 409); run("UPDATE bookings SET state='gone' WHERE id=?", b.id) } audit(user.name, `${body.what} ${b.name}`) }))
  route('POST', '/api/notes', 'staff', ({ body }) => { run('INSERT INTO notes VALUES(?,?) ON CONFLICT(date) DO UPDATE SET note=excluded.note', day(body.date), str(body.note, 'Note', 200)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_places', description: 'Places to sleep free for given dates', inputSchema: object({ arrive: { type: 'string' }, leave: { type: 'string' }, party: { type: 'integer' } }, ['arrive', 'leave']), run: (a) => free(a).map((k) => ({ stay: k.name, sleeps: k.sleeps, total_pence: k.total })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Amberfield Farm Camp is running: http://localhost:${await build().listen()}`)
