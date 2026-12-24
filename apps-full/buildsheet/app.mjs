// Buildsheet: bills of materials. Parts with approval and cost, nested
// assemblies, roll-up cost, numbered releases that never change, and compare.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS parts(number TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, cost INTEGER NOT NULL DEFAULT 0, supplier TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'proposed', proposer TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(parent TEXT NOT NULL REFERENCES parts(number), child TEXT NOT NULL REFERENCES parts(number), qty INTEGER NOT NULL, ref TEXT NOT NULL DEFAULT '', PRIMARY KEY(parent, child));
CREATE TABLE IF NOT EXISTS releases(part TEXT NOT NULL, rev INTEGER NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, date TEXT NOT NULL, cost INTEGER NOT NULL, rows TEXT NOT NULL, PRIMARY KEY(part, rev));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'buildsheet', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3086), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Fernway Instruments', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const part = (n) => { const x = get('SELECT * FROM parts WHERE number=?', String(n ?? '').toUpperCase()); must(x, `Part ${n} not found`, 404); return x }
  const children = (n) => all('SELECT l.child, l.qty, l.ref, p.name, p.kind, p.cost, p.stage, p.supplier FROM lines l JOIN parts p ON p.number=l.child WHERE l.parent=? ORDER BY l.child', n)
  const uses = (n, target) => n === target || all('SELECT child FROM lines WHERE parent=?', n).some((l) => uses(l.child, target))
  // The whole tree with quantities multiplied down, then summed per bought part.
  const explode = (n, times = 1, depth = 0, out = []) => { for (const c of children(n)) { out.push({ depth, number: c.child, name: c.name, kind: c.kind, qty: c.qty, total: c.qty * times, ref: c.ref, stage: c.stage, cost: c.cost, supplier: c.supplier }); if (c.kind === 'assembly') explode(c.child, times * c.qty, depth + 1, out) } return out }
  const flat = (n) => { const m = new Map(); for (const r of explode(n)) if (r.kind !== 'assembly') { const x = m.get(r.number) ?? { number: r.number, name: r.name, qty: 0, cost: r.cost, supplier: r.supplier, stage: r.stage }; x.qty += r.total; m.set(r.number, x) } return [...m.values()].sort((a, b) => a.number.localeCompare(b.number)) }
  const rollup = (n) => flat(n).reduce((a, r) => a + r.qty * r.cost, 0)
  const releasesOf = (n) => all('SELECT part, rev, note, who, date, cost, rows FROM releases WHERE part=? ORDER BY rev DESC', n).map((r) => ({ ...r, rows: JSON.parse(r.rows) }))
  const detail = (n) => { const p = part(n); const latest = releasesOf(p.number)[0]; const current = flat(p.number); return { ...p, lines: children(p.number), tree: explode(p.number), flat: current, rollup: p.kind === 'assembly' ? rollup(p.number) : p.cost, releases: releasesOf(p.number), drift: latest ? diff(latest.rows, current) : [], usedIn: all('SELECT parent FROM lines WHERE child=?', p.number).map((x) => x.parent) } }
  const diff = (before, after) => { const a = new Map(before.map((r) => [r.number, r])), b = new Map(after.map((r) => [r.number, r])); return [...new Set([...a.keys(), ...b.keys()])].sort().flatMap((n) => { const x = a.get(n), y = b.get(n); if (!x) return [{ number: n, change: 'added', from: 0, to: y.qty }]; if (!y) return [{ number: n, change: 'removed', from: x.qty, to: 0 }]; if (x.qty !== y.qty) return [{ number: n, change: 'quantity', from: x.qty, to: y.qty }]; if (x.cost !== y.cost) return [{ number: n, change: 'cost', from: x.cost, to: y.cost }]; return [] }) }

  const propose = (b, user) => { const number = str(b.number, 'Part number', 30).toUpperCase(); must(/^[A-Z0-9-]+$/.test(number), 'Letters, numbers and dashes only'); must(!get('SELECT 1 FROM parts WHERE number=?', number), 'That number is taken', 409); must(['part', 'assembly'].includes(b.kind), 'Part or assembly'); run('INSERT INTO parts(number,name,kind,cost,supplier,proposer) VALUES(?,?,?,?,?,?)', number, str(b.name, 'Name', 120), b.kind, b.kind === 'assembly' ? 0 : int(b.cost ?? 0, 'Cost', 0, 1e9), text(b.supplier, 120), user.name) }
  const approve = (n, user) => { const p = part(n); must(p.stage === 'proposed', 'Not waiting for approval', 409); must(p.proposer !== user.name || user.role === 'owner', 'Someone else must approve it', 403); run("UPDATE parts SET stage='approved' WHERE number=?", p.number); audit(user.name, `approved ${p.number}`) }
  const setLine = (n, b) => tx(() => { const p = part(n); must(p.kind === 'assembly', 'Only assemblies have a bill'); const c = part(b.child); const qty = int(b.qty, 'Quantity', 0, 100000); if (!qty) return run('DELETE FROM lines WHERE parent=? AND child=?', p.number, c.number); must(c.stage !== 'obsolete', `${c.number} is obsolete`, 409); must(!uses(c.number, p.number), 'That would make the assembly contain itself', 409); run('INSERT INTO lines VALUES(?,?,?,?) ON CONFLICT(parent,child) DO UPDATE SET qty=excluded.qty, ref=excluded.ref', p.number, c.number, qty, text(b.ref, 200)) })
  // A release is a frozen copy; every part in it must be approved.
  const release = (n, note, user) => tx(() => { const p = part(n); must(p.kind === 'assembly', 'Release an assembly'); const rows = flat(p.number); must(rows.length, 'The bill is empty', 409); const bad = explode(p.number).filter((r) => r.stage !== 'approved' && r.kind !== 'assembly'); must(!bad.length, `Not approved: ${[...new Set(bad.map((r) => r.number))].join(', ')}`, 409); const rev = (get('SELECT MAX(rev) n FROM releases WHERE part=?', p.number).n ?? 0) + 1; run('INSERT INTO releases VALUES(?,?,?,?,?,?,?)', p.number, rev, str(note, 'What changed', 300), user.name, today(), rollup(p.number), JSON.stringify(rows)); run("UPDATE parts SET stage='released' WHERE number=?", p.number); audit(user.name, `released ${p.number} rev ${rev}`); emit('bom.released', { part: p.number, rev }); return { rev } })
  const setCost = (n, b, user) => { const p = part(n); must(p.kind === 'part', 'Assembly cost is rolled up'); run('UPDATE parts SET cost=?, supplier=? WHERE number=?', int(b.cost, 'Cost', 0, 1e9), text(b.supplier, 120), p.number); audit(user.name, `changed cost of ${p.number}`) }
  const retire = (n, user) => { const p = part(n); run("UPDATE parts SET stage='obsolete' WHERE number=?", p.number); audit(user.name, `obsoleted ${p.number}`); return { usedIn: all('SELECT parent FROM lines WHERE child=?', p.number).map((x) => x.parent) } }

  route('GET', '/api/parts', 'staff', () => ({ currency: setting('currency'), parts: all('SELECT p.*, (SELECT MAX(rev) FROM releases r WHERE r.part=p.number) rev FROM parts p ORDER BY kind, number') }))
  route('GET', '/api/parts/:number', 'staff', ({ params }) => detail(params.number))
  route('POST', '/api/parts', 'staff', ({ body, user }) => propose(body, user))
  route('POST', '/api/parts/:number/approve', 'staff', ({ params, user }) => approve(params.number, user))
  route('POST', '/api/parts/:number/line', 'staff', ({ params, body }) => { setLine(params.number, body) })
  route('POST', '/api/parts/:number/cost', 'owner', ({ params, body, user }) => setCost(params.number, body, user))
  route('POST', '/api/parts/:number/release', 'owner', ({ params, body, user }) => release(params.number, body.note, user))
  route('POST', '/api/parts/:number/obsolete', 'owner', ({ params, user }) => retire(params.number, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'bill_of_materials', description: 'Flattened bill and rolled-up cost (cents) for an assembly', inputSchema: object({ number: s }, ['number']), run: (a) => { const p = part(a.number); return { number: p.number, rollup: rollup(p.number), rows: flat(p.number) } } },
    { name: 'drift', description: 'Assemblies that have changed since their last release', inputSchema: object({}), run: () => all('SELECT DISTINCT part FROM releases').map((r) => ({ part: r.part, changes: diff(releasesOf(r.part)[0].rows, flat(r.part)) })).filter((x) => x.changes.length) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Buildsheet is running: http://localhost:${await build().listen()}`)
