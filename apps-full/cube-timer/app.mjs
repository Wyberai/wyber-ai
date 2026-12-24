// Cube Timer: scramble, solve, shave a second. A scramble, a hold-and-release
// timer, penalties, averages of five and twelve worked out the competition way,
// personal bests and a club table.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { randomInt } from 'node:crypto'
import { createApp, id, must, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS solves(id TEXT PRIMARY KEY, person TEXT NOT NULL, puzzle TEXT NOT NULL, ms INTEGER NOT NULL, penalty TEXT NOT NULL DEFAULT '', scramble TEXT NOT NULL, date TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS current(person TEXT NOT NULL, puzzle TEXT NOT NULL, scramble TEXT NOT NULL, PRIMARY KEY(person, puzzle));
`
const PUZZLES = { '2x2': { faces: 'RUF', length: 9, wide: false }, '3x3': { faces: 'RLUDFB', length: 20, wide: false }, '4x4': { faces: 'RLUDFB', length: 40, wide: true } }
const AXIS = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 }
// Random moves, never turning the same face twice running and never three turns
// on one axis, so moves do not cancel out.
export function scramble(puzzle, pick = randomInt) {
  const p = PUZZLES[puzzle]
  const moves = []
  while (moves.length < p.length) {
    const face = p.faces[pick(p.faces.length)]
    const a = moves.at(-1)?.[0], b = moves.at(-2)?.[0]
    if (face === a || (a && b && AXIS[face] === AXIS[a] && AXIS[face] === AXIS[b])) continue
    moves.push(face + (p.wide && pick(3) === 0 ? 'w' : '') + ['', "'", '2'][pick(3)])
  }
  return moves.join(' ')
}
const counted = (s) => (s.penalty === 'dnf' ? Infinity : s.ms + (s.penalty === '+2' ? 2000 : 0))
// Drop the best and worst, mean the rest; two or more DNFs spoil the average.
export function average(times) {
  const sorted = [...times].sort((a, b) => a - b).slice(1, -1)
  return sorted.includes(Infinity) ? Infinity : Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length)
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cube-timer', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3278), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Cube Timer' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => { run('DELETE FROM solves WHERE person=?', pid); run('DELETE FROM current WHERE person=?', pid) } })
  const puzzle = (v) => { const p = v || '3x3'; must(Object.hasOwn(PUZZLES, p), 'Unknown puzzle'); return p }
  const show = (x) => (x === null || x === undefined ? null : x === Infinity ? 'DNF' : x)
  const next = (pid, p) => { const have = get('SELECT scramble FROM current WHERE person=? AND puzzle=?', pid, p); if (have) return have.scramble; const s = scramble(p); run('INSERT INTO current VALUES(?,?,?)', pid, p, s); return s }
  const stats = (pid, p) => { const list = all('SELECT * FROM solves WHERE person=? AND puzzle=? ORDER BY rowid', pid, p); const times = list.map(counted); const rolling = (n) => (times.length >= n ? times.slice(n - 1).map((_, i) => average(times.slice(i, i + n))) : []); const best = (arr) => (arr.length ? Math.min(...arr) : null); const a5 = rolling(5), a12 = rolling(12); return { count: list.length, best: show(best(times)), ao5: show(a5.at(-1) ?? null), ao12: show(a12.at(-1) ?? null), bestAo5: show(best(a5)), bestAo12: show(best(a12)) } }
  const club = (p) => all('SELECT id, name FROM users').map((u) => ({ name: u.name, ...stats(u.id, p) })).filter((u) => u.count).sort((a, b) => (typeof a.best === 'number' ? a.best : Infinity) - (typeof b.best === 'number' ? b.best : Infinity))
  // The scramble is the server's: each recorded solve uses it up.
  const record = (b, pid) => tx(() => { const p = puzzle(b.puzzle); const used = next(pid, p); must(b.scramble === used, 'That scramble has been used', 409); run('INSERT INTO solves(id,person,puzzle,ms,scramble,date,at) VALUES(?,?,?,?,?,?,?)', id(), pid, p, int(b.ms, 'Time', 300, 3_600_000), used, isoDay(now()), now().getTime()); run('DELETE FROM current WHERE person=? AND puzzle=?', pid, p) })
  const mine = (sid, pid) => { const s = get('SELECT * FROM solves WHERE id=? AND person=?', String(sid), pid); must(s, 'Solve not found', 404); return s }

  route('GET', '/api/timer', 'staff', ({ query, user }) => { const p = puzzle(query.puzzle); return { puzzle: p, puzzles: Object.keys(PUZZLES), scramble: next(user.id, p), stats: stats(user.id, p), solves: all('SELECT * FROM solves WHERE person=? AND puzzle=? ORDER BY rowid DESC LIMIT 30', user.id, p).map((s) => ({ ...s, total: show(counted(s)), stage: 'saved' })), club: club(p) } })
  route('POST', '/api/solves', 'staff', ({ body, user }) => record(body, user.id))
  route('POST', '/api/solves/:id/penalty', 'staff', ({ params, body, user }) => { must(['', '+2', 'dnf'].includes(body.penalty), 'Unknown penalty'); run('UPDATE solves SET penalty=? WHERE id=?', body.penalty, mine(params.id, user.id).id) })
  route('DELETE', '/api/solves/:id', 'staff', ({ params, user }) => { run('DELETE FROM solves WHERE id=?', mine(params.id, user.id).id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'puzzle', 'seconds', 'penalty', 'scramble'], ...all('SELECT * FROM solves WHERE person=? ORDER BY rowid', user.id).map((s) => [s.date, s.puzzle, (s.ms / 1000).toFixed(2), s.penalty, s.scramble])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const seconds = (x) => (typeof x === 'number' ? x / 1000 : x)
  tools.push({ name: 'club_times', description: 'Each person’s best single and best averages for a puzzle, in seconds', inputSchema: object({ puzzle: { type: 'string', enum: Object.keys(PUZZLES) } }), run: (a) => club(puzzle(a.puzzle)).map((c) => ({ name: c.name, solves: c.count, best: seconds(c.best), best_ao5: seconds(c.bestAo5), best_ao12: seconds(c.bestAo12) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cube Timer is running: http://localhost:${await build().listen()}`)
