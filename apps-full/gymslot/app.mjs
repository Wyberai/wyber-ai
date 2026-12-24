// Gymslot: book the rack before you leave. Racks and benches, hourly slots,
// one booking per member per slot and a fair daily limit, check-in on arrival,
// and slots freed if nobody turns up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stations(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, closed TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, missed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, station TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, date TEXT NOT NULL, hour INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'held');
CREATE UNIQUE INDEX IF NOT EXISTS one_per_station ON slots(station, date, hour) WHERE state<>'released';
CREATE UNIQUE INDEX IF NOT EXISTS one_per_member ON slots(member, date, hour) WHERE state<>'released';
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gymslot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3271), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => { defaults(run, { gym: 'Gymslot', opens: '6', closes: '22', daily: '2' }); for (const n of ['Rack 1', 'Rack 2', 'Bench']) run('INSERT OR IGNORE INTO stations(id,name) VALUES(?,?)', id(), n) } })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['gym', 'opens', 'closes', 'daily'] })
  const today = () => isoDay(now())
  const startOf = (date, hour) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).getTime()
  // Fifteen minutes after the hour starts, an unclaimed slot goes back.
  const release = () => tx(() => { for (const s of all("SELECT * FROM slots WHERE state='held' AND date<=?", today())) if (now().getTime() > startOf(s.date, s.hour) + 15 * 60000) { run("UPDATE slots SET state='released' WHERE id=?", s.id); run('UPDATE members SET missed=missed+1 WHERE id=?', s.member) } })
  const hours = () => Array.from({ length: Math.max(0, Number(setting('closes')) - Number(setting('opens'))) }, (_, i) => Number(setting('opens')) + i)
  const dayView = (date, mine) => { release(); const taken = all("SELECT s.*, m.name FROM slots s JOIN members m ON m.id=s.member WHERE s.date=? AND s.state<>'released'", date); return { date, stations: all('SELECT * FROM stations ORDER BY name').map((st) => ({ id: st.id, name: st.name, closed: st.closed, slots: hours().map((hour) => { const s = taken.find((x) => x.station === st.id && x.hour === hour); const past = now().getTime() > startOf(date, hour) + 15 * 60000; return { hour, stage: s ? (s.state === 'in' ? 'checked in' : 'held') : 'free', past, mine: !!s && s.member === mine, id: s && (mine === null || s.member === mine) ? s.id : null, name: s && mine === null ? s.name : null } }) })) } }
  const validDate = (d) => { const date = d ? day(d) : today(); must(date >= today() && date <= addDays(today(), 7), 'Today up to a week ahead'); return date }
  const book = (m, b) => tx(() => { const st = get('SELECT * FROM stations WHERE id=?', String(b.station)); must(st, 'Not found', 404); must(!st.closed, `Out of use: ${st.closed}`, 409); const date = validDate(b.date); const hour = int(b.hour, 'Hour', 0, 23); must(hours().includes(hour), 'The gym is closed then'); must(now().getTime() <= startOf(date, hour) + 15 * 60000, 'That hour has gone', 409); must(get("SELECT COUNT(*) n FROM slots WHERE member=? AND date=? AND state<>'released'", m.id, date).n < Number(setting('daily')), `${setting('daily')} slots a day each`, 409); must(!get("SELECT 1 FROM slots WHERE station=? AND date=? AND hour=? AND state<>'released'", st.id, date, hour), 'Just taken', 409); must(!get("SELECT 1 FROM slots WHERE member=? AND date=? AND hour=? AND state<>'released'", m.id, date, hour), 'You have something then', 409); run('INSERT INTO slots(id,station,member,date,hour) VALUES(?,?,?,?,?)', id(), st.id, m.id, date, hour) })
  const member = (token) => { const m = get('SELECT * FROM members WHERE token=?', token); must(m, 'Not found', 404); return m }
  const own = (m, sid) => { const s = get("SELECT * FROM slots WHERE id=? AND member=? AND state<>'released'", String(sid), m.id); must(s, 'Booking not found', 404); return s }
  const checkIn = (s) => { const t = now().getTime(); must(s.state === 'held' && t >= startOf(s.date, s.hour) - 10 * 60000 && t <= startOf(s.date, s.hour) + 15 * 60000, 'Check in from 10 minutes before until 15 after', 409); run("UPDATE slots SET state='in' WHERE id=?", s.id) }

  const view = (m, date) => { const d = dayView(validDate(date), m.id); return { gym: setting('gym'), name: m.name, today: today(), ...d, mine: all("SELECT s.*, st.name station_name FROM slots s JOIN stations st ON st.id=s.station WHERE s.member=? AND s.date>=? AND s.state<>'released' ORDER BY s.date, s.hour", m.id, today()) } }
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 10); const token = id() + id(); run('INSERT INTO members(id,token,name) VALUES(?,?,?)', id(), token, str(body.name, 'Your name', 40)); return { token } })
  route('GET', '/api/public/member/:token', 'anyone', ({ params, query, req }) => { limit('m:' + req.socket.remoteAddress, 180); return view(member(params.token), query.date) })
  route('POST', '/api/public/member/:token', 'anyone', ({ params, body, req }) => { limit('mw:' + req.socket.remoteAddress, 60); const m = member(params.token); release(); if (body.what === 'book') book(m, body); else if (body.what === 'in') checkIn(own(m, body.slot)); else { must(body.what === 'cancel', 'Unknown action'); const s = own(m, body.slot); must(s.state === 'held', 'Already used', 409); run('DELETE FROM slots WHERE id=?', s.id) } return view(m, body.date) })
  route('GET', '/api/floor', 'staff', ({ query }) => ({ today: today(), ...dayView(validDate(query.date), null), members: all('SELECT id, name, missed FROM members ORDER BY missed DESC, name') }))
  route('POST', '/api/stations', 'staff', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM stations WHERE name=?', name), 'Already there', 409); run('INSERT INTO stations(id,name) VALUES(?,?)', id(), name) })
  route('POST', '/api/stations/:id/closed', 'staff', ({ params, body, user }) => tx(() => { const why = String(body.why ?? '').trim().slice(0, 80); must(run('UPDATE stations SET closed=? WHERE id=?', why, params.id).changes, 'Not found', 404); if (why) run("DELETE FROM slots WHERE station=? AND state='held' AND date>=?", params.id, today()); audit(user.name, why ? 'closed a station' : 'reopened a station') }))
  route('DELETE', '/api/slots/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM slots WHERE id=?', params.id).changes, 'Not found', 404); audit(user.name, 'freed a slot') })
  route('DELETE', '/api/members/:id', 'owner', ({ params, user }) => { run('DELETE FROM members WHERE id=?', params.id); audit(user.name, 'removed a member') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_racks', description: 'Free hours per station for a date (today if not given)', inputSchema: object({ date: { type: 'string' } }), run: (a) => dayView(validDate(a.date), null).stations.map((s) => ({ station: s.name, out_of_use: s.closed || null, free_hours: s.closed ? [] : s.slots.filter((x) => x.stage === 'free' && !x.past).map((x) => x.hour) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gymslot is running: http://localhost:${await build().listen()}`)
