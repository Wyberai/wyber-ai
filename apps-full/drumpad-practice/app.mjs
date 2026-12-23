// Drumpad Practice: beats you can count. A step-sequencer of grooves played with
// synthesised drums, a tap test scored against the beat, and the tempo you can
// hold cleanly for each groove.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS grooves(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, bpm INTEGER NOT NULL, rows_ TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS takes(id TEXT PRIMARY KEY, groove TEXT NOT NULL REFERENCES grooves(id) ON DELETE CASCADE, person TEXT NOT NULL, date TEXT NOT NULL, bpm INTEGER NOT NULL, score INTEGER NOT NULL, lean INTEGER NOT NULL, at INTEGER NOT NULL);
`
export const PADS = ['kick', 'snare', 'hat']
const STARTERS = [['First rock beat', 80, ['x.......x.......', '....x.......x...', 'x.x.x.x.x.x.x.x.']], ['Four on the floor', 110, ['x...x...x...x...', '....x.......x...', '..x...x...x...x.']], ['Off-beat shuffle', 90, ['x......x..x.....', '....x.......x..x', 'x.x.x.x.x.x.x.x.']]]
// Each expected hit is matched to the nearest unused tap. Full marks within
// 35 ms, none beyond 130 ms; taps matched to nothing cost a hit each.
export function score(expected, taps) {
  const left = [...taps].sort((a, b) => a - b), used = new Set(), errors = []
  let points = 0
  for (const e of expected) {
    let best = -1
    for (let i = 0; i < left.length; i++) if (!used.has(i) && (best < 0 || Math.abs(left[i] - e) < Math.abs(left[best] - e))) best = i
    if (best < 0 || Math.abs(left[best] - e) > 130) continue
    used.add(best)
    const off = left[best] - e
    errors.push(off)
    points += Math.min(1, (130 - Math.abs(off)) / 95)
  }
  const extra = left.length - used.size
  return { score: Math.max(0, Math.round(((points - extra * 0.5) / expected.length) * 100)), hit: used.size, of: expected.length, extra, lean: errors.length ? Math.round(errors.reduce((a, b) => a + b, 0) / errors.length) : 0 }
}
// Two bars of a pad's hits, in milliseconds from the first downbeat.
export const expectedTimes = (row, bpm) => { const step = 60000 / bpm / 4; return [0, 1].flatMap((bar) => [...row].map((c, i) => (c === 'x' ? Math.round((bar * 16 + i) * step) : null)).filter((x) => x !== null)) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'drumpad-practice', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3299), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { room: 'Drumpad Practice' }); if (!get('SELECT 1 FROM grooves LIMIT 1')) for (const [n, bpm, rows] of STARTERS) run('INSERT INTO grooves VALUES(?,?,?,?)', id(), n, bpm, JSON.stringify(rows)) } })
  const { route, all, get, run, now } = app
  common(app, { editable: ['room'], onRemove: (pid) => { run('DELETE FROM takes WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const home = (pid) => { const days = new Set(all('SELECT DISTINCT date FROM takes WHERE person=?', pid).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1), streak = 0; while (days.has(d)) { streak++; d = addDays(d, -1) } return { today: today(), streak, grooves: all('SELECT * FROM grooves ORDER BY rowid').map((g) => { const clean = get('SELECT MAX(bpm) b FROM takes WHERE groove=? AND person=? AND score>=85', g.id, pid).b; return { id: g.id, name: g.name, bpm: g.bpm, rows: JSON.parse(g.rows_), clean, takes: all('SELECT date, bpm, score, lean FROM takes WHERE groove=? AND person=? ORDER BY at DESC, rowid DESC LIMIT 10', g.id, pid), stage: clean && clean >= g.bpm ? 'tight' : get('SELECT 1 FROM takes WHERE groove=? AND person=?', g.id, pid) ? 'loose' : 'new', suggested: clean ? Math.min(220, clean + 4) : Math.max(40, g.bpm - 20) } }) } }
  const groove = (gid) => { const g = get('SELECT * FROM grooves WHERE id=?', String(gid)); must(g, 'Groove not found', 404); return g }
  // The score is worked out here from the tap times, not sent by the phone.
  const take = (b, pid) => { const g = groove(b.groove); const pad = PADS.indexOf(b.pad); must(pad >= 0, 'Which pad?'); const bpm = int(b.bpm, 'Tempo', 40, 220); const times = expectedTimes(JSON.parse(g.rows_)[pad], bpm); must(times.length, 'That pad is silent in this groove'); const taps = Array.isArray(b.taps) ? b.taps.map(Number) : []; must(taps.length <= 200 && taps.every(Number.isFinite), 'Those taps make no sense'); const r = score(times, taps); run('INSERT INTO takes VALUES(?,?,?,?,?,?,?,?)', id(), g.id, pid, today(), bpm, r.score, r.lean, now().getTime()); return r }
  const save = (b) => { const name = str(b.name, 'Name', 50); must(!get('SELECT 1 FROM grooves WHERE name=?', name), 'Already there', 409); const rows = Array.isArray(b.rows) ? b.rows.map(String) : []; must(rows.length === 3 && rows.every((r) => /^[x.]{16}$/.test(r)), 'Three rows of sixteen steps'); must(rows.some((r) => r.includes('x')), 'Put some hits in'); run('INSERT INTO grooves VALUES(?,?,?,?)', id(), name, int(b.bpm, 'Tempo', 40, 220), JSON.stringify(rows)) }

  route('GET', '/api/home', 'staff', ({ user }) => home(user.id))
  route('POST', '/api/takes', 'staff', ({ body, user }) => take(body, user.id))
  route('POST', '/api/grooves', 'staff', ({ body }) => save(body))
  route('DELETE', '/api/grooves/:id', 'staff', ({ params }) => { run('DELETE FROM grooves WHERE id=?', groove(params.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'drum_progress', description: 'The owner’s clean tempo and recent scores for each groove', inputSchema: object({}), run: () => { const d = home(owner()); return { days_in_a_row: d.streak, grooves: d.grooves.map((g) => ({ groove: g.name, target_bpm: g.bpm, clean_bpm: g.clean, recent_scores: g.takes.slice(0, 5).map((t) => t.score) })) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Drumpad Practice is running: http://localhost:${await build().listen()}`)
