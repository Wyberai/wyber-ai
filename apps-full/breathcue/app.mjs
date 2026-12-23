// Breathcue: a minute of calm, on demand. Breathing patterns with a circle that
// paces them, a check of how you feel before and after, your own patterns, and
// which ones actually help.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS patterns(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, in_ INTEGER NOT NULL, hold INTEGER NOT NULL, out_ INTEGER NOT NULL, rest INTEGER NOT NULL, minutes INTEGER NOT NULL, when_ TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS goes(id TEXT PRIMARY KEY, person TEXT NOT NULL, pattern TEXT NOT NULL, date TEXT NOT NULL, before INTEGER NOT NULL, after INTEGER, seconds INTEGER NOT NULL DEFAULT 0, started INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'breathcue', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3254), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => { defaults(run, { name: 'Breathcue' }); for (const p of [['Box breathing', 4, 4, 4, 4, 2, 'steadying before something'], ['Longer out-breath', 4, 0, 6, 0, 2, 'winding down'], ['4-7-8', 4, 7, 8, 0, 1, 'trying to sleep'], ['Even breathing', 5, 0, 5, 0, 3, 'a quiet reset']]) run('INSERT OR IGNORE INTO patterns VALUES(?,?,?,?,?,?,?,?)', id(), ...p) } })
  const { route, all, get, run, tx, audit, now } = app
  common(app, { editable: ['name'], onRemove: (pid) => run('DELETE FROM goes WHERE person=?', pid) })
  const today = () => isoDay(now())
  // How much lighter you feel after, per pattern, from finished goes.
  const helps = (pid) => all('SELECT p.id, p.name, COUNT(*) goes, AVG(g.before - g.after) drop_ FROM goes g JOIN patterns p ON p.id=g.pattern WHERE g.person=? AND g.after IS NOT NULL GROUP BY p.id ORDER BY drop_ DESC, goes DESC', pid).map((r) => ({ id: r.id, name: r.name, goes: r.goes, drop: Math.round(r.drop_ * 10) / 10 }))
  const streak = (pid) => { const days = new Set(all('SELECT DISTINCT date FROM goes WHERE person=? AND after IS NOT NULL', pid).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1); let n = 0; while (days.has(d)) { n++; d = addDays(d, -1) } return n }
  const home = (pid) => { const best = helps(pid); const patterns = all('SELECT * FROM patterns ORDER BY rowid').map((p) => ({ ...p, stage: 'suggested', goes: best.find((b) => b.id === p.id)?.goes ?? 0 })); return { patterns, suggested: best.find((b) => b.drop > 0)?.id ?? patterns[0]?.id, helps: best, streak: streak(pid), total: get('SELECT COALESCE(SUM(seconds),0) n FROM goes WHERE person=?', pid).n, recent: all('SELECT g.*, p.name FROM goes g JOIN patterns p ON p.id=g.pattern WHERE g.person=? AND g.after IS NOT NULL ORDER BY g.rowid DESC LIMIT 10', pid) } }
  const start = (b, pid) => { const p = get('SELECT * FROM patterns WHERE id=?', String(b.pattern)); must(p, 'Pattern not found', 404); const gid = id(); run('INSERT INTO goes(id,person,pattern,date,before,started) VALUES(?,?,?,?,?,?)', gid, pid, p.id, today(), int(b.before, 'How you feel, 1 to 5', 1, 5), now().getTime()); return { id: gid, stage: 'started' } }
  // Seconds are taken from the clock, never from the phone.
  const finish = (gid, b, pid) => tx(() => { const g = get('SELECT * FROM goes WHERE id=? AND person=?', String(gid), pid); must(g, 'Not found', 404); must(g.after === null, 'Already finished', 409); run('UPDATE goes SET after=?, seconds=? WHERE id=?', int(b.after, 'How you feel, 1 to 5', 1, 5), Math.min(3600, Math.round((now().getTime() - g.started) / 1000)), g.id); return { stage: 'breathed' } })

  route('GET', '/api/breathe', 'staff', ({ user }) => home(user.id))
  route('POST', '/api/goes', 'staff', ({ body, user }) => start(body, user.id))
  route('POST', '/api/goes/:id', 'staff', ({ params, body, user }) => finish(params.id, body, user.id))
  route('POST', '/api/patterns', 'staff', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM patterns WHERE name=?', name), 'Already there', 409); run('INSERT INTO patterns VALUES(?,?,?,?,?,?,?,?)', id(), name, int(body.in_, 'In', 1, 15), int(body.hold || 0, 'Hold', 0, 15), int(body.out_, 'Out', 1, 20), int(body.rest || 0, 'Rest', 0, 15), int(body.minutes || 2, 'Minutes', 1, 30), text(body.when_, 80)) })
  route('DELETE', '/api/patterns/:id', 'owner', ({ params, user }) => { must(get('SELECT COUNT(*) n FROM patterns').n > 1, 'Keep at least one', 409); must(!get('SELECT 1 FROM goes WHERE pattern=?', params.id), 'It has history, so it stays', 409); run('DELETE FROM patterns WHERE id=?', params.id); audit(user.name, 'removed a pattern') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'what_helps', description: 'Which breathing patterns lower the felt stress score most, and the streak', inputSchema: object({}), run: () => ({ helps: helps(owner()).map(({ name, goes, drop }) => ({ name, goes, average_drop: drop })), streak: streak(owner()) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Breathcue is running: http://localhost:${await build().listen()}`)
