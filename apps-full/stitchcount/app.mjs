// Stitchcount: rows and patterns in hand. Projects with yarn and needle size, a
// big row counter that survives being put down, pattern repeats, notes pinned
// to rows that pop up when you reach them, and finished pieces.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, yarn TEXT NOT NULL, needle TEXT NOT NULL, rows INTEGER NOT NULL, repeat INTEGER NOT NULL, row INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'planned', started TEXT, finished TEXT, seconds INTEGER NOT NULL DEFAULT 0, touched INTEGER);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, row INTEGER NOT NULL, every INTEGER NOT NULL, words TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stitchcount', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3260), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { basket: 'Stitchcount' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['basket'], onRemove: (pid) => run('DELETE FROM projects WHERE person=?', pid) })
  const today = () => isoDay(now())
  // A note with "every" shows on its row and each repeat after it.
  const due = (n, row) => (n.every ? row >= n.row && (row - n.row) % n.every === 0 : row === n.row)
  const view = (p) => { const notes = all('SELECT * FROM notes WHERE project=? ORDER BY row', p.id); const next = p.row + 1; return { ...p, stage: p.state, notes, next, now: notes.filter((n) => due(n, next)).map((n) => n.words), inRepeat: p.repeat ? (p.row % p.repeat) + 1 : null, repeats: p.repeat ? Math.floor(p.row / p.repeat) : null, percent: p.rows ? Math.min(100, Math.round((p.row / p.rows) * 100)) : null } }
  const mine = (pid) => all("SELECT * FROM projects WHERE person=? ORDER BY CASE state WHEN 'on hooks' THEN 0 WHEN 'planned' THEN 1 ELSE 2 END, touched DESC, rowid DESC", pid).map(view)
  const one = (rid, pid) => { const p = get('SELECT * FROM projects WHERE id=? AND person=?', String(rid), pid); must(p, 'Project not found', 404); return p }
  // Time is counted between taps, ignoring gaps over ten minutes.
  const count = (rid, b, pid) => tx(() => { const p = one(rid, pid); must(p.state !== 'finished', 'It is finished', 409); const by = int(b.by, 'Rows', -100, 100); const row = p.row + by; must(by !== 0 && row >= 0 && (!p.rows || row <= p.rows), by > 0 ? 'That is the last row' : 'Already at the start', 409); const at = now().getTime(); const gap = p.touched ? Math.round((at - p.touched) / 1000) : 0; run("UPDATE projects SET row=?, state='on hooks', started=COALESCE(started,?), seconds=seconds+?, touched=? WHERE id=?", row, today(), gap > 0 && gap <= 600 ? gap : 0, at, p.id) })
  const add = (b, pid) => run('INSERT INTO projects(id,person,name,yarn,needle,rows,repeat) VALUES(?,?,?,?,?,?,?)', id(), pid, str(b.name, 'Project', 60), text(b.yarn, 80), text(b.needle, 30), b.rows ? int(b.rows, 'Total rows', 1, 100000) : 0, b.repeat ? int(b.repeat, 'Rows in a repeat', 2, 500) : 0)

  route('GET', '/api/basket', 'staff', ({ user }) => ({ projects: mine(user.id) }))
  route('POST', '/api/projects', 'staff', ({ body, user }) => add(body, user.id))
  route('POST', '/api/projects/:id/count', 'staff', ({ params, body, user }) => count(params.id, body, user.id))
  route('POST', '/api/projects/:id/note', 'staff', ({ params, body, user }) => { const p = one(params.id, user.id); run('INSERT INTO notes VALUES(?,?,?,?,?)', id(), p.id, int(body.row, 'Row', 1, 100000), body.every ? int(body.every, 'Every', 1, 1000) : 0, str(body.words, 'Note', 150)) })
  route('DELETE', '/api/notes_/:id', 'staff', ({ params, user }) => { const n = get('SELECT project FROM notes WHERE id=?', params.id); must(n, 'Not found', 404); one(n.project, user.id); run('DELETE FROM notes WHERE id=?', params.id) })
  route('POST', '/api/projects/:id/finish', 'staff', ({ params, user }) => { const p = one(params.id, user.id); must(p.state === 'on hooks', 'Start it first', 409); run("UPDATE projects SET state='finished', finished=? WHERE id=?", today(), p.id) })
  route('DELETE', '/api/projects/:id', 'staff', ({ params, user }) => { run('DELETE FROM projects WHERE id=?', one(params.id, user.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'on_my_needles', description: 'Projects with the row reached, the notes for the next row and hours spent', inputSchema: object({}), run: () => mine(owner()).filter((p) => p.state !== 'finished').map((p) => ({ name: p.name, row: p.row, of: p.rows || null, next_row_notes: p.now, hours: Math.round(p.seconds / 360) / 10 })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stitchcount is running: http://localhost:${await build().listen()}`)
