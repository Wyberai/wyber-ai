// Ferry Crew Log: deck checks before sailing. Each vessel's checks with how
// often they are needed, a sailing that cannot leave with a due or failed
// safety item, defects that stay open until fixed, and the master's log.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS vessels(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, vessel TEXT NOT NULL REFERENCES vessels(id) ON DELETE CASCADE, label TEXT NOT NULL, hours INTEGER NOT NULL, critical INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, ok INTEGER NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sailings(id TEXT PRIMARY KEY, vessel TEXT NOT NULL REFERENCES vessels(id) ON DELETE CASCADE, at INTEGER NOT NULL, to_ TEXT NOT NULL, aboard INTEGER NOT NULL, master TEXT NOT NULL, carried TEXT NOT NULL);
`
const STARTER = [['Lifejackets counted and stowed', 12, 1], ['Liferaft secured, release in date', 24, 1], ['Ramp and chains', 6, 1], ['Bilges dry', 12, 1], ['Radio check', 12, 1], ['Deck clean, no trip hazards', 24, 0]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ferry-crew-log', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3286), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Ferry Crew Log' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['company'] })
  const items = (vid) => all('SELECT * FROM items WHERE vessel=? ORDER BY rowid', vid).map((i) => { const last = get('SELECT ok, note, who, at FROM results WHERE item=? ORDER BY at DESC, rowid DESC LIMIT 1', i.id) ?? null; const stage = !last ? 'due' : !last.ok ? 'attention' : now().getTime() - last.at > i.hours * 3600000 ? 'due' : 'passed'; return { ...i, last, stage } })
  const vessels = () => all('SELECT * FROM vessels ORDER BY name').map((v) => { const list = items(v.id); const blockers = list.filter((i) => i.critical && i.stage !== 'passed').map((i) => i.label); return { ...v, items: list, blockers, ready: list.length > 0 && !blockers.length, defects: list.filter((i) => i.stage === 'attention').length } })
  const vessel = (vid) => { const v = vessels().find((x) => x.id === vid); must(v, 'Vessel not found', 404); return v }
  const record = (iid, b, user) => { const i = get('SELECT * FROM items WHERE id=?', String(iid)); must(i, 'Check not found', 404); const okay = b.ok === true; const note = okay ? text(b.note, 200) : str(b.note, 'What is wrong', 200); run('INSERT INTO results VALUES(?,?,?,?,?,?)', id(), i.id, okay ? 1 : 0, note, user.name, now().getTime()); if (!okay) { audit(user.name, `reported a defect: ${i.label}`); emit('defect.reported', { check: i.label, note }) } }
  // Only the master (owner) sails, and never past a safety item that is due or
  // failed. Other open items are written into the sailing record.
  const sail = (vid, b, user) => tx(() => { const v = vessel(vid); must(v.items.length, 'Add the checks first', 409); must(!v.blockers.length, `Cannot sail: ${v.blockers.join(', ')}`, 409); run('INSERT INTO sailings VALUES(?,?,?,?,?,?,?)', id(), v.id, now().getTime(), str(b.to, 'Bound for', 60), int(b.aboard, 'Persons aboard', 1, 5000), user.name, v.items.filter((i) => i.stage !== 'passed').map((i) => i.label).join(', ')); audit(user.name, `sailed ${v.name}`) })

  route('GET', '/api/deck', 'staff', () => ({ company: setting('company'), vessels: vessels(), sailings: all('SELECT s.*, v.name vessel_name FROM sailings s JOIN vessels v ON v.id=s.vessel ORDER BY s.at DESC LIMIT 20'), history: all('SELECT r.ok, r.note, r.who, r.at, i.label, v.name vessel_name FROM results r JOIN items i ON i.id=r.item JOIN vessels v ON v.id=i.vessel ORDER BY r.at DESC, r.rowid DESC LIMIT 40') }))
  route('POST', '/api/vessels', 'owner', ({ body }) => tx(() => { const name = str(body.name, 'Vessel', 50); must(!get('SELECT 1 FROM vessels WHERE name=?', name), 'Already there', 409); const vid = id(); run('INSERT INTO vessels VALUES(?,?)', vid, name); for (const [label, hours, critical] of STARTER) run('INSERT INTO items VALUES(?,?,?,?,?)', id(), vid, label, hours, critical) }))
  route('POST', '/api/vessels/:id/items', 'owner', ({ params, body }) => { const v = vessel(params.id); run('INSERT INTO items VALUES(?,?,?,?,?)', id(), v.id, str(body.label, 'Check', 80), int(body.hours, 'Every how many hours', 1, 8760), body.critical ? 1 : 0) })
  route('DELETE', '/api/items/:id', 'owner', ({ params, user }) => { must(run('DELETE FROM items WHERE id=?', params.id).changes, 'Not found', 404); audit(user.name, 'removed a check') })
  route('POST', '/api/items/:id/result', 'staff', ({ params, body, user }) => record(params.id, body, user))
  route('POST', '/api/vessels/:id/sail', 'owner', ({ params, body, user }) => sail(params.id, body, user))
  route('GET', '/api/export', 'staff', () => ({ rows: [['when', 'vessel', 'check', 'result', 'note', 'by'], ...all('SELECT r.*, i.label, v.name FROM results r JOIN items i ON i.id=r.item JOIN vessels v ON v.id=i.vessel ORDER BY r.at').map((r) => [new Date(r.at).toISOString(), r.name, r.label, r.ok ? 'pass' : 'defect', r.note, r.who])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'vessel_readiness', description: 'Whether each vessel’s safety checks allow sailing, and what is holding it. The master decides.', inputSchema: object({}), run: () => vessels().map((v) => ({ vessel: v.name, ready: v.ready, holding: v.blockers, open_defects: v.items.filter((i) => i.stage === 'attention').map((i) => ({ check: i.label, note: i.last.note })) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ferry Crew Log is running: http://localhost:${await build().listen()}`)
