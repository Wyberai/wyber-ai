// Liftlog: every set counted. Routines of exercises, a workout made from a
// routine, sets logged with weight and reps, last time shown beside today, and
// personal bests worked out from the estimated one-rep maximum.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS routines(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, moves TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS workouts(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, moves TEXT NOT NULL, finished INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sets_(id TEXT PRIMARY KEY, workout TEXT NOT NULL REFERENCES workouts(id), person TEXT NOT NULL, exercise TEXT NOT NULL, grams INTEGER NOT NULL, reps INTEGER NOT NULL, warmup INTEGER NOT NULL DEFAULT 0);
`
// Epley: a set of several reps as the single lift it is roughly worth.
export const oneRep = (grams, reps) => (reps === 1 ? grams : Math.round(grams * (1 + reps / 30)))

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'liftlog', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3203), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Liftlog' }) })
  const { route, all, get, run, tx, emit, now } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const names = (list) => { must(Array.isArray(list) && list.length && list.length <= 12, 'One to twelve exercises'); return list.map((n) => str(n, 'Exercise', 50)) }
  const routines = (pid) => { if (!get('SELECT 1 FROM routines WHERE person=?', pid)) for (const [n, m] of [['Push', ['Bench press', 'Overhead press', 'Dips']], ['Pull', ['Deadlift', 'Row', 'Chin-up']], ['Legs', ['Squat', 'Lunge', 'Calf raise']]]) run('INSERT INTO routines VALUES(?,?,?,?)', id(), pid, n, JSON.stringify(m)); return all('SELECT id, name, moves FROM routines WHERE person=? ORDER BY rowid', pid).map((r) => ({ ...r, moves: JSON.parse(r.moves) })) }
  const open = (pid) => get('SELECT * FROM workouts WHERE person=? AND finished=0', pid)
  const best = (pid, exercise, not = '') => all('SELECT grams, reps FROM sets_ WHERE person=? AND exercise=? AND warmup=0 AND workout<>?', pid, exercise, not).reduce((m, s) => Math.max(m, oneRep(s.grams, s.reps)), 0)
  const last = (pid, exercise, not) => { const w = get('SELECT w.id, w.date FROM sets_ s JOIN workouts w ON w.id=s.workout WHERE s.person=? AND s.exercise=? AND w.id<>? ORDER BY w.date DESC, w.rowid DESC LIMIT 1', pid, exercise, not); return w ? { date: w.date, sets: all('SELECT grams, reps FROM sets_ WHERE workout=? AND exercise=? AND warmup=0 ORDER BY rowid', w.id, exercise) } : null }
  const current = (pid) => { const w = open(pid); if (!w) return null; return { id: w.id, name: w.name, date: w.date, moves: JSON.parse(w.moves).map((exercise) => { const sets = all('SELECT id, grams, reps, warmup FROM sets_ WHERE workout=? AND exercise=? ORDER BY rowid', w.id, exercise); const record = best(pid, exercise, w.id); return { exercise, sets, record, stage: !sets.length ? 'planned' : sets.every((s) => s.warmup) ? 'warming up' : 'done', last: last(pid, exercise, w.id) } }) } }
  const history = (pid) => all('SELECT * FROM workouts WHERE person=? AND finished=1 ORDER BY date DESC, rowid DESC LIMIT 30', pid).map((w) => { const sets = all('SELECT exercise, grams, reps FROM sets_ WHERE workout=? AND warmup=0', w.id); return { id: w.id, name: w.name, date: w.date, sets: sets.length, volume: sets.reduce((s, x) => s + x.grams * x.reps, 0) } })
  const records = (pid) => all('SELECT DISTINCT exercise FROM sets_ WHERE person=? AND warmup=0 ORDER BY exercise', pid).map((r) => ({ exercise: r.exercise, best: best(pid, r.exercise) }))

  const start = (pid, b) => { must(!open(pid), 'Finish the workout you have open', 409); const r = routines(pid).find((x) => x.id === b.routine); must(r, 'Routine not found', 404); run('INSERT INTO workouts(id,person,name,date,moves) VALUES(?,?,?,?,?)', id(), pid, r.name, today(), JSON.stringify(r.moves)); return current(pid) }
  const addSet = (pid, b) => tx(() => { const w = open(pid); must(w, 'Start a workout first', 409); const exercise = str(b.exercise, 'Exercise', 50), grams = int(b.grams, 'Weight', 0, 1e6), reps = int(b.reps, 'Reps', 1, 200), warmup = b.warmup ? 1 : 0; const moves = JSON.parse(w.moves); if (!moves.includes(exercise)) { must(moves.length < 16, 'That is a long workout already', 409); run('UPDATE workouts SET moves=? WHERE id=?', JSON.stringify([...moves, exercise]), w.id) } const before = best(pid, exercise); run('INSERT INTO sets_ VALUES(?,?,?,?,?,?,?)', id(), w.id, pid, exercise, grams, reps, warmup); const record = !warmup && before > 0 && oneRep(grams, reps) > before; if (record) emit('lift.record', { exercise, one_rep_grams: oneRep(grams, reps) }); return { record, workout: current(pid) } })

  route('GET', '/api/today', 'staff', ({ user }) => ({ routines: routines(user.id), workout: current(user.id), history: history(user.id), records: records(user.id) }))
  route('POST', '/api/start', 'staff', ({ user, body }) => start(user.id, body))
  route('POST', '/api/sets', 'staff', ({ user, body }) => addSet(user.id, body))
  route('DELETE', '/api/sets/:id', 'staff', ({ user, params }) => { run('DELETE FROM sets_ WHERE id=? AND person=? AND workout IN (SELECT id FROM workouts WHERE finished=0)', params.id, user.id) })
  route('POST', '/api/finish', 'staff', ({ user }) => tx(() => { const w = open(user.id); must(w, 'Nothing to finish', 409); if (get('SELECT 1 FROM sets_ WHERE workout=?', w.id)) run('UPDATE workouts SET finished=1 WHERE id=?', w.id); else run('DELETE FROM workouts WHERE id=?', w.id) }))
  route('POST', '/api/routines', 'staff', ({ user, body }) => { routines(user.id); const moves = names(body.moves); run('INSERT INTO routines VALUES(?,?,?,?)', id(), user.id, str(body.name, 'Name', 40), JSON.stringify(moves)) })
  route('DELETE', '/api/routines/:id', 'staff', ({ user, params }) => { run('DELETE FROM routines WHERE id=? AND person=?', params.id, user.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'personal_bests', description: 'The owner’s best estimated one-rep maximum per exercise, in kilograms', inputSchema: object({}), run: () => records(owner()).map((r) => ({ exercise: r.exercise, one_rep_kg: r.best / 1000 })) },
    { name: 'recent_workouts', description: 'The owner’s recent workouts with working sets and volume', inputSchema: object({}), run: () => history(owner()).slice(0, 10).map(({ name, date, sets, volume }) => ({ name, date, sets, volume_kg: volume / 1000 })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Liftlog is running: http://localhost:${await build().listen()}`)
