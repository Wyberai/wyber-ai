// Chess Study: openings until they stick. Lines written as moves, drilled from
// your side of the board, and brought back on a spacing schedule: right answers
// push them further out, mistakes bring them back tomorrow.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, side TEXT NOT NULL, moves TEXT NOT NULL, note TEXT NOT NULL, box INTEGER NOT NULL DEFAULT 0, due TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, misses INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS reviews(person TEXT NOT NULL, date TEXT NOT NULL, line TEXT NOT NULL, clean INTEGER NOT NULL);
`
const GAPS = [0, 1, 3, 7, 16, 35, 90]
const MOVE = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/
export const parseMoves = (s) => String(s ?? '').replace(/\d+\.(\.\.)?/g, ' ').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').split(/\s+/).filter(Boolean)
const plain = (m) => String(m).trim().replace(/[+#x=!?]/g, '').replace(/0/g, 'O')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'chess-study', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3275), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Chess Study' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => { run('DELETE FROM lines WHERE person=?', pid); run('DELETE FROM reviews WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const view = (l) => ({ ...l, moves: JSON.parse(l.moves), stage: l.box >= 4 ? 'known' : l.tries ? 'testing' : 'learning', isDue: l.due <= today() })
  const lines = (pid) => all('SELECT * FROM lines WHERE person=? ORDER BY due, rowid', pid).map(view)
  const mine = (lid, pid) => { const l = get('SELECT * FROM lines WHERE id=? AND person=?', String(lid), pid); must(l, 'Line not found', 404); return l }
  const add = (b, pid) => { const moves = parseMoves(b.moves); must(moves.length >= 2 && moves.length <= 60, 'Between 2 and 60 moves'); const bad = moves.find((m) => !MOVE.test(m)); must(!bad, `"${bad}" is not a move in standard notation`); const side = b.side === 'black' ? 'black' : 'white'; run('INSERT INTO lines(id,person,name,side,moves,note,due) VALUES(?,?,?,?,?,?,?)', id(), pid, str(b.name, 'Name', 60), side, JSON.stringify(moves), text(b.note, 300), today()) }
  // The server checks every answer against the stored line, so a drill cannot
  // be marked clean by the page alone.
  const review = (lid, b, pid) => tx(() => { const l = mine(lid, pid); const moves = JSON.parse(l.moves); const wanted = moves.filter((_, i) => i % 2 === (l.side === 'white' ? 0 : 1)); must(Array.isArray(b.answers) && b.answers.length === wanted.length, 'Answer every move'); const wrong = wanted.map((m, i) => ({ move: m, said: String(b.answers[i] ?? '').slice(0, 12) })).filter((x) => plain(x.said) !== plain(x.move)); const clean = wrong.length === 0; const box = clean ? Math.min(GAPS.length - 1, l.box + 1) : 1; run('UPDATE lines SET box=?, due=?, tries=tries+1, misses=misses+? WHERE id=?', box, addDays(today(), GAPS[box]), clean ? 0 : 1, l.id); run('INSERT INTO reviews VALUES(?,?,?,?)', pid, today(), l.id, clean ? 1 : 0); return { clean, wrong, next: addDays(today(), GAPS[box]) } })
  const progress = (pid) => Array.from({ length: 14 }, (_, i) => { const d = addDays(today(), i - 13); return { name: d.slice(5), value: get('SELECT COUNT(*) n FROM reviews WHERE person=? AND date=?', pid, d).n } })

  route('GET', '/api/study', 'staff', ({ user }) => ({ today: today(), lines: lines(user.id), progress: progress(user.id) }))
  route('POST', '/api/lines', 'staff', ({ body, user }) => add(body, user.id))
  route('POST', '/api/lines/:id/review', 'staff', ({ params, body, user }) => review(params.id, body, user.id))
  route('DELETE', '/api/lines/:id', 'staff', ({ params, user }) => { run('DELETE FROM lines WHERE id=?', mine(params.id, user.id).id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['name', 'side', 'moves', 'note', 'next due'], ...lines(user.id).map((l) => [l.name, l.side, l.moves.join(' '), l.note, l.due])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'openings_due', description: 'The owner’s opening lines due for practice today', inputSchema: object({}), run: () => lines(owner()).filter((l) => l.isDue).map(({ name, side, stage, misses }) => ({ name, side, stage, misses })) },
    { name: 'add_line', description: 'Add an opening line, moves in standard notation such as "1. e4 e5 2. Nf3"', inputSchema: object({ name: { type: 'string' }, side: { type: 'string', enum: ['white', 'black'] }, moves: { type: 'string' } }, ['name', 'moves']), run: (a) => { add(a, owner()); return { added: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Chess Study is running: http://localhost:${await build().listen()}`)
