// Handover Van: vehicle walkaround before driving. A check per van with mileage
// and damage marked on a diagram, defects that follow the vehicle to the next
// driver, a van held off the road until a serious one is fixed.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS vans(id TEXT PRIMARY KEY, reg TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS walks(id TEXT PRIMARY KEY, van TEXT NOT NULL REFERENCES vans(id) ON DELETE CASCADE, date TEXT NOT NULL, at INTEGER NOT NULL, miles INTEGER NOT NULL, fuel INTEGER NOT NULL, state TEXT NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS defects(id TEXT PRIMARY KEY, van TEXT NOT NULL REFERENCES vans(id) ON DELETE CASCADE, walk TEXT, area TEXT NOT NULL, what TEXT NOT NULL, serious INTEGER NOT NULL, photo TEXT NOT NULL DEFAULT '', found TEXT NOT NULL, by_ TEXT NOT NULL, fixed TEXT, fix TEXT NOT NULL DEFAULT '');
`
const CHECKS = ['Tyres and wheels', 'Lights and indicators', 'Mirrors and glass', 'Brakes feel right', 'Load secured, doors shut', 'Fluids and leaks']
const AREAS = ['front', 'driver side', 'passenger side', 'rear', 'roof', 'cab', 'load bay', 'mechanical']
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'handover-van', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 600_000, port: options.port ?? Number(process.env.PORT || 3292), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Handover Van' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['firm'] })
  const today = () => isoDay(now())
  const vans = () => all('SELECT * FROM vans ORDER BY reg').map((v) => { const last = get('SELECT * FROM walks WHERE van=? ORDER BY at DESC, rowid DESC LIMIT 1', v.id) ?? null; const open = all('SELECT * FROM defects WHERE van=? AND fixed IS NULL ORDER BY serious DESC, found', v.id); const off = open.some((d) => d.serious); return { ...v, last, open, off, stage: off ? 'defect' : last?.date === today() ? 'OK' : 'unchecked' } })
  const van = (vid) => { const v = vans().find((x) => x.id === vid); must(v, 'Vehicle not found', 404); return v }
  // Every item has to be answered; anything not right needs words.
  const walk = (b, user) => tx(() => { const v = van(String(b.van)); const miles = int(b.miles, 'Mileage', 0, 3_000_000); must(!v.last || miles >= v.last.miles, `Mileage was already ${v.last?.miles}`); const answers = b.answers && typeof b.answers === 'object' ? b.answers : {}; must(CHECKS.every((c) => typeof answers[c] === 'boolean'), 'Answer every check'); const found = Array.isArray(b.defects) ? b.defects.slice(0, 10) : []; const bad = CHECKS.filter((c) => !answers[c]); must(bad.every((c) => found.some((d) => d.check === c)), `Say what is wrong with: ${bad.join(', ')}`); const wid = id(); for (const d of found) { must(AREAS.includes(d.area), 'Where is it?'); run('INSERT INTO defects(id,van,walk,area,what,serious,photo,found,by_) VALUES(?,?,?,?,?,?,?,?,?)', id(), v.id, wid, d.area, str(d.what, 'What is wrong', 200), d.serious ? 1 : 0, picture(d.photo), today(), user.name); if (d.serious) emit('van.off_road', { reg: v.reg, what: String(d.what).slice(0, 200) }) } const held = found.some((d) => d.serious) || v.off; run('INSERT INTO walks VALUES(?,?,?,?,?,?,?,?)', wid, v.id, today(), now().getTime(), miles, int(b.fuel, 'Fuel, eighths', 0, 8), held ? 'held' : 'clear', user.name); return { drive: !held } })

  route('GET', '/api/yard', 'staff', () => ({ today: today(), checks: CHECKS, areas: AREAS, vans: vans(), walks: all('SELECT w.*, v.reg FROM walks w JOIN vans v ON v.id=w.van ORDER BY w.at DESC, w.rowid DESC LIMIT 30') }))
  route('POST', '/api/vans', 'owner', ({ body }) => { const reg = str(body.reg, 'Registration', 12).toUpperCase().replace(/\s+/g, ' '); must(!get('SELECT 1 FROM vans WHERE reg=?', reg), 'Already there', 409); run('INSERT INTO vans VALUES(?,?,?)', id(), reg, text(body.name, 40)) })
  route('DELETE', '/api/vans/:id', 'owner', ({ params }) => { run('DELETE FROM vans WHERE id=?', van(params.id).id) })
  route('POST', '/api/walks', 'staff', ({ body, user }) => walk(body, user))
  route('POST', '/api/defects/:id/fix', 'owner', ({ params, body, user }) => { must(run('UPDATE defects SET fixed=?, fix=? WHERE id=? AND fixed IS NULL', today(), str(body.fix, 'What was done', 200), params.id).changes, 'Not open', 409); audit(user.name, 'closed a defect') })
  route('GET', '/api/export', 'staff', () => ({ rows: [['found', 'vehicle', 'area', 'defect', 'serious', 'by', 'fixed', 'action'], ...all('SELECT d.*, v.reg FROM defects d JOIN vans v ON v.id=d.van ORDER BY d.found, d.rowid').map((d) => [d.found, d.reg, d.area, d.what, d.serious ? 'yes' : '', d.by_, d.fixed ?? '', d.fix])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'fleet_status', description: 'Which vehicles are held off the road, open defects and today’s walkarounds', inputSchema: object({}), run: () => vans().map((v) => ({ reg: v.reg, held: v.off, checked_today: v.last?.date === today(), open_defects: v.open.map((d) => ({ what: d.what, area: d.area, serious: !!d.serious, since: d.found })) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Handover Van is running: http://localhost:${await build().listen()}`)
