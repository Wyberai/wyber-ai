// Climbtick: routes sent and projected. Walls and their routes with grades, a
// session log of attempts and sends, projects that turn into sent on the first
// top, a grade pyramid, and routes retired when the wall is reset.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS routes(id TEXT PRIMARY KEY, wall TEXT NOT NULL, name TEXT NOT NULL, colour TEXT NOT NULL, grade INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0, UNIQUE(wall, name));
CREATE TABLE IF NOT EXISTS goes(id TEXT PRIMARY KEY, route TEXT NOT NULL REFERENCES routes(id), person TEXT NOT NULL, date TEXT NOT NULL, tries INTEGER NOT NULL, sent INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS projects(route TEXT NOT NULL, person TEXT NOT NULL, PRIMARY KEY(route, person));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'climbtick', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3243), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { gym: 'Climbtick' }) })
  const { route, all, get, run, tx, audit, now } = app
  common(app, { editable: ['gym'], onRemove: (pid) => { run('DELETE FROM goes WHERE person=?', pid); run('DELETE FROM projects WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const one = (rid) => { const r = get('SELECT * FROM routes WHERE id=?', String(rid)); must(r, 'Route not found', 404); return r }
  const mine = (pid) => all('SELECT * FROM routes ORDER BY gone, wall, grade, name').map((r) => { const goes = all('SELECT * FROM goes WHERE route=? AND person=? ORDER BY rowid', r.id, pid); const first = goes.findIndex((g) => g.sent); const project = !!get('SELECT 1 FROM projects WHERE route=? AND person=?', r.id, pid); const tries = goes.slice(0, first < 0 ? goes.length : first + 1).reduce((t, g) => t + g.tries, 0); return { ...r, tries, flash: first === 0 && goes[0].tries === 1, stage: first >= 0 ? 'sent' : goes.length ? 'working' : project ? 'project' : 'untried', last: goes.at(-1)?.date ?? null, note: goes.filter((g) => g.note).at(-1)?.note ?? '' } })
  const log = (rid, b, pid) => tx(() => { const r = one(rid); must(!r.gone, 'That route has been reset', 409); run('INSERT INTO goes VALUES(?,?,?,?,?,?,?)', id(), r.id, pid, today(), int(b.tries || 1, 'Tries', 1, 200), b.sent ? 1 : 0, text(b.note, 150)) })
  // Sends by grade, and the hardest: the usual pyramid.
  const stats = (pid) => { const list = mine(pid), sent = list.filter((r) => r.stage === 'sent'); const pyramid = []; for (let g = 9; g >= 0; g--) { const n = sent.filter((r) => r.grade === g).length; if (n) pyramid.push({ name: `V${g}`, value: n }) } return { sent: sent.length, flashes: sent.filter((r) => r.flash).length, hardest: sent.length ? Math.max(...sent.map((r) => r.grade)) : null, days: get('SELECT COUNT(DISTINCT date) n FROM goes WHERE person=?', pid).n, pyramid } }
  const addRoute = (b) => { const wall = str(b.wall, 'Wall', 40), name = str(b.name, 'Route', 60); must(!get('SELECT 1 FROM routes WHERE wall=? AND name=?', wall, name), 'Already on that wall', 409); run('INSERT INTO routes(id,wall,name,colour,grade) VALUES(?,?,?,?,?)', id(), wall, name, str(b.colour, 'Colour', 20), int(b.grade, 'Grade', 0, 9)) }

  route('GET', '/api/climb', 'staff', ({ user }) => ({ routes: mine(user.id), stats: stats(user.id), today: get('SELECT COUNT(*) n, COALESCE(SUM(sent),0) s FROM goes WHERE person=? AND date=?', user.id, today()) }))
  route('POST', '/api/routes', 'staff', ({ body }) => addRoute(body))
  route('POST', '/api/routes/:id/go', 'staff', ({ params, body, user }) => log(params.id, body, user.id))
  route('POST', '/api/routes/:id/project', 'staff', ({ params, user }) => tx(() => { const r = one(params.id); if (get('SELECT 1 FROM projects WHERE route=? AND person=?', r.id, user.id)) run('DELETE FROM projects WHERE route=? AND person=?', r.id, user.id); else run('INSERT INTO projects VALUES(?,?)', r.id, user.id) }))
  route('POST', '/api/walls/reset', 'owner', ({ body, user }) => { const wall = str(body.wall, 'Wall', 40); const n = run('UPDATE routes SET gone=1 WHERE wall=? AND gone=0', wall).changes; must(n, 'Nothing on that wall', 404); run('UPDATE routes SET name=name||? WHERE wall=? AND gone=1 AND instr(name,?)=0', ` (to ${today()})`, wall, ' (to '); audit(user.name, `reset ${wall}`) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'wall', 'route', 'grade', 'tries', 'sent', 'note'], ...all('SELECT g.*, r.wall, r.name, r.grade FROM goes g JOIN routes r ON r.id=g.route WHERE g.person=? ORDER BY g.rowid', user.id).map((g) => [g.date, g.wall, g.name, `V${g.grade}`, g.tries, g.sent ? 'yes' : '', g.note])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'climbing_stats', description: 'Sends, hardest grade and grade pyramid', inputSchema: object({}), run: () => stats(owner()) },
    { name: 'my_projects', description: 'Routes being worked or marked as projects', inputSchema: object({}), run: () => mine(owner()).filter((r) => !r.gone && ['project', 'working'].includes(r.stage)).map(({ wall, name, grade, tries }) => ({ wall, name, grade: `V${grade}`, tries })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Climbtick is running: http://localhost:${await build().listen()}`)
