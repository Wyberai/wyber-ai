// Chalkline: coach marks attendance courtside. Teams and players, a register
// per session with one tap per player, parents can say a child is away from
// their link, attendance over time and who has quietly stopped coming.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, team TEXT NOT NULL REFERENCES teams(id), name TEXT NOT NULL, contact TEXT NOT NULL, medical TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, team TEXT NOT NULL, date TEXT NOT NULL, what TEXT NOT NULL, UNIQUE(team, date, what));
CREATE TABLE IF NOT EXISTS marks(session TEXT NOT NULL, player TEXT NOT NULL, state TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', PRIMARY KEY(session, player));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'chalkline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3232), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Chalkline' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['club'] })
  const today = () => isoDay(now())
  const team = (tid) => { const t = get('SELECT * FROM teams WHERE id=?', String(tid)); must(t, 'Team not found', 404); return t }
  const session = (sid) => { const s = get('SELECT * FROM sessions_ WHERE id=?', String(sid)); must(s, 'Session not found', 404); return s }
  const register = (s) => ({ ...s, team_name: team(s.team).name, players: all('SELECT * FROM players WHERE team=? AND off=0 ORDER BY name', s.team).map((p) => { const m = get('SELECT * FROM marks WHERE session=? AND player=?', s.id, p.id); return { id: p.id, name: p.name, contact: p.contact, medical: p.medical, state: m?.state ?? 'expected', reason: m?.reason ?? '' } }) })
  // Attendance counts past sessions; three misses running is worth a call.
  const record = (p) => { const list = all('SELECT s.id, s.date FROM sessions_ s WHERE s.team=? AND s.date<=? ORDER BY s.date DESC LIMIT 20', p.team, today()).map((s) => get('SELECT state FROM marks WHERE session=? AND player=?', s.id, p.id)?.state).filter((x) => x === 'present' || x === 'absent'); let run_ = 0; for (const x of list) { if (x !== 'absent') break; run_++ } return { id: p.id, name: p.name, team: p.team, token: p.token, contact: p.contact, rate: list.length ? Math.round((list.filter((x) => x === 'present').length / list.length) * 100) : null, missedRunning: run_ } }
  const players = () => all('SELECT * FROM players WHERE off=0 ORDER BY name').map(record)
  const add = (b) => { const tid = id(), t = team(b.team); run('INSERT INTO players(id,token,team,name,contact,medical) VALUES(?,?,?,?,?,?)', tid, id() + id(), t.id, str(b.name, 'Name', 60), text(b.contact, 80), text(b.medical, 200)) }
  const plan = (b) => tx(() => { const t = team(b.team), date = day(b.date), what = str(b.what || 'Training', 'What', 40); must(date >= addDays(today(), -30) && date <= addDays(today(), 180), 'Check the date'); let s = get('SELECT * FROM sessions_ WHERE team=? AND date=? AND what=?', t.id, date, what); if (!s) { s = { id: id() }; run('INSERT INTO sessions_ VALUES(?,?,?,?)', s.id, t.id, date, what) } return { id: s.id } })
  const mark = (sid, b) => { const s = session(sid); must(get('SELECT 1 FROM players WHERE id=? AND team=? AND off=0', String(b.player), s.team), 'Not on this team', 404); must(['expected', 'present', 'absent'].includes(b.state), 'Present or absent'); must(b.state !== 'present' || s.date <= today(), 'That session has not happened', 409); if (b.state === 'expected') run('DELETE FROM marks WHERE session=? AND player=?', s.id, b.player); else run('INSERT INTO marks VALUES(?,?,?,?) ON CONFLICT(session,player) DO UPDATE SET state=excluded.state, reason=excluded.reason', s.id, b.player, b.state, text(b.reason, 100)) }

  route('GET', '/api/club', 'staff', () => ({ club: setting('club'), today: today(), teams: all('SELECT * FROM teams ORDER BY name'), players: players(), sessions: all('SELECT s.*, t.name team_name, (SELECT COUNT(*) FROM marks WHERE session=s.id AND state=\'present\') present FROM sessions_ s JOIN teams t ON t.id=s.team WHERE s.date>=? ORDER BY s.date LIMIT 30', addDays(today(), -14)) }))
  route('GET', '/api/register/:id', 'staff', ({ params }) => register(session(params.id)))
  route('POST', '/api/teams', 'staff', ({ body }) => { const name = str(body.name, 'Team', 40); must(!get('SELECT 1 FROM teams WHERE name=?', name), 'Already there', 409); run('INSERT INTO teams VALUES(?,?)', id(), name) })
  route('POST', '/api/players', 'staff', ({ body }) => add(body))
  route('DELETE', '/api/players/:id', 'staff', ({ params, user }) => { run('UPDATE players SET off=1 WHERE id=?', params.id); audit(user.name, 'removed a player') })
  route('POST', '/api/sessions_', 'staff', ({ body }) => plan(body))
  route('POST', '/api/register/:id', 'staff', ({ params, body }) => mark(params.id, body))

  // A family's link: the next sessions for their player, and a way to say away.
  const family = (token) => { const p = get('SELECT * FROM players WHERE token=? AND off=0', token); must(p, 'Not found', 404); return p }
  const familyView = (p) => ({ club: setting('club'), name: p.name, team: team(p.team).name, sessions: all('SELECT * FROM sessions_ WHERE team=? AND date>=? ORDER BY date LIMIT 8', p.team, today()).map((s) => { const m = get('SELECT * FROM marks WHERE session=? AND player=?', s.id, p.id); return { id: s.id, date: s.date, what: s.what, state: m?.state ?? 'expected', reason: m?.reason ?? '' } }) })
  route('GET', '/api/public/player/:token', 'anyone', ({ params, req }) => { limit('chalk:' + req.socket.remoteAddress, 60); return familyView(family(params.token)) })
  route('POST', '/api/public/player/:token', 'anyone', ({ params, body, req }) => { limit('chalkw:' + req.socket.remoteAddress, 30); const p = family(params.token), s = session(body.session); must(s.team === p.team && s.date >= today(), 'Not a coming session', 404); mark(s.id, { player: p.id, state: body.away ? 'absent' : 'expected', reason: body.away ? str(body.reason, 'Why', 100) : '' }); return familyView(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'attendance', description: 'Attendance rate for each player and who has missed sessions running', inputSchema: object({}), run: () => players().map((p) => ({ player: p.name, team: team(p.team).name, rate_percent: p.rate, missed_running: p.missedRunning })) },
    { name: 'next_session_absences', description: 'Who has said they will miss coming sessions', inputSchema: object({}), run: () => all("SELECT s.date, s.what, p.name, m.reason FROM marks m JOIN sessions_ s ON s.id=m.session JOIN players p ON p.id=m.player WHERE m.state='absent' AND s.date>=? ORDER BY s.date LIMIT 30", today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Chalkline is running: http://localhost:${await build().listen()}`)
