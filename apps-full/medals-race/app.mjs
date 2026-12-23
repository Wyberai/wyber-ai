// Medals Race: training toward the start line. A race and its date, a plan of
// weeks that builds distance with easier weeks and a taper, runs logged against
// it, and a finish time estimate from recent efforts.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS races(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, metres INTEGER NOT NULL, finish INTEGER);
CREATE TABLE IF NOT EXISTS weeks(race TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE, monday TEXT NOT NULL, target INTEGER NOT NULL, long INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(race, monday));
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, metres INTEGER NOT NULL, seconds INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
`
const monday = (d) => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7))
// Weekly distance climbs about a tenth at a time, every fourth week eases off,
// and the last two weeks taper into the race.
export function plan(from, raceDate, metres, base) {
  const weeks = []
  for (let m = monday(from); m <= raceDate; m = addDays(m, 7)) weeks.push(m)
  const peak = Math.max(base, Math.round(metres * 1.6))
  let load = base
  return weeks.map((m, i) => {
    const toGo = weeks.length - 1 - i
    let target, kind
    if (toGo === 0) { target = Math.round(load * 0.3); kind = 'race' }
    else if (toGo === 1) { target = Math.round(load * 0.6); kind = 'taper' }
    else if (i % 4 === 3) { target = Math.round(load * 0.75); kind = 'easy' }
    else { if (i) load = Math.min(peak, Math.round(load * 1.1)); target = load; kind = 'build' }
    return { monday: m, target, long: Math.round(Math.min(target * 0.45, metres * 1.1)), kind }
  })
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'medals-race', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3268), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Medals Race' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => { run('DELETE FROM races WHERE person=?', pid); run('DELETE FROM runs WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const done = (pid, m) => get('SELECT COALESCE(SUM(metres),0) n FROM runs WHERE person=? AND date BETWEEN ? AND ?', pid, m, addDays(m, 6)).n
  // Riegel: time scales a little faster than distance. From the best effort of
  // at least 3 km in the last six weeks.
  const estimate = (pid, metres) => { const efforts = all('SELECT metres, seconds FROM runs WHERE person=? AND date>? AND metres>=3000', pid, addDays(today(), -42)).map((r) => r.seconds * Math.pow(metres / r.metres, 1.06)); return efforts.length ? Math.round(Math.min(...efforts)) : null }
  const race = (pid) => { const r = get('SELECT * FROM races WHERE person=? AND finish IS NULL ORDER BY date LIMIT 1', pid); if (!r) return null; const weeks = all('SELECT monday, target, long, kind FROM weeks WHERE race=? ORDER BY monday', r.id).map((w) => { const metres = done(pid, w.monday); const stage = w.monday > today() ? 'ahead' : addDays(w.monday, 6) < today() ? 'completed' : 'underway'; return { ...w, done: metres, stage, hit: stage === 'completed' && metres >= w.target * 0.9 } }); return { ...r, days: Math.round((Date.parse(r.date) - Date.parse(today())) / 86400000), weeks, estimate: estimate(pid, r.metres) } }
  const state = (pid) => ({ today: today(), race: race(pid), runs: all('SELECT * FROM runs WHERE person=? ORDER BY date DESC, rowid DESC LIMIT 20', pid), medals: all('SELECT name, date, metres, finish FROM races WHERE person=? AND finish IS NOT NULL ORDER BY date DESC', pid) })
  const enter = (b, pid) => tx(() => { must(!get('SELECT 1 FROM races WHERE person=? AND finish IS NULL', pid), 'Finish or drop the race you are training for', 409); const date = day(b.date); const metres = int(b.metres, 'Distance in metres', 1000, 100000); must(date >= addDays(today(), 14) && date <= addDays(today(), 364), 'Pick a race two weeks to a year away'); const rid = id(); run('INSERT INTO races(id,person,name,date,metres) VALUES(?,?,?,?,?)', rid, pid, str(b.name, 'Race', 60), date, metres); for (const w of plan(today(), date, metres, int(b.base || 8000, 'Current weekly metres', 1000, 200000))) run('INSERT INTO weeks VALUES(?,?,?,?,?)', rid, w.monday, w.target, w.long, w.kind) })
  const log = (b, pid) => { const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not come'); run('INSERT INTO runs VALUES(?,?,?,?,?,?)', id(), pid, date, int(b.metres, 'Distance', 100, 200000), int(b.seconds, 'Time in seconds', 30, 200000), text(b.note, 150)) }

  route('GET', '/api/training', 'staff', ({ user }) => state(user.id))
  route('POST', '/api/races', 'staff', ({ body, user }) => enter(body, user.id))
  route('POST', '/api/races/:id/finish', 'staff', ({ params, body, user }) => { const r = get('SELECT * FROM races WHERE id=? AND person=? AND finish IS NULL', params.id, user.id); must(r, 'Race not found', 404); must(r.date <= today(), 'The race has not happened yet', 409); run('UPDATE races SET finish=? WHERE id=?', int(body.seconds, 'Finish time', 60, 500000), r.id) })
  route('DELETE', '/api/races/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM races WHERE id=? AND person=? AND finish IS NULL', params.id, user.id).changes, 'Not found', 404) })
  route('POST', '/api/runs', 'staff', ({ body, user }) => log(body, user.id))
  route('DELETE', '/api/runs/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM runs WHERE id=? AND person=?', params.id, user.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'race_training', description: 'The race being trained for, this week’s target against distance done, and the finish estimate', inputSchema: object({}), run: () => { const r = race(owner()); if (!r) return { race: null }; const w = r.weeks.find((x) => x.stage === 'underway'); return { race: r.name, days_to_go: r.days, this_week: w ? { kind: w.kind, target_km: w.target / 1000, long_run_km: w.long / 1000, done_km: w.done / 1000 } : null, estimate_seconds: r.estimate } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Medals Race is running: http://localhost:${await build().listen()}`)
