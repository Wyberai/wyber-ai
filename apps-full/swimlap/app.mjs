// Swimlap: lengths and strokes logged. A set built length by length at the pool
// side, distance from the pool you are in, pace per 100, personal bests, and a
// weekly distance goal.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS swims(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, pool INTEGER NOT NULL, state TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS reps(id TEXT PRIMARY KEY, swim TEXT NOT NULL REFERENCES swims(id) ON DELETE CASCADE, stroke TEXT NOT NULL, lengths INTEGER NOT NULL, seconds INTEGER);
CREATE TABLE IF NOT EXISTS goals(person TEXT PRIMARY KEY, metres INTEGER NOT NULL);
`
const STROKES = ['freestyle', 'breaststroke', 'backstroke', 'butterfly', 'kick', 'drill']
const BESTS = [50, 100, 200, 400, 1000]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'swimlap', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3265), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Swimlap' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => { run('DELETE FROM swims WHERE person=?', pid); run('DELETE FROM goals WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const view = (s) => { const reps = all('SELECT * FROM reps WHERE swim=? ORDER BY rowid', s.id); const metres = reps.reduce((t, r) => t + r.lengths * s.pool, 0); const timed = reps.filter((r) => r.seconds); const tm = timed.reduce((t, r) => t + r.lengths * s.pool, 0); return { ...s, reps, metres, stage: s.state, pace: tm ? Math.round((timed.reduce((t, r) => t + r.seconds, 0) * 100) / tm) : null } }
  const swims = (pid) => all('SELECT * FROM swims WHERE person=? ORDER BY date DESC, rowid DESC LIMIT 60', pid).map(view)
  // Fastest single rep at each standard distance, freestyle, per pool length.
  const bests = (pid) => BESTS.flatMap((d) => all("SELECT r.seconds, s.pool, s.date FROM reps r JOIN swims s ON s.id=r.swim WHERE s.person=? AND r.stroke='freestyle' AND r.seconds IS NOT NULL AND r.lengths*s.pool=? ORDER BY r.seconds LIMIT 1", pid, d).map((b) => ({ metres: d, ...b })))
  const monday = (d) => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7))
  const weeks = (pid) => Array.from({ length: 6 }, (_, i) => { const from = addDays(monday(today()), -7 * (5 - i)); return { name: from.slice(5), value: get("SELECT COALESCE(SUM(r.lengths*s.pool),0) m FROM reps r JOIN swims s ON s.id=r.swim WHERE s.person=? AND s.date BETWEEN ? AND ?", pid, from, addDays(from, 6)).m } })
  const mine = (sid, pid) => { const s = get('SELECT * FROM swims WHERE id=? AND person=?', String(sid), pid); must(s, 'Swim not found', 404); return s }
  const begin = (b, pid) => { const date = b.date ? day(b.date) : today(); must(date >= today() || b.plan === false, 'Plan for today or later'); const id_ = id(); run('INSERT INTO swims(id,person,date,pool,state) VALUES(?,?,?,?,?)', id_, pid, date, int(b.pool || 25, 'Pool length in metres', 15, 100), date > today() ? 'planned' : 'in pool'); return { id: id_ } }
  const rep = (sid, b, pid) => { const s = mine(sid, pid); must(s.state === 'in pool', 'Not in the pool', 409); must(STROKES.includes(b.stroke), 'Pick a stroke'); run('INSERT INTO reps VALUES(?,?,?,?,?)', id(), s.id, b.stroke, int(b.lengths, 'Lengths', 1, 400), b.seconds ? int(b.seconds, 'Seconds', 8, 36000) : null) }

  route('GET', '/api/swims', 'staff', ({ user }) => ({ today: today(), strokes: STROKES, swims: swims(user.id), bests: bests(user.id), weeks: weeks(user.id), goal: get('SELECT metres FROM goals WHERE person=?', user.id)?.metres ?? 0 }))
  route('POST', '/api/swims', 'staff', ({ body, user }) => begin(body, user.id))
  route('POST', '/api/swims/:id/start', 'staff', ({ params, user }) => { const s = mine(params.id, user.id); must(s.state === 'planned' && s.date <= today(), 'Not yet', 409); run("UPDATE swims SET state='in pool' WHERE id=?", s.id) })
  route('POST', '/api/swims/:id/rep', 'staff', ({ params, body, user }) => rep(params.id, body, user.id))
  route('POST', '/api/swims/:id/finish', 'staff', ({ params, body, user }) => { const s = mine(params.id, user.id); must(s.state === 'in pool', 'Not in the pool', 409); must(get('SELECT 1 FROM reps WHERE swim=?', s.id), 'Add a set first, or delete the swim', 409); run("UPDATE swims SET state='swum', note=? WHERE id=?", text(body.note, 150), s.id) })
  route('DELETE', '/api/reps_/:id', 'staff', ({ params, user }) => { const r = get('SELECT swim FROM reps WHERE id=?', params.id); must(r, 'Not found', 404); mine(r.swim, user.id); run('DELETE FROM reps WHERE id=?', params.id) })
  route('DELETE', '/api/swims/:id', 'staff', ({ params, user }) => { run('DELETE FROM swims WHERE id=?', mine(params.id, user.id).id) })
  route('POST', '/api/goal', 'staff', ({ body, user }) => { run('INSERT INTO goals VALUES(?,?) ON CONFLICT(person) DO UPDATE SET metres=excluded.metres', user.id, int(body.metres, 'Metres a week', 0, 200000)) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'pool m', 'stroke', 'lengths', 'metres', 'seconds'], ...all('SELECT s.date, s.pool, r.stroke, r.lengths, r.seconds FROM reps r JOIN swims s ON s.id=r.swim WHERE s.person=? ORDER BY s.date, r.rowid', user.id).map((r) => [r.date, r.pool, r.stroke, r.lengths, r.lengths * r.pool, r.seconds ?? ''])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'swimming_summary', description: 'Weekly metres for six weeks, the goal and freestyle bests', inputSchema: object({}), run: () => ({ weeks: weeks(owner()), goal: get('SELECT metres FROM goals WHERE person=?', owner())?.metres ?? 0, bests: bests(owner()) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Swimlap is running: http://localhost:${await build().listen()}`)
