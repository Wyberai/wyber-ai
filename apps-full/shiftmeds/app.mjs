// Shiftmeds: ward round checklist. A round checklist per bed, identified only by
// bed number, ticked item by item with flags that must be answered before
// handover, and a signed-off record per shift. Not a medical record.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, label TEXT UNIQUE NOT NULL, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, date TEXT NOT NULL, shift TEXT NOT NULL, started TEXT NOT NULL, signed TEXT, signed_at INTEGER, UNIQUE(date, shift));
CREATE TABLE IF NOT EXISTS beds(id TEXT PRIMARY KEY, round TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE, bed TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', flag TEXT NOT NULL DEFAULT '', answer TEXT NOT NULL DEFAULT '', who TEXT NOT NULL DEFAULT '', UNIQUE(round, bed));
CREATE TABLE IF NOT EXISTS ticks(bed TEXT NOT NULL REFERENCES beds(id) ON DELETE CASCADE, label TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(bed, label));
`
const STARTER = ['Wristband checked', 'Chart reviewed', 'Observations recorded', 'Lines and dressings looked at', 'Call bell in reach']
const SHIFTS = ['early', 'late', 'night']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'shiftmeds', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3281), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { ward: 'Shiftmeds' }); if (!get('SELECT 1 FROM items LIMIT 1')) STARTER.forEach((l, n) => run('INSERT INTO items VALUES(?,?,?)', id(), l, n)) } })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['ward'] })
  const today = () => isoDay(now())
  const items = () => all('SELECT * FROM items ORDER BY n, rowid')
  // A night shift belongs to the date it started.
  const current = () => { const hr = now().getHours(); const shift = hr >= 7 && hr < 15 ? 'early' : hr >= 15 && hr < 21 ? 'late' : 'night'; const date = hr < 7 ? isoDay(new Date(now().getTime() - 86400000)) : today(); return { date, shift } }
  const view = (r) => { const labels = items().map((i) => i.label); const beds = all('SELECT * FROM beds WHERE round=?', r.id).map((b) => { const ticks = all('SELECT label, who FROM ticks WHERE bed=?', b.id); return { ...b, stage: b.state, ticks: ticks.map((t) => t.label), left: labels.filter((l) => !ticks.some((t) => t.label === l)).length, open: !!b.flag && !b.answer } }).sort((a, b) => a.bed.localeCompare(b.bed, undefined, { numeric: true })); return { ...r, beds, done: beds.filter((b) => b.state === 'checked').length, open: beds.filter((b) => b.open).length } }
  const round = () => { const c = current(); const r = get('SELECT * FROM rounds WHERE date=? AND shift=?', c.date, c.shift); return r ? view(r) : null }
  const start = (b, user) => tx(() => { const c = current(); must(!get('SELECT 1 FROM rounds WHERE date=? AND shift=?', c.date, c.shift), 'This shift already has a round', 409); const beds = [...new Set(String(b.beds ?? '').split(/[\s,]+/).filter(Boolean))]; must(beds.length >= 1 && beds.length <= 60, 'List the bed numbers'); must(beds.every((x) => /^[A-Za-z]?\d{1,3}[A-Za-z]?$/.test(x)), 'Bed numbers only, such as 4 or B12. Never names.'); const rid = id(); run('INSERT INTO rounds(id,date,shift,started) VALUES(?,?,?,?)', rid, c.date, c.shift, user.name); for (const bed of beds) run('INSERT INTO beds(id,round,bed) VALUES(?,?,?)', id(), rid, bed.toUpperCase()); const last = get('SELECT id FROM rounds WHERE id<>? AND signed IS NOT NULL ORDER BY signed_at DESC LIMIT 1', rid); if (last) for (const f of all("SELECT bed, flag FROM beds WHERE round=? AND flag<>'' AND answer=''", last.id)) run("UPDATE beds SET flag=?, state='flagged' WHERE round=? AND bed=?", f.flag, rid, f.bed) })
  const openBed = (bid) => { const b = get('SELECT b.*, r.signed FROM beds b JOIN rounds r ON r.id=b.round WHERE b.id=?', String(bid)); must(b, 'Bed not found', 404); must(!b.signed, 'That round is signed off', 409); return b }
  const settle = (bid) => { const b = get('SELECT * FROM beds WHERE id=?', bid); const left = items().filter((i) => !get('SELECT 1 FROM ticks WHERE bed=? AND label=?', bid, i.label)).length; run('UPDATE beds SET state=? WHERE id=?', b.flag && !b.answer ? 'flagged' : left ? 'pending' : 'checked', bid) }
  const tick = (bid, b, user) => tx(() => { const bed = openBed(bid); const label = str(b.label, 'Item', 80); must(items().some((i) => i.label === label), 'Not on the checklist', 404); if (!run('DELETE FROM ticks WHERE bed=? AND label=?', bed.id, label).changes) run('INSERT INTO ticks VALUES(?,?,?,?)', bed.id, label, user.name, now().getTime()); run('UPDATE beds SET who=? WHERE id=?', user.name, bed.id); settle(bed.id) })
  const flag = (bid, b, user) => tx(() => { const bed = openBed(bid); if (b.answer !== undefined) { must(bed.flag, 'Nothing flagged', 409); run('UPDATE beds SET answer=?, who=? WHERE id=?', str(b.answer, 'What was done', 150), user.name, bed.id) } else run("UPDATE beds SET flag=?, answer='', who=? WHERE id=?", str(b.flag, 'What needs attention', 150), user.name, bed.id); settle(bed.id) })
  // Handover needs every bed looked at; open flags carry to the next round only
  // when the person signing says so.
  const sign = (rid, b, user) => tx(() => { const r = get('SELECT * FROM rounds WHERE id=?', String(rid)); must(r, 'Not found', 404); must(!r.signed, 'Already signed', 409); const v = view(r); const missed = v.beds.filter((x) => x.left && !x.flag); must(!missed.length, `Not finished: bed ${missed.map((x) => x.bed).join(', ')}`, 409); must(!v.open || b.carry, `${v.open} open flag(s): answer them or hand them over`, 409); run('UPDATE rounds SET signed=?, signed_at=? WHERE id=?', user.name, now().getTime(), r.id); audit(user.name, `signed off the ${r.shift} round`) })

  route('GET', '/api/ward', 'staff', () => ({ ...current(), round: round(), items: items(), history: all('SELECT * FROM rounds WHERE signed IS NOT NULL ORDER BY signed_at DESC LIMIT 10').map(view) }))
  route('POST', '/api/rounds', 'staff', ({ body, user }) => start(body, user))
  route('POST', '/api/beds/:id/tick', 'staff', ({ params, body, user }) => tick(params.id, body, user))
  route('POST', '/api/beds/:id/flag', 'staff', ({ params, body, user }) => flag(params.id, body, user))
  route('POST', '/api/rounds/:id/sign', 'staff', ({ params, body, user }) => sign(params.id, body, user))
  route('POST', '/api/items', 'owner', ({ body }) => { const label = str(body.label, 'Item', 80); must(!get('SELECT 1 FROM items WHERE label=?', label), 'Already there', 409); run('INSERT INTO items VALUES(?,?,?)', id(), label, int(items().length, 'n', 0, 40)) })
  route('DELETE', '/api/items/:id', 'owner', ({ params }) => { must(items().length > 1, 'Keep at least one item', 409); must(run('DELETE FROM items WHERE id=?', params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'round_status', description: 'This shift’s round: beds finished, beds outstanding and open flags, by bed number only', inputSchema: object({}), run: () => { const r = round(); return r ? { shift: r.shift, checked: r.done, of: r.beds.length, outstanding: r.beds.filter((b) => b.left).map((b) => b.bed), open_flags: r.beds.filter((b) => b.open).map((b) => ({ bed: b.bed, flag: b.flag })), signed_by: r.signed } : { round: null } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Shiftmeds is running: http://localhost:${await build().listen()}`)
