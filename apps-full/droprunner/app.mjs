// Droprunner: every parcel, stop by stop. The office adds stops and gives them
// to drivers, each driver sees their own round in order, records delivery or
// why not, and the person waiting can follow their parcel with a private link.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stops(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, date TEXT NOT NULL, driver TEXT, seq INTEGER NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', parcels INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'loaded', received_by TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', done_at INTEGER);
`
const REASONS = ['nobody in', 'wrong address', 'refused', 'no safe place']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'droprunner', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3201), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { firm: 'Droprunner' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM stops').length) for (const [i, [n, a, p]] of [['Corner Pharmacy', '12 High Street', 3], ['M. Adeyemi', '4 Orchard Rise', 1], ['Lakeside Studio', 'Unit 6, Quay Road', 2]].entries()) run('INSERT INTO stops(id,token,ref,date,seq,name,address,parcels) VALUES(?,?,?,?,?,?,?,?)', id(), id() + id(), 'DR' + (101 + i), isoDay(new Date()), i + 1, n, a, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm'], onRemove: (pid) => run("UPDATE stops SET driver=NULL WHERE driver=? AND state IN ('loaded','en route')", pid) })
  const today = () => isoDay(now())
  const stop = (sid) => { const s = get('SELECT * FROM stops WHERE id=?', String(sid)); must(s, 'Stop not found', 404); return s }
  const nameOf = (uid) => (uid ? get('SELECT name FROM users WHERE id=?', uid)?.name : null)
  const full = ({ token, ...s }) => ({ ...s, driver_name: nameOf(s.driver), track: `/?track=${token}` })
  const round = (date, driver) => all('SELECT * FROM stops WHERE date=?' + (driver ? ' AND driver=?' : '') + ' ORDER BY seq', ...(driver ? [date, driver] : [date])).map(full)
  const nextSeq = (date) => get('SELECT COALESCE(MAX(seq),0)+1 n FROM stops WHERE date=?', date).n

  const add = (b, user) => tx(() => { const date = b.date ? day(b.date) : today(); must(date >= today(), 'That day has passed'); const parcels = Number(b.parcels || 1); must(Number.isInteger(parcels) && parcels >= 1 && parcels <= 200, 'Parcels: 1 to 200'); if (b.driver) must(get('SELECT 1 FROM users WHERE id=? AND active=1', b.driver), 'Driver not found', 404); const ref = 'DR' + (101 + get('SELECT COUNT(*) n FROM stops').n), token = id() + id(), to = b.email ? email(b.email) : ''; run('INSERT INTO stops(id,token,ref,date,driver,seq,name,address,email,parcels,note) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, date, b.driver || null, nextSeq(date), str(b.name, 'Name', 80), str(b.address, 'Address', 200), to, parcels, text(b.note, 200)); if (to) notify(to, `${ref} is coming on ${date}`, `Follow it: /?track=${token}`); audit(user.name, `added ${ref}`); return { ref, token } })
  // Drivers act on their own stops; the owner can act on any.
  const own = (s, user) => must(user.role === 'owner' || s.driver === user.id, 'That stop is on another round', 403)
  const act = (sid, name, b, user) => tx(() => { const s = stop(sid); own(s, user); if (name === 'up' || name === 'down') { must(['loaded', 'en route'].includes(s.state), 'Already finished', 409); const other = get(`SELECT * FROM stops WHERE date=? AND driver IS ? AND seq${name === 'up' ? '<' : '>'}? ORDER BY seq ${name === 'up' ? 'DESC' : 'ASC'} LIMIT 1`, s.date, s.driver, s.seq); if (other) { run('UPDATE stops SET seq=? WHERE id=?', other.seq, s.id); run('UPDATE stops SET seq=? WHERE id=?', s.seq, other.id) } return full(stop(s.id)) }
    if (name === 'go') { must(s.state === 'loaded' && s.date === today(), 'Not ready to set off', 409); run("UPDATE stops SET state='loaded' WHERE driver IS ? AND state='en route'", s.driver); run("UPDATE stops SET state='en route' WHERE id=?", s.id); if (s.email) notify(s.email, `${s.ref}: you are next`, 'The driver is on the way.') }
    else { must(['loaded', 'en route'].includes(s.state) && s.date <= today(), 'Already finished', 409); if (name === 'delivered') { run("UPDATE stops SET state='delivered', received_by=?, done_at=? WHERE id=?", str(b.received_by, 'Who took it', 60), now().getTime(), s.id); if (s.email) notify(s.email, `${s.ref} delivered`, `Taken in by ${b.received_by}.`) } else { must(name === 'failed' && REASONS.includes(b.reason), 'Say why'); run("UPDATE stops SET state='failed', reason=?, done_at=? WHERE id=?", b.reason, now().getTime(), s.id); if (s.email) notify(s.email, `${s.ref}: we missed you`, `Reason: ${b.reason}.`) } emit('stop.closed', { ref: s.ref, outcome: name }) }
    audit(user.name, `${s.ref} ${name}`); return full(stop(s.id)) })
  const assign = (sid, driver) => { const s = stop(sid); must(['loaded', 'en route'].includes(s.state), 'Already finished', 409); if (driver) must(get('SELECT 1 FROM users WHERE id=? AND active=1', driver), 'Driver not found', 404); run("UPDATE stops SET driver=?, state='loaded' WHERE id=?", driver || null, s.id) }
  // A missed parcel goes back on a later day as a new attempt on the same reference.
  const retry = (sid) => { const s = stop(sid); must(s.state === 'failed', 'Only missed stops can be retried', 409); const date = addDays(today(), 1); run("UPDATE stops SET state='loaded', date=?, seq=?, done_at=NULL WHERE id=?", date, nextSeq(date), s.id); return { date } }

  route('GET', '/api/round', 'staff', ({ user, query }) => { const date = query.date ? day(query.date) : today(); const stops = round(date, user.role === 'owner' ? null : user.id); return { date, today: today(), stops, reasons: REASONS, drivers: all('SELECT id, name FROM users WHERE active=1 ORDER BY name'), done: stops.filter((s) => s.state === 'delivered').length, missed: all("SELECT * FROM stops WHERE state='failed' ORDER BY date DESC LIMIT 50").map(full).filter((s) => user.role === 'owner' || s.driver === user.id) } })
  route('POST', '/api/stops', 'owner', ({ body, user }) => add(body, user))
  route('POST', '/api/stops/:id/assign', 'owner', ({ params, body }) => assign(params.id, body.driver))
  route('POST', '/api/stops/:id/retry', 'owner', ({ params }) => retry(params.id))
  route('POST', '/api/stops/:id/:action', 'staff', ({ params, body, user }) => act(params.id, params.action, body, user))

  route('GET', '/api/public/track/:token', 'anyone', ({ params, req }) => { limit('track:' + req.socket.remoteAddress, 60); const s = get('SELECT * FROM stops WHERE token=?', params.token); must(s, 'Not found', 404); const before = s.state === 'loaded' || s.state === 'en route' ? get("SELECT COUNT(*) n FROM stops WHERE date=? AND driver IS ? AND seq<? AND state IN ('loaded','en route')", s.date, s.driver, s.seq).n : 0; return { firm: setting('firm'), ref: s.ref, date: s.date, state: s.state, parcels: s.parcels, stopsBefore: before, received_by: s.received_by, reason: s.reason } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'todays_round', description: 'Today’s delivery stops with state and driver', inputSchema: object({}), run: () => round(today()).map(({ ref, name, address, state, driver_name, parcels }) => ({ ref, name, address, state, driver_name, parcels })) },
    { name: 'missed_deliveries', description: 'Stops that could not be delivered and why', inputSchema: object({}), run: () => all("SELECT ref, date, name, reason FROM stops WHERE state='failed' ORDER BY date DESC LIMIT 50") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Droprunner is running: http://localhost:${await build().listen()}`)
