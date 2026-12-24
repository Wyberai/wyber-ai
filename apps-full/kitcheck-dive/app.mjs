// Kitcheck Dive: gear checked before the water. Each diver's kit with service
// dates, a buddy check before every dive that cannot pass with a failed or
// overdue item, and a record of who checked whom.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS gear(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, serviced TEXT, months INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS checks(id TEXT PRIMARY KEY, diver TEXT NOT NULL, buddy TEXT, date TEXT NOT NULL, site TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'unchecked', bar INTEGER, mix INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS points(check_ TEXT NOT NULL REFERENCES checks(id) ON DELETE CASCADE, n INTEGER NOT NULL, label TEXT NOT NULL, ok INTEGER, note TEXT NOT NULL DEFAULT '', PRIMARY KEY(check_, n));
`
const POINTS = ['Buoyancy inflates and dumps', 'Weights fitted and releases clear', 'Releases: every clip found and closed', 'Air on, breathed, gauge steady', 'Final once-over: mask, fins, computer']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kitcheck-dive', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3279), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Kitcheck Dive', minbar: '180' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['club', 'minbar'], onRemove: (pid) => { run('DELETE FROM gear WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const due = (g) => { if (!g.months || !g.serviced) return null; const d = new Date(g.serviced + 'T12:00:00'); d.setMonth(d.getMonth() + g.months); return d.toISOString().slice(0, 10) }
  const gearOf = (pid) => all('SELECT * FROM gear WHERE person=? ORDER BY name', pid).map((g) => ({ ...g, due: due(g), overdue: !!g.months && (!g.serviced || due(g) < today()), soon: !!due(g) && due(g) >= today() && due(g) <= addDays(today(), 30) }))
  const view = (c) => ({ ...c, stage: c.state, diverName: get('SELECT name FROM users WHERE id=?', c.diver)?.name ?? 'Left the club', buddyName: c.buddy ? get('SELECT name FROM users WHERE id=?', c.buddy)?.name ?? 'Left the club' : null, points: all('SELECT n, label, ok, note FROM points WHERE check_=? ORDER BY n', c.id), overdue: gearOf(c.diver).filter((g) => g.overdue).map((g) => g.name) })
  const checks = () => all('SELECT * FROM checks ORDER BY date DESC, rowid DESC LIMIT 40').map(view)
  const one = (cid) => { const c = get('SELECT * FROM checks WHERE id=?', String(cid)); must(c, 'Check not found', 404); return c }
  const start = (b, user) => tx(() => { const cid = id(); run('INSERT INTO checks(id,diver,date,site,mix) VALUES(?,?,?,?,?)', cid, user.id, today(), str(b.site, 'Dive site', 60), int(b.mix || 21, 'Oxygen %', 21, 100)); POINTS.forEach((p, i) => run('INSERT INTO points(check_,n,label) VALUES(?,?,?)', cid, i, p)) })
  // A buddy check is done by the other person, and any change reopens it.
  const mark = (cid, b, user) => tx(() => { const c = one(cid); must(c.date === today(), 'That check is from another day', 409); must(c.diver !== user.id, 'Your buddy checks you, not yourself', 409); const n = int(b.n, 'Point', 0, POINTS.length - 1); if (!b.ok) str(b.note, 'What is wrong', 100); run('UPDATE points SET ok=?, note=? WHERE check_=? AND n=?', b.ok ? 1 : 0, text(b.note, 100), c.id, n); const anyBad = get('SELECT 1 FROM points WHERE check_=? AND ok=0', c.id); run('UPDATE checks SET buddy=?, state=? WHERE id=?', user.id, anyBad ? 'fix' : 'unchecked', c.id) })
  const pass = (cid, b, user) => tx(() => { const c = one(cid); must(c.date === today() && c.diver !== user.id, 'Your buddy passes you, on the day', 409); must(get('SELECT COUNT(*) n FROM points WHERE check_=? AND ok=1', c.id).n === POINTS.length, 'Every point has to be good first', 409); const bar = int(b.bar, 'Cylinder pressure, bar', 0, 350); must(bar >= Number(setting('minbar')), `Under ${setting('minbar')} bar, change the cylinder`, 409); const late = gearOf(c.diver).filter((g) => g.overdue).map((g) => g.name); must(!late.length, `Service overdue: ${late.join(', ')}`, 409); run("UPDATE checks SET state='passed', buddy=?, bar=? WHERE id=?", user.id, bar, c.id); audit(user.name, 'passed a buddy check') })

  route('GET', '/api/dive', 'staff', ({ user }) => ({ today: today(), me: user.id, minbar: Number(setting('minbar')), checks: checks(), gear: gearOf(user.id) }))
  route('POST', '/api/checks', 'staff', ({ body, user }) => start(body, user))
  route('POST', '/api/checks/:id/mark', 'staff', ({ params, body, user }) => mark(params.id, body, user))
  route('POST', '/api/checks/:id/pass', 'staff', ({ params, body, user }) => pass(params.id, body, user))
  route('POST', '/api/gear', 'staff', ({ body, user }) => { const serviced = body.serviced ? day(body.serviced) : null; must(!serviced || serviced <= today(), 'Service date is in the future'); run('INSERT INTO gear VALUES(?,?,?,?,?)', id(), user.id, str(body.name, 'Item', 60), serviced, body.months ? int(body.months, 'Service every, months', 1, 120) : 0) })
  route('POST', '/api/gear/:id/serviced', 'staff', ({ params, user }) => { must(run('UPDATE gear SET serviced=? WHERE id=? AND person=?', today(), params.id, user.id).changes, 'Not found', 404) })
  route('DELETE', '/api/gear/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM gear WHERE id=? AND person=?', params.id, user.id).changes, 'Not found', 404) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['date', 'site', 'diver', 'buddy', 'result', 'bar', 'oxygen %', 'notes'], ...checks().map((c) => [c.date, c.site, c.diverName, c.buddyName ?? '', c.state, c.bar ?? '', c.mix, c.points.filter((p) => p.note).map((p) => `${p.label}: ${p.note}`).join('; ')])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'todays_buddy_checks', description: 'Buddy checks today and their state. A record, not clearance to dive.', inputSchema: object({}), run: () => checks().filter((c) => c.date === today()).map((c) => ({ diver: c.diverName, buddy: c.buddyName, site: c.site, state: c.state, service_overdue: c.overdue })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kitcheck Dive is running: http://localhost:${await build().listen()}`)
