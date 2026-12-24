// Stepcrew: team step challenge. Teams, a challenge with a start and an end,
// each walker logging daily steps from their own link, team averages so a small
// team can win, streaks, and a route the whole crew walks across.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS walkers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, team TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS steps(walker TEXT NOT NULL, date TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(walker, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stepcrew', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3255), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { challenge: 'Stepcrew', starts: isoDay(new Date()), ends: addDays(isoDay(new Date()), 27), route: 'Coast to coast', routeKm: '300' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['challenge', 'route', 'routeKm'] })
  const today = () => isoDay(now())
  const dates = () => ({ starts: setting('starts'), ends: setting('ends') })
  const inWindow = (w) => all('SELECT date, n FROM steps WHERE walker=? AND date BETWEEN ? AND ? ORDER BY date', w, dates().starts, dates().ends)
  const streak = (w) => { const days = new Set(all('SELECT date FROM steps WHERE walker=? AND n>0', w).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1); let n = 0; while (days.has(d)) { n++; d = addDays(d, -1) } return n }
  const walkers = () => all('SELECT * FROM walkers WHERE off=0 ORDER BY name').map((w) => { const list = inWindow(w.id); const total = list.reduce((s, r) => s + r.n, 0); return { ...w, total, days: list.length, today: list.find((r) => r.date === today())?.n ?? null, streak: streak(w.id), stage: list.some((r) => r.date === today()) ? 'synced' : list.length ? 'walking' : 'joined' } }).sort((a, b) => b.total - a.total)
  // Teams are ranked by steps per walker, so size does not decide it.
  const board = () => { const list = walkers(); const teams = new Map(); for (const w of list) { const t = teams.get(w.team) ?? { name: w.team, walkers: 0, total: 0 }; t.walkers++; t.total += w.total; teams.set(w.team, t) } const total = list.reduce((s, w) => s + w.total, 0); const km = Math.round(total * 0.00075 * 10) / 10; return { walkers: list, teams: [...teams.values()].map((t) => ({ ...t, average: Math.round(t.total / t.walkers) })).sort((a, b) => b.average - a.average), total, km, routeKm: Number(setting('routeKm')), route: setting('route') } }
  const log = (walkerId, b) => tx(() => { const w = get('SELECT * FROM walkers WHERE id=? AND off=0', String(walkerId)); must(w, 'Walker not found', 404); const date = b.date ? day(b.date) : today(); const { starts, ends } = dates(); must(date <= today(), 'That day has not happened'); must(date >= starts && date <= ends, `The challenge runs ${starts} to ${ends}`, 409); must(date >= addDays(today(), -3), 'You can fill in up to three days back'); run('INSERT INTO steps VALUES(?,?,?) ON CONFLICT(walker,date) DO UPDATE SET n=excluded.n', w.id, date, int(b.steps, 'Steps', 0, 100000)) })

  route('GET', '/api/crew', 'staff', () => ({ today: today(), challenge: setting('challenge'), ...dates(), ...board() }))
  route('POST', '/api/walkers', 'staff', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM walkers WHERE name=?', name), 'That name is taken', 409); run('INSERT INTO walkers(id,token,name,team) VALUES(?,?,?,?)', id(), id() + id(), name, str(body.team, 'Team', 40)) })
  route('POST', '/api/walkers/:id/steps', 'staff', ({ params, body }) => log(params.id, body))
  route('DELETE', '/api/walkers/:id', 'owner', ({ params, user }) => { run('UPDATE walkers SET off=1, name=name||? WHERE id=?', ' (left)', params.id); audit(user.name, 'removed a walker') })
  route('POST', '/api/dates', 'owner', ({ body, user }) => { const starts = day(body.starts), ends = day(body.ends); must(ends > starts, 'The end comes after the start'); must(ends <= addDays(starts, 120), 'Four months at most'); run("UPDATE settings SET value=? WHERE key='starts'", starts); run("UPDATE settings SET value=? WHERE key='ends'", ends); audit(user.name, `set the challenge ${starts} to ${ends}`) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['date', 'walker', 'team', 'steps'], ...all('SELECT s.date, w.name, w.team, s.n FROM steps s JOIN walkers w ON w.id=s.walker ORDER BY s.date, w.name').map((r) => [r.date, r.name, r.team, r.n])] }))

  const walker = (token) => { const w = get('SELECT * FROM walkers WHERE token=? AND off=0', token); must(w, 'Not found', 404); return w }
  const mine = (w) => { const b = board(); const me = b.walkers.find((x) => x.id === w.id); return { challenge: setting('challenge'), ...dates(), today: today(), name: w.name, team: w.team, total: me.total, streak: me.streak, todaySteps: me.today, week: Array.from({ length: 7 }, (_, i) => { const d = addDays(today(), i - 6); return { name: d.slice(5), value: get('SELECT n FROM steps WHERE walker=? AND date=?', w.id, d)?.n ?? 0 } }), teams: b.teams.map(({ name, average }) => ({ name, average })), km: b.km, routeKm: b.routeKm, route: b.route } }
  route('GET', '/api/public/walker/:token', 'anyone', ({ params, req }) => { limit('step:' + req.socket.remoteAddress, 120); return mine(walker(params.token)) })
  route('POST', '/api/public/walker/:token', 'anyone', ({ params, body, req }) => { limit('stepw:' + req.socket.remoteAddress, 30); const w = walker(params.token); log(w.id, body); return mine(w) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'standings', description: 'Team averages, top walkers and distance along the route', inputSchema: object({}), run: () => { const b = board(); return { teams: b.teams, top: b.walkers.slice(0, 5).map((w) => ({ name: w.name, team: w.team, steps: w.total })), km: b.km, of_km: b.routeKm } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stepcrew is running: http://localhost:${await build().listen()}`)
