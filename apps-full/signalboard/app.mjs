// Signalboard: a public status page. Components, incidents with a written update
// at every step, honest 90 day history worked out from the incidents, and
// subscribers who confirm by link.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS components(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, seq INTEGER NOT NULL, since TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incidents(id TEXT PRIMARY KEY, title TEXT NOT NULL, impact TEXT NOT NULL, components TEXT NOT NULL, state TEXT NOT NULL, opened INTEGER NOT NULL, closed INTEGER, cause TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS updates(incident TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subscribers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0);
`
export const STATES = ['investigating', 'identified', 'monitoring', 'resolved']
export const IMPACTS = ['degraded', 'partial outage', 'major outage', 'maintenance']
const RANK = { operational: 0, maintenance: 1, degraded: 2, 'partial outage': 3, 'major outage': 4 }
const DAY = 864e5
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'signalboard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3090), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { service: 'Northwind Cloud' }); if (process.env.SAMPLE !== 'off') ['Website', 'API', 'Dashboard', 'Email delivery'].forEach((n, i) => run('INSERT OR IGNORE INTO components VALUES(?,?,?,?)', id(), n, i, isoDay(options.now ? options.now() : new Date()))) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['service'] })
  const today = () => isoDay(now())

  const components = () => all('SELECT * FROM components ORDER BY seq')
  const incident = (i) => { const x = get('SELECT * FROM incidents WHERE id=?', String(i)); must(x, 'Incident not found', 404); return x }
  const shape = (i) => ({ ...i, components: JSON.parse(i.components), names: JSON.parse(i.components).map((c) => get('SELECT name FROM components WHERE id=?', c)?.name).filter(Boolean), updates: all('SELECT state, body, who, at FROM updates WHERE incident=? ORDER BY at DESC, rowid DESC', i.id) })
  const open = () => all("SELECT * FROM incidents WHERE state<>'resolved' ORDER BY opened DESC").map(shape)
  const statusOf = (cid, active = open()) => active.filter((i) => i.components.includes(cid)).reduce((worst, i) => (RANK[i.impact] > RANK[worst] ? i.impact : worst), 'operational')
  // Uptime counts partial and major outage time; maintenance and slowness do not.
  const history = (c, list) => {
    const t = now().getTime(), start = Math.max(t - 90 * DAY, new Date(c.since + 'T00:00:00').getTime())
    const spans = list.filter((i) => i.components.includes(c.id))
    const days = Array.from({ length: 90 }, (_, n) => { const date = addDays(today(), n - 89); const from = new Date(date + 'T00:00:00').getTime(); if (date < c.since) return { date, worst: 'none' }; return { date, worst: spans.reduce((w, i) => (i.opened < from + DAY && (i.closed ?? t) >= from && RANK[i.impact] > RANK[w] ? i.impact : w), 'operational') } })
    const down = spans.filter((i) => i.impact.includes('outage')).map((i) => [Math.max(i.opened, start), Math.min(i.closed ?? t, t)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])
    let total = 0, end = 0
    for (const [a, b] of down) { total += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b) }
    return { days, uptime: t > start ? Math.floor((1 - total / (t - start)) * 10000) / 100 : 100 }
  }
  const board = () => { const list = all('SELECT * FROM incidents WHERE closed IS NULL OR closed>?', now().getTime() - 90 * DAY).map(shape); const active = open(); const parts = components().map((c) => ({ id: c.id, name: c.name, status: statusOf(c.id, active), ...history(c, list) })); return { service: setting('service'), overall: parts.reduce((w, p) => (RANK[p.status] > RANK[w] ? p.status : w), 'operational'), components: parts, active, past: list.filter((i) => i.state === 'resolved').sort((a, b) => b.opened - a.opened) } }

  const tell = (i, body) => { for (const s of all('SELECT * FROM subscribers WHERE confirmed=1')) notify(s.email, `${setting('service')}: ${i.title} (${i.state})`, `${body}\n\nUnsubscribe: /?unsubscribe=${s.token}`) }
  const post = (i, state, body, user) => { run('INSERT INTO updates VALUES(?,?,?,?,?)', i.id, state, body, user.name, now().getTime()); tell({ ...i, state }, body); audit(user.name, `${i.title}: ${state}`); emit('incident.updated', { title: i.title, state, impact: i.impact }) }
  const declare = (b, user) => tx(() => {
    must(IMPACTS.includes(b.impact), 'Choose the impact')
    const ids = [...new Set(Array.isArray(b.components) ? b.components.map(String) : [])]
    must(ids.length && ids.every((c) => get('SELECT 1 FROM components WHERE id=?', c)), 'Choose what is affected')
    const i = { id: id(), title: str(b.title, 'Title', 160), impact: b.impact }
    run("INSERT INTO incidents(id,title,impact,components,state,opened) VALUES(?,?,?,?,'investigating',?)", i.id, i.title, i.impact, JSON.stringify(ids), now().getTime())
    post(i, 'investigating', str(b.body, 'What people are seeing', 2000), user)
    return { id: i.id }
  })
  // Every step needs words; steps can go back to investigating but a closed one stays closed.
  const update = (iid, b, user) => tx(() => {
    const i = incident(iid); must(i.state !== 'resolved', 'It is resolved: open a new incident', 409)
    must(STATES.includes(b.state), 'Choose the state')
    const impact = b.impact ? (must(IMPACTS.includes(b.impact), 'Choose the impact'), b.impact) : i.impact
    const body = str(b.body, 'Update', 2000)
    run('UPDATE incidents SET state=?, impact=?, closed=?, cause=? WHERE id=?', b.state, impact, b.state === 'resolved' ? now().getTime() : null, b.state === 'resolved' ? str(b.cause, 'What caused it', 2000) : i.cause, i.id)
    post({ ...i, impact }, b.state, body, user)
  })
  const stale = () => open().filter((i) => now().getTime() - i.updates[0].at > 60 * 60000).map((i) => ({ id: i.id, title: i.title }))

  route('GET', '/api/board', 'staff', () => ({ ...board(), states: STATES, impacts: IMPACTS, stale: stale().map((s) => s.id), subscribers: get('SELECT COUNT(*) n FROM subscribers WHERE confirmed=1').n }))
  route('POST', '/api/incidents', 'staff', ({ body, user }) => declare(body, user))
  route('POST', '/api/incidents/:id/update', 'staff', ({ params, body, user }) => update(params.id, body, user))
  route('POST', '/api/components', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM components WHERE name=?', name), 'Already listed', 409); run('INSERT INTO components VALUES(?,?,?,?)', id(), name, get('SELECT COALESCE(MAX(seq),0)+1 n FROM components').n, today()) })

  route('GET', '/api/public/status', 'anyone', () => { const b = board(); const hide = (i) => ({ ...i, updates: i.updates.map(({ who, ...u }) => u) }); return { ...b, active: b.active.map(hide), past: b.past.map(hide) } })
  route('POST', '/api/public/subscribe', 'anyone', ({ body, req }) => { limit('sub:' + req.socket.remoteAddress, 5); const to = email(body.email); const s = get('SELECT * FROM subscribers WHERE email=?', to); if (!s?.confirmed) { const token = s?.token ?? id() + id(); if (!s) run('INSERT INTO subscribers(id,token,email) VALUES(?,?,?)', id(), token, to); notify(to, 'Confirm your status updates', `/?confirm=${token}`) } return { ok: true } })
  route('POST', '/api/public/confirm/:token', 'anyone', ({ params }) => { const r = run('UPDATE subscribers SET confirmed=1 WHERE token=?', params.token); must(r.changes, 'That link does not work', 404); return { ok: true } })
  route('POST', '/api/public/unsubscribe/:token', 'anyone', ({ params }) => { run('DELETE FROM subscribers WHERE token=?', params.token); return { ok: true } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'status', description: 'Current status, uptime and open incidents', inputSchema: object({}), run: () => { const b = board(); return { overall: b.overall, components: b.components.map((c) => ({ name: c.name, status: c.status, uptime90: c.uptime })), open: b.active.map((i) => ({ title: i.title, state: i.state, latest: i.updates[0].body })) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Signalboard is running: http://localhost:${await build().listen()}`)
