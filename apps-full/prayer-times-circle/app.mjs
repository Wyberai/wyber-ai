// Prayer Times Circle: gather when it is time. A group sets its own gathering
// times each week, members see what is next and say they are coming, hosts see
// numbers, and notices reach everyone. Times are entered by the group.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS gatherings(id TEXT PRIMARY KEY, name TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, place TEXT NOT NULL, note TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS changes(gathering TEXT NOT NULL REFERENCES gatherings(id) ON DELETE CASCADE, date TEXT NOT NULL, time TEXT, why TEXT NOT NULL, PRIMARY KEY(gathering, date));
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS coming(gathering TEXT NOT NULL REFERENCES gatherings(id) ON DELETE CASCADE, date TEXT NOT NULL, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, guests INTEGER NOT NULL, PRIMARY KEY(gathering, date, member));
CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY, date TEXT NOT NULL, body TEXT NOT NULL, who TEXT NOT NULL);
`
const clock = (v) => { const s = String(v ?? ''); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(s), 'Time as HH:MM'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'prayer-times-circle', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3277), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { circle: 'Prayer Times Circle' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['circle'] })
  const today = () => isoDay(now())
  const hhmm = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const weekday = (d) => new Date(d + 'T12:00:00').getDay()
  // The next seven days, with one-off changes and cancellations applied.
  const upcoming = (member, withNames) => Array.from({ length: 7 }, (_, i) => addDays(today(), i)).flatMap((date) => all('SELECT * FROM gatherings WHERE weekday=?', weekday(date)).map((g) => { const c = get('SELECT * FROM changes WHERE gathering=? AND date=?', g.id, date); const time = c ? c.time : g.time; const who = all('SELECT m.name, x.guests, x.member FROM coming x JOIN members m ON m.id=x.member WHERE x.gathering=? AND x.date=? ORDER BY m.name', g.id, date); const mine = who.find((w) => w.member === member); return { id: g.id, date, name: g.name, place: g.place, note: g.note, time: time ?? g.time, cancelled: !!c && !c.time, why: c?.why ?? '', stage: date === today() ? ((time ?? g.time) < hhmm() ? 'attended' : 'today') : 'announced', count: who.reduce((t, w) => t + 1 + w.guests, 0), mine: mine ? mine.guests : null, names: withNames ? who.map((w) => (w.guests ? `${w.name} +${w.guests}` : w.name)) : undefined } })).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
  const notices = () => all('SELECT * FROM notices WHERE date>=? ORDER BY rowid DESC LIMIT 10', addDays(today(), -30))
  const gathering = (gid) => { const g = get('SELECT * FROM gatherings WHERE id=?', String(gid)); must(g, 'Gathering not found', 404); return g }
  const on = (g, v) => { const d = day(v); must(d >= today() && d <= addDays(today(), 60) && weekday(d) === g.weekday, 'Pick a coming date on its weekday'); return d }
  const member = (token) => { const m = get('SELECT * FROM members WHERE token=?', token); must(m, 'Not found', 404); return m }
  const rsvp = (m, b) => tx(() => { const g = gathering(b.gathering); const d = on(g, b.date); must(!get('SELECT 1 FROM changes WHERE gathering=? AND date=? AND time IS NULL', g.id, d), 'That one is cancelled', 409); if (b.coming === false) return run('DELETE FROM coming WHERE gathering=? AND date=? AND member=?', g.id, d, m.id) && undefined; run('INSERT INTO coming VALUES(?,?,?,?) ON CONFLICT(gathering,date,member) DO UPDATE SET guests=excluded.guests', g.id, d, m.id, int(b.guests || 0, 'Guests', 0, 10)) })
  const view = (m) => ({ circle: setting('circle'), name: m.name, today: today(), upcoming: upcoming(m.id, false), notices: notices() })

  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 10); const token = id() + id(); run('INSERT INTO members VALUES(?,?,?)', id(), token, str(body.name, 'Your name', 40)); return { token } })
  route('GET', '/api/public/member/:token', 'anyone', ({ params, req }) => { limit('m:' + req.socket.remoteAddress, 180); return view(member(params.token)) })
  route('POST', '/api/public/member/:token', 'anyone', ({ params, body, req }) => { limit('mw:' + req.socket.remoteAddress, 60); const m = member(params.token); rsvp(m, body); return view(m) })
  route('GET', '/api/circle', 'staff', () => ({ today: today(), upcoming: upcoming('', true), gatherings: all('SELECT * FROM gatherings ORDER BY weekday, time'), notices: notices(), members: all('SELECT id, name FROM members ORDER BY name') }))
  route('POST', '/api/gatherings', 'staff', ({ body }) => { run('INSERT INTO gatherings VALUES(?,?,?,?,?,?)', id(), str(body.name, 'Name', 50), int(body.weekday, 'Day', 0, 6), clock(body.time), str(body.place, 'Place', 60), text(body.note, 150)) })
  route('POST', '/api/gatherings/:id/change', 'staff', ({ params, body, user }) => tx(() => { const g = gathering(params.id); const d = on(g, body.date); if (body.clear) return run('DELETE FROM changes WHERE gathering=? AND date=?', g.id, d) && undefined; const time = body.cancel ? null : clock(body.time); run('INSERT INTO changes VALUES(?,?,?,?) ON CONFLICT(gathering,date) DO UPDATE SET time=excluded.time, why=excluded.why', g.id, d, time, text(body.why, 100)); run('INSERT INTO notices VALUES(?,?,?,?)', id(), today(), `${g.name} on ${d} ${time ? `is now at ${time}` : 'is cancelled'}${body.why ? `: ${text(body.why, 100)}` : ''}`, user.name); audit(user.name, 'changed a gathering') }))
  route('DELETE', '/api/gatherings/:id', 'staff', ({ params }) => { run('DELETE FROM gatherings WHERE id=?', gathering(params.id).id) })
  route('POST', '/api/notices', 'staff', ({ body, user }) => { run('INSERT INTO notices VALUES(?,?,?,?)', id(), today(), str(body.body, 'Notice', 300), user.name) })
  route('DELETE', '/api/members/:id', 'owner', ({ params, user }) => { run('DELETE FROM members WHERE id=?', params.id); audit(user.name, 'removed a member') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'this_weeks_gatherings', description: 'Gatherings in the next seven days with expected numbers', inputSchema: object({}), run: () => upcoming('', false).map(({ name, date, time, place, count, cancelled }) => ({ name, date, time, place, expected: count, cancelled })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Prayer Times Circle is running: http://localhost:${await build().listen()}`)
