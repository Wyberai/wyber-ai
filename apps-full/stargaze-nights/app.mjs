// Stargaze Nights: telescopes and a dark field. Nights have places and a few
// telescopes to borrow, a go or no-go call for cloud with automatic moves to
// the rain date, moon phase for each night, and a sighting log.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS nights(id TEXT PRIMARY KEY, date TEXT UNIQUE NOT NULL, backup TEXT NOT NULL, time TEXT NOT NULL, target TEXT NOT NULL, places INTEGER NOT NULL, scopes INTEGER NOT NULL, price INTEGER NOT NULL, scope_fee INTEGER NOT NULL, call TEXT NOT NULL DEFAULT 'waiting', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, night TEXT NOT NULL REFERENCES nights(id), name TEXT NOT NULL, email TEXT NOT NULL, people INTEGER NOT NULL, scopes INTEGER NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', arrived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sightings(id TEXT PRIMARY KEY, night TEXT NOT NULL, object TEXT NOT NULL, who TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
`
// Days since a known new moon, over the mean lunar month.
export const moon = (date) => { const age = ((((Date.parse(date + 'T12:00:00Z') - Date.parse('2000-01-06T18:14:00Z')) / 864e5) % 29.530588) + 29.530588) % 29.530588; const lit = Math.round(((1 - Math.cos((2 * Math.PI * age) / 29.530588)) / 2) * 100); const name = age < 1.85 || age > 27.68 ? 'New moon' : age < 5.5 ? 'Waxing crescent' : age < 9.2 ? 'First quarter' : age < 12.9 ? 'Waxing gibbous' : age < 16.6 ? 'Full moon' : age < 20.3 ? 'Waning gibbous' : age < 24 ? 'Last quarter' : 'Waning crescent'; return { name, lit } }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stargaze-nights', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3193), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { club: 'Stargaze Nights', currency: 'USD', field: 'Upper meadow, park by the gate' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM nights').length) { const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); for (const [n, b, t, target] of [[6, 7, '20:30', 'Saturn and its rings'], [20, 21, '20:00', 'Andromeda galaxy'], [34, 36, '19:30', 'Meteor shower']]) run('INSERT INTO nights(id,date,backup,time,target,places,scopes,price,scope_fee) VALUES(?,?,?,?,?,?,?,?,?)', id(), d(n), d(b), t, target, 30, 6, 800, 500) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'field'] })
  const today = () => isoDay(now())
  const night = (nid) => { const n = get('SELECT * FROM nights WHERE id=?', String(nid)); must(n, 'Night not found', 404); return n }
  const taken = (nid) => get("SELECT COALESCE(SUM(people),0) people, COALESCE(SUM(scopes),0) scopes FROM bookings WHERE night=? AND state='booked'", nid)
  const stage = (n) => { const left = n.places - taken(n.id).people; return left <= 0 ? 'full' : left <= Math.ceil(n.places * 0.2) ? 'few' : 'open' }
  const card = (n) => { const t = taken(n.id); return { id: n.id, date: n.date, backup: n.backup, time: n.time, target: n.target, price: n.price, scope_fee: n.scope_fee, left: Math.max(0, n.places - t.people), scopes_left: Math.max(0, n.scopes - t.scopes), call: n.call, note: n.note, stage: stage(n), moon: moon(n.date) } }
  const upcoming = () => all("SELECT * FROM nights WHERE date>=? AND call<>'off' ORDER BY date", today()).map(card)

  const book = (b) => tx(() => { const n = night(b.night); must(n.date >= today() && n.call !== 'off', 'That night is closed', 409); const people = int(b.people, 'People', 1, 8), scopes = int(b.scopes || 0, 'Telescopes', 0, people), to = email(b.email), t = taken(n.id); must(!get("SELECT 1 FROM bookings WHERE night=? AND email=? AND state='booked'", n.id, to), 'You are already booked for that night', 409); must(t.people + people <= n.places, 'Not enough places left', 409); must(t.scopes + scopes <= n.scopes, 'Not enough telescopes left', 409); const count = get('SELECT COUNT(*) n FROM bookings').n, ref = 'SG' + (101 + count), token = id() + id(), total = n.price * people + n.scope_fee * scopes; run('INSERT INTO bookings(id,token,ref,night,name,email,people,scopes,total) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, ref, n.id, str(b.name, 'Name', 60), to, people, scopes, total); notify(to, `${ref}: see you on ${n.date}`, `We decide on the day whether the sky is clear. /?booking=${token}`); emit('night.booked', { ref, date: n.date }); return { token, ref, total } })
  const call = (nid, b, user) => tx(() => { const n = night(nid); must(['waiting', 'go'].includes(n.call) && n.date >= today(), 'Too late to call that night', 409); const note = text(b.note, 200), going = all("SELECT * FROM bookings WHERE night=? AND state='booked'", n.id)
    if (b.call === 'go') { run("UPDATE nights SET call='go', note=? WHERE id=?", note, n.id); for (const x of going) notify(x.email, `${x.ref}: the sky is clear, we are on`, `${n.time}, ${setting('field')}. ${note}`) }
    else if (b.call === 'move') { must(n.backup > today() && n.date !== n.backup, 'There is no backup date left', 409); must(!get('SELECT 1 FROM nights WHERE date=? AND id<>?', n.backup, n.id), 'The backup date is already a night', 409); run("UPDATE nights SET date=?, call='waiting', note=? WHERE id=?", n.backup, `Moved from ${n.date}. ${note}`, n.id); for (const x of going) notify(x.email, `${x.ref}: cloud, moved to ${n.backup}`, `Your place moves with it. Cancel here if you cannot: /?booking=${x.token}`) }
    else { must(b.call === 'off', 'Unknown call'); run("UPDATE nights SET call='off', note=? WHERE id=?", note, n.id); run("UPDATE bookings SET state='refund due' WHERE night=? AND state='booked'", n.id); for (const x of going) notify(x.email, `${x.ref}: called off`, `Anything paid comes back. ${note}`) }
    audit(user.name, `${n.date} ${b.call}`); emit('night.called', { date: n.date, call: b.call }) })
  const booking = (bid) => { const x = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(x, 'Booking not found', 404); return x }

  route('GET', '/api/field', 'staff', () => ({ today: today(), currency: setting('currency'), nights: all('SELECT * FROM nights ORDER BY date DESC LIMIT 40').map((n) => ({ ...card(n), places: n.places, scopes: n.scopes, bookings: all("SELECT id, ref, name, email, people, scopes, total, state, arrived FROM bookings WHERE night=? AND state<>'cancelled' ORDER BY rowid", n.id), sightings: all('SELECT object, who, note FROM sightings WHERE night=?', n.id) })) }))
  route('POST', '/api/nights/:id/call', 'staff', ({ params, body, user }) => call(params.id, body, user))
  route('POST', '/api/bookings/:id/arrived', 'staff', ({ params }) => { const x = booking(params.id); must(x.state === 'booked' && night(x.night).date === today(), 'Not tonight', 409); run('UPDATE bookings SET arrived=1 WHERE id=?', x.id) })
  route('POST', '/api/bookings/:id/refunded', 'staff', ({ params, user }) => { must(run("UPDATE bookings SET state='refunded' WHERE id=? AND state='refund due'", params.id).changes, 'Nothing to refund', 409); audit(user.name, 'refunded') })
  route('POST', '/api/nights/:id/sighting', 'staff', ({ params, body, user }) => { const n = night(params.id); must(n.date <= today(), 'That night has not happened', 409); run('INSERT INTO sightings VALUES(?,?,?,?,?)', id(), n.id, str(body.object, 'What was seen', 80), str(body.who || user.name, 'Who', 60), text(body.note, 200)) })
  route('POST', '/api/nights', 'owner', ({ body }) => { const date = day(body.date), backup = day(body.backup, 'Backup date'), time = str(body.time, 'Time', 5); must(date >= today() && backup >= date && /^\d\d:\d\d$/.test(time), 'Check the dates and time'); must(!get('SELECT 1 FROM nights WHERE date=?', date), 'There is a night then', 409); const places = int(body.places, 'Places', 1, 500); run('INSERT INTO nights(id,date,backup,time,target,places,scopes,price,scope_fee) VALUES(?,?,?,?,?,?,?,?,?)', id(), date, backup, time, str(body.target, 'What we look for', 100), places, int(body.scopes, 'Telescopes', 0, 100), int(body.price, 'Price', 0, 1e6), int(body.scope_fee, 'Telescope fee', 0, 1e6)) })

  route('GET', '/api/public/nights', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), field: setting('field'), nights: upcoming(), seen: all('SELECT s.object, n.date FROM sightings s JOIN nights n ON n.id=s.night ORDER BY n.date DESC LIMIT 8') }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('star:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const x = get('SELECT * FROM bookings WHERE token=?', t); must(x, 'Booking not found', 404); return x }
  const view = (x) => { const n = night(x.night); return { club: setting('club'), currency: setting('currency'), field: setting('field'), ref: x.ref, state: x.state, people: x.people, scopes: x.scopes, total: x.total, ...(({ date, time, target, call: c, note, moon: m }) => ({ date, time, target, call: c, note, moon: m }))(card(n)) } }
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params }) => { const x = byToken(params.token); must(x.state === 'booked' && night(x.night).date >= today(), 'Nothing to cancel', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", x.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'nights', description: 'Upcoming stargazing nights with moon phase, places and whether they are on', inputSchema: object({}), run: () => upcoming().map(({ id: _, ...n }) => n) },
    { name: 'moon_phase', description: 'Moon phase and percent lit on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: ({ date }) => moon(day(date)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stargaze Nights is running: http://localhost:${await build().listen()}`)
