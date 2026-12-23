// Quizcircuit: find tonight's quiz table. Pubs run weekly quizzes with a set
// number of tables, teams book a seat, a waiting list moves up, and the host
// enters scores that feed a season league.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS venues(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, area TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, tables INTEGER NOT NULL, fee INTEGER NOT NULL, theme TEXT NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL COLLATE NOCASE, email TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, venue TEXT NOT NULL REFERENCES venues(id), date TEXT NOT NULL, team TEXT NOT NULL REFERENCES teams(id), people INTEGER NOT NULL, state TEXT NOT NULL, score INTEGER, UNIQUE(venue, date, team));
CREATE TABLE IF NOT EXISTS nights(venue TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(venue, date));
`
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const weekdayOf = (d) => new Date(d + 'T12:00:00Z').getUTCDay()
// League points for placing: 10, 8, 6, then 1 for turning up.
export const POINTS = [10, 8, 6]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'quizcircuit', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3122), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { circuit: 'Quizcircuit', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['circuit', 'currency'] })
  const today = () => isoDay(now())

  const venue = (v) => { const x = get('SELECT * FROM venues WHERE id=?', String(v)); must(x, 'Venue not found', 404); return x }
  const nextDate = (v, from = today()) => addDays(from, (v.weekday - weekdayOf(from) + 7) % 7)
  const closed = (vid, date) => get('SELECT state FROM nights WHERE venue=? AND date=?', vid, date)?.state ?? null
  const seated = (vid, date) => get("SELECT COUNT(*) n FROM bookings WHERE venue=? AND date=? AND state='in'", vid, date).n
  const night = (v, date) => { const taken = seated(v.id, date); const off = closed(v.id, date); return { venue: v.id, name: v.name, area: v.area, date, time: v.time, theme: v.theme, fee: v.fee, tables: v.tables, taken, stage: off ?? (taken >= v.tables ? 'full' : taken >= v.tables - 2 ? 'nearly full' : 'booking'), waiting: get("SELECT COUNT(*) n FROM bookings WHERE venue=? AND date=? AND state='waiting'", v.id, date).n } }
  const listings = () => all('SELECT * FROM venues WHERE live=1').map((v) => night(v, nextDate(v))).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))

  const team = (t) => { const x = get('SELECT * FROM teams WHERE token=?', t); must(x, 'That link does not work', 404); return x }
  const register = (b) => { const name = str(b.team, 'Team name', 40); must(!get('SELECT 1 FROM teams WHERE name=?', name), 'That team name is taken: use your team link', 409); const token = id() + id(), to = email(b.email); run('INSERT INTO teams VALUES(?,?,?,?)', id(), token, name, to); notify(to, `Your team link for ${setting('circuit')}`, `/?team=${token}`); return { token } }
  const book = (t, b) => tx(() => { const v = venue(b.venue), date = day(b.date); must(v.live && weekdayOf(date) === v.weekday, 'No quiz that day'); must(date >= today() && date <= addDays(today(), 28), 'Bookings open four weeks ahead', 409); must(!closed(v.id, date), 'That night is closed', 409); must(!get('SELECT 1 FROM bookings WHERE venue=? AND date=? AND team=?', v.id, date, t.id), 'You are already on the list', 409); must(!get('SELECT 1 FROM bookings WHERE date=? AND team=?', date, t.id), 'Your team is at another quiz that night', 409); const people = int(b.people, 'People', 1, 8); const state = seated(v.id, date) < v.tables ? 'in' : 'waiting'; run('INSERT INTO bookings(id,venue,date,team,people,state) VALUES(?,?,?,?,?,?)', id(), v.id, date, t.id, people, state); notify(t.email, state === 'in' ? `Table at ${v.name}, ${date} ${v.time}` : `Waiting list at ${v.name}, ${date}`, ''); emit('quiz.booked', { venue: v.name, date, team: t.name, state }) })
  // When a table frees up, the longest waiting team takes it and is told.
  const moveUp = (vid, date) => { const v = venue(vid); while (seated(vid, date) < v.tables) { const w = get("SELECT b.id, t.email, t.name FROM bookings b JOIN teams t ON t.id=b.team WHERE venue=? AND date=? AND state='waiting' ORDER BY b.rowid", vid, date); if (!w) return; run("UPDATE bookings SET state='in' WHERE id=?", w.id); notify(w.email, `You have a table at ${v.name}, ${date}`, '') } }
  const cancel = (t, bid) => tx(() => { const b = get('SELECT * FROM bookings WHERE id=? AND team=?', String(bid), t.id); must(b, 'Booking not found', 404); must(b.date >= today() && b.score === null, 'That night is over', 409); run('DELETE FROM bookings WHERE id=?', b.id); moveUp(b.venue, b.date) })
  const sheet = (vid, date) => all('SELECT b.id, t.name, b.people, b.state, b.score FROM bookings b JOIN teams t ON t.id=b.team WHERE b.venue=? AND b.date=? ORDER BY b.state, b.score DESC, b.rowid', vid, date)
  const score = (vid, b, user) => tx(() => { const v = venue(vid), date = day(b.date); must(date <= today(), 'It has not happened yet', 409); const scores = b.scores ?? {}; let n = 0; for (const [bid, s] of Object.entries(scores)) { if (s === '' || s === null) continue; const r = run("UPDATE bookings SET score=? WHERE id=? AND venue=? AND date=? AND state='in'", int(s, 'Score', 0, 500), bid, v.id, date); n += Number(r.changes) } must(n, 'No scores entered'); run("INSERT INTO nights VALUES(?,?,'played') ON CONFLICT(venue,date) DO UPDATE SET state='played'", v.id, date); audit(user.name, `scored ${v.name} ${date}`) })
  const league = (since = addDays(today(), -84)) => { const table = new Map(); for (const n of all("SELECT venue, date FROM nights WHERE state='played' AND date>=?", since)) { const rows = all('SELECT t.name, b.score FROM bookings b JOIN teams t ON t.id=b.team WHERE b.venue=? AND b.date=? AND b.score IS NOT NULL ORDER BY b.score DESC', n.venue, n.date); rows.forEach((r) => { const place = rows.findIndex((x) => x.score === r.score); const e = table.get(r.name) ?? { team: r.name, points: 0, nights: 0, wins: 0 }; e.points += POINTS[place] ?? 1; e.nights++; if (place === 0) e.wins++; table.set(r.name, e) }) } return [...table.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.team.localeCompare(b.team)) }

  route('GET', '/api/circuit', 'staff', () => ({ today: today(), currency: setting('currency'), venues: all('SELECT * FROM venues ORDER BY weekday, time'), nights: listings().map((n) => ({ ...n, sheet: sheet(n.venue, n.date) })), unscored: all("SELECT DISTINCT b.venue, b.date, v.name FROM bookings b JOIN venues v ON v.id=b.venue WHERE b.date<=? AND b.date>=? AND b.state='in' AND NOT EXISTS (SELECT 1 FROM nights n WHERE n.venue=b.venue AND n.date=b.date) ORDER BY b.date DESC", today(), addDays(today(), -14)).map((n) => ({ ...n, sheet: sheet(n.venue, n.date) })), league: league().slice(0, 20) }))
  route('POST', '/api/venues', 'owner', ({ body }) => { const time = str(body.time, 'Time', 5); must(/^\d\d:\d\d$/.test(time), 'Time like 20:00'); run('INSERT INTO venues(id,name,area,weekday,time,tables,fee,theme) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET area=excluded.area, weekday=excluded.weekday, time=excluded.time, tables=excluded.tables, fee=excluded.fee, theme=excluded.theme, live=1', id(), str(body.name, 'Venue', 60), str(body.area, 'Area', 60), int(body.weekday, 'Day', 0, 6), time, int(body.tables, 'Tables', 1, 200), int(body.fee, 'Fee per person', 0, 1e6), str(body.theme, 'Theme', 80)) })
  route('POST', '/api/venues/:id/cancel', 'staff', ({ params, body, user }) => tx(() => { const v = venue(params.id), date = day(body.date); must(date >= today(), 'That night is over', 409); run("INSERT INTO nights VALUES(?,?,'cancelled') ON CONFLICT(venue,date) DO UPDATE SET state='cancelled'", v.id, date); for (const t of all('SELECT t.email FROM bookings b JOIN teams t ON t.id=b.team WHERE b.venue=? AND b.date=?', v.id, date)) notify(t.email, `No quiz at ${v.name} on ${date}`, 'The host has cancelled it.'); run('DELETE FROM bookings WHERE venue=? AND date=?', v.id, date); audit(user.name, `cancelled ${v.name} ${date}`) }))
  route('POST', '/api/venues/:id/scores', 'staff', ({ params, body, user }) => score(params.id, body, user))

  route('GET', '/api/public/nights', 'anyone', () => ({ circuit: setting('circuit'), currency: setting('currency'), today: today(), nights: listings(), league: league().slice(0, 10) }))
  route('POST', '/api/public/register', 'anyone', ({ body, req }) => { limit('team:' + req.socket.remoteAddress, 8); return tx(() => register(body)) })
  const view = (t) => ({ circuit: setting('circuit'), currency: setting('currency'), team: t.name, today: today(), nights: listings(), mine: all('SELECT b.id, b.date, b.people, b.state, b.score, v.name, v.time FROM bookings b JOIN venues v ON v.id=b.venue WHERE b.team=? ORDER BY b.date DESC LIMIT 20', t.id), standing: league().findIndex((l) => l.team === t.name) + 1 })
  route('GET', '/api/public/team/:token', 'anyone', ({ params }) => view(team(params.token)))
  route('POST', '/api/public/team/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 30); const t = team(params.token); if (body.action === 'book') book(t, body); else { must(body.action === 'cancel', 'Unknown action'); cancel(t, body.booking) } return view(t) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'next_quizzes', description: 'Upcoming quiz nights with places', inputSchema: object({}), run: () => listings().map(({ venue: _, ...n }) => n) },
    { name: 'league_table', description: 'Season league over 12 weeks', inputSchema: object({}), run: () => league() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Quizcircuit is running: http://localhost:${await build().listen()}`)
