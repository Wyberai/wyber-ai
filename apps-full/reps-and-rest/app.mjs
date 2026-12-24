// Reps and Rest: intervals that keep you honest. Circuits of moves with work and
// rest times, a full-screen timer with beeps, sessions recorded from the server
// clock, and a streak of training days.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS circuits(id TEXT PRIMARY KEY, name TEXT NOT NULL, moves TEXT NOT NULL, work INTEGER NOT NULL, rest INTEGER NOT NULL, rounds INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, circuit TEXT NOT NULL REFERENCES circuits(id) ON DELETE CASCADE, person TEXT NOT NULL, date TEXT NOT NULL, started INTEGER NOT NULL, finished INTEGER, done INTEGER NOT NULL DEFAULT 0, effort INTEGER);
`
// The whole session as a list: a short count-in, then work and rest in turn, no
// rest after the last move.
export function plan(c) {
  const out = [{ kind: 'ready', label: 'Get ready', seconds: 5 }]
  for (let r = 0; r < c.rounds; r++) for (const [i, move] of c.moves.entries()) {
    out.push({ kind: 'work', label: move, seconds: c.work, round: r + 1 })
    if (c.rest && !(r === c.rounds - 1 && i === c.moves.length - 1)) out.push({ kind: 'rest', label: 'Rest', seconds: c.rest, round: r + 1 })
  }
  return out
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'reps-and-rest', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3284), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { gym: 'Reps and Rest' }); if (!get('SELECT 1 FROM circuits LIMIT 1')) run('INSERT INTO circuits VALUES(?,?,?,?,?,?)', id(), 'Starter four', JSON.stringify(['Squats', 'Push-ups', 'Lunges', 'Plank']), 30, 15, 3) } })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['gym'], onRemove: (pid) => { run('DELETE FROM runs WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const shape = (c) => { const x = { ...c, moves: JSON.parse(c.moves) }; const p = plan(x); return { ...x, plan: p, seconds: p.reduce((t, s) => t + s.seconds, 0), work_seconds: p.filter((s) => s.kind === 'work').reduce((t, s) => t + s.seconds, 0) } }
  const circuit = (cid) => { const c = get('SELECT * FROM circuits WHERE id=?', String(cid)); must(c, 'Circuit not found', 404); return shape(c) }
  const streak = (pid) => { const days = new Set(all('SELECT DISTINCT date FROM runs WHERE person=? AND done=100', pid).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1), n = 0; while (days.has(d)) { n++; d = addDays(d, -1) } return n }
  const home = (pid) => ({ circuits: all('SELECT * FROM circuits ORDER BY name').map((c) => { const last = get('SELECT * FROM runs WHERE circuit=? AND person=? ORDER BY started DESC LIMIT 1', c.id, pid); return { ...shape(c), stage: !last ? 'lined up' : !last.finished ? 'going' : last.done === 100 ? 'smashed' : 'lined up', lastDate: last?.date ?? null } }), streak: streak(pid), history: all('SELECT r.date, r.done, r.effort, r.finished-r.started ms, c.name FROM runs r JOIN circuits c ON c.id=r.circuit WHERE r.person=? AND r.finished IS NOT NULL ORDER BY r.started DESC LIMIT 20', pid), weeks: Array.from({ length: 6 }, (_, i) => { const to = addDays(today(), -7 * (5 - i)); return { name: to.slice(5), value: get('SELECT COUNT(*) n FROM runs WHERE person=? AND done=100 AND date>? AND date<=?', pid, addDays(to, -7), to).n } }) })
  const start = (cid, pid) => tx(() => { const c = circuit(cid); run('DELETE FROM runs WHERE person=? AND finished IS NULL', pid); const rid = id(); run('INSERT INTO runs(id,circuit,person,date,started) VALUES(?,?,?,?,?)', rid, c.id, pid, today(), now().getTime()); return { id: rid, plan: c.plan } })
  // How much got done comes from the time that passed, so "smashed" is earned.
  const finish = (rid, b, pid) => tx(() => { const r = get('SELECT * FROM runs WHERE id=? AND person=? AND finished IS NULL', String(rid), pid); must(r, 'Not running', 409); const c = circuit(r.circuit); const spent = (now().getTime() - r.started) / 1000; const done = spent >= c.seconds - 2 ? 100 : Math.min(99, Math.round((spent / c.seconds) * 100)); run('UPDATE runs SET finished=?, done=?, effort=? WHERE id=?', now().getTime(), done, b.effort ? int(b.effort, 'Effort', 1, 10) : null, r.id); return { done } })
  const save = (b) => { const moves = String(b.moves ?? '').split('\n').map((x) => x.trim()).filter(Boolean); must(moves.length >= 1 && moves.length <= 20 && moves.every((m) => m.length <= 40), 'One move a line, up to 20'); run('INSERT INTO circuits VALUES(?,?,?,?,?,?)', id(), str(b.name, 'Name', 50), JSON.stringify(moves), int(b.work, 'Work seconds', 5, 600), int(b.rest || 0, 'Rest seconds', 0, 600), int(b.rounds || 1, 'Rounds', 1, 20)) }

  route('GET', '/api/home', 'staff', ({ user }) => home(user.id))
  route('POST', '/api/circuits', 'staff', ({ body }) => save(body))
  route('DELETE', '/api/circuits/:id', 'staff', ({ params }) => { run('DELETE FROM circuits WHERE id=?', circuit(params.id).id) })
  route('POST', '/api/circuits/:id/start', 'staff', ({ params, user }) => start(params.id, user.id))
  route('POST', '/api/runs/:id/finish', 'staff', ({ params, body, user }) => finish(params.id, body, user.id))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'training_log', description: 'The owner’s streak and recent interval sessions', inputSchema: object({}), run: () => { const d = home(owner()); return { streak_days: d.streak, sessions: d.history.slice(0, 10).map((r) => ({ date: r.date, circuit: r.name, percent: r.done, effort: r.effort })) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Reps and Rest is running: http://localhost:${await build().listen()}`)
