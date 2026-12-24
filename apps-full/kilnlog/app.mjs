// Kilnlog: a shared kiln. Firing schedules as ramps and holds, shelf space booked
// by members, logged temperatures against the plan, safe unload and billing.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS programmes(id TEXT PRIMARY KEY, name TEXT NOT NULL, segments TEXT NOT NULL, rate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS firings(n INTEGER PRIMARY KEY AUTOINCREMENT, programme_id TEXT NOT NULL REFERENCES programmes(id), date TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'loading', started INTEGER, unloaded INTEGER, peak INTEGER, notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, firing INTEGER NOT NULL REFERENCES firings(n), member_id TEXT NOT NULL REFERENCES members(id), what TEXT NOT NULL, shelf INTEGER NOT NULL, cost INTEGER NOT NULL, result TEXT NOT NULL DEFAULT '', billed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS readings(id TEXT PRIMARY KEY, firing INTEGER NOT NULL REFERENCES firings(n), minute INTEGER NOT NULL, temp INTEGER NOT NULL, who TEXT NOT NULL);
`
// A segment climbs (or falls) at rate °C an hour to a target, then holds.
export function curve(segments, start = 20) {
  const points = [[0, start]]
  let t = 0, at = start
  for (const s of segments) {
    t += Math.round(Math.abs(s.to - at) / s.rate * 60); at = s.to; points.push([t, at])
    if (s.hold) { t += s.hold; points.push([t, at]) }
  }
  return points
}
export const planned = (points, minute) => {
  for (let i = 1; i < points.length; i++) { const [a, x] = points[i - 1], [b, y] = points[i]; if (minute <= b) return Math.round(b === a ? y : x + (y - x) * (minute - a) / (b - a)) }
  return points.at(-1)[1]
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kilnlog', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3061), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { studio: 'Ember Pottery Studio', currency: 'USD', shelves: '4', perShelf: '12', safeTemp: '100' })
      if (process.env.SAMPLE !== 'off') for (const [pid, name, segs, rate] of [['bisque', 'Bisque cone 04', [{ rate: 80, to: 600, hold: 0 }, { rate: 150, to: 1060, hold: 10 }], 150], ['glaze', 'Glaze cone 6', [{ rate: 100, to: 600, hold: 0 }, { rate: 180, to: 1150, hold: 0 }, { rate: 60, to: 1222, hold: 15 }], 250]]) run('INSERT OR IGNORE INTO programmes VALUES(?,?,?,?)', pid, name, JSON.stringify(segs), rate)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['studio', 'currency', 'shelves', 'perShelf', 'safeTemp'] })
  const today = () => isoDay(now())

  const programme = (p) => { const x = get('SELECT * FROM programmes WHERE id=?', String(p)); must(x, 'Choose a programme'); const segments = JSON.parse(x.segments); return { ...x, segments, curve: curve(segments) } }
  const firing = (n) => { const x = get('SELECT * FROM firings WHERE n=?', Number(n)); must(x, 'Firing not found', 404); return x }
  const elapsed = (f) => (f.started ? Math.round(((f.unloaded ?? now().getTime()) - f.started) / 60000) : 0)
  const shape = (f) => { const p = programme(f.programme_id); const last = get('SELECT * FROM readings WHERE firing=? ORDER BY minute DESC, rowid DESC', f.n); return { ...f, programme: p.name, curve: p.curve, minutes: elapsed(f), pieces: get('SELECT COUNT(*) n FROM pieces WHERE firing=?', f.n).n, last: last ? { temp: last.temp, minute: last.minute, off: last.temp - planned(p.curve, last.minute) } : null } }
  const firings = () => all("SELECT * FROM firings ORDER BY stage='unloaded', date, n DESC LIMIT 60").map(shape)
  const full = (n) => { const f = firing(n); return { ...shape(f), items: all('SELECT x.*, m.name member FROM pieces x JOIN members m ON m.id=x.member_id WHERE firing=? ORDER BY shelf, x.rowid', f.n), readings: all('SELECT minute, temp, who FROM readings WHERE firing=? ORDER BY minute, rowid', f.n) } }

  // Each shelf has so many units; a piece takes some of them and is priced by units.
  const load = (n, b) => tx(() => {
    const f = firing(n)
    must(f.stage === 'loading', 'The kiln is closed', 409)
    const shelf = int(b.shelf, 'Shelf', 1, Number(setting('shelves'))), units = int(b.units, 'Size', 1, Number(setting('perShelf')))
    const used = get('SELECT COALESCE(SUM(cost/?),0) n FROM pieces WHERE firing=? AND shelf=?', programme(f.programme_id).rate, f.n, shelf).n
    must(used + units <= Number(setting('perShelf')), `Only ${Number(setting('perShelf')) - used} units left on shelf ${shelf}`, 409)
    must(get('SELECT 1 FROM members WHERE id=?', String(b.memberId)), 'Choose a member')
    run('INSERT INTO pieces(id,firing,member_id,what,shelf,cost) VALUES(?,?,?,?,?,?)', id(), f.n, b.memberId, str(b.what, 'Piece', 120), shelf, units * programme(f.programme_id).rate)
  })
  const start = (n, user) => tx(() => { const f = firing(n); must(f.stage === 'loading', 'Already started', 409); must(get('SELECT 1 FROM pieces WHERE firing=?', f.n), 'The kiln is empty', 409); must(!get("SELECT 1 FROM firings WHERE stage IN ('firing','cooling')"), 'The kiln is still in use', 409); run("UPDATE firings SET stage='firing', started=? WHERE n=?", now().getTime(), f.n); audit(user.name, `lit firing ${f.n}`); emit('firing.started', { firing: f.n }) })
  const read = (n, temp, user) => tx(() => { const f = firing(n); must(['firing', 'cooling'].includes(f.stage), 'Not firing', 409); const t = int(temp, 'Temperature', 0, 1400); run('INSERT INTO readings VALUES(?,?,?,?,?)', id(), f.n, elapsed(f), t, user.name); run('UPDATE firings SET peak=MAX(COALESCE(peak,0),?) WHERE n=?', t, f.n) })
  const cool = (n) => { const f = firing(n); must(f.stage === 'firing', 'Not firing', 409); run("UPDATE firings SET stage='cooling' WHERE n=?", f.n) }
  // Opening a hot kiln cracks work and burns people: a low reading is required.
  const unload = (n, b, user) => tx(() => {
    const f = firing(n)
    must(f.stage === 'cooling', 'Switch to cooling first', 409)
    const last = get('SELECT temp FROM readings WHERE firing=? ORDER BY minute DESC, rowid DESC', f.n)
    must(last && last.temp <= Number(setting('safeTemp')), `Log a reading of ${setting('safeTemp')}°C or less before opening`, 409)
    run("UPDATE firings SET stage='unloaded', unloaded=?, notes=? WHERE n=?", now().getTime(), text(b.notes, 1000), f.n)
    audit(user.name, `unloaded firing ${f.n}`)
    emit('firing.unloaded', { firing: f.n })
  })
  const members = () => all('SELECT m.*, COALESCE(SUM(CASE WHEN p.billed=0 AND f.stage=\'unloaded\' THEN p.cost END),0) owing FROM members m LEFT JOIN pieces p ON p.member_id=m.id LEFT JOIN firings f ON f.n=p.firing GROUP BY m.id ORDER BY m.name')

  route('GET', '/api/firings', 'staff', () => ({ firings: firings(), programmes: all('SELECT id FROM programmes ORDER BY name').map((p) => programme(p.id)), shelves: Number(setting('shelves')), perShelf: Number(setting('perShelf')), today: today() }))
  route('GET', '/api/firings/:n', 'staff', ({ params }) => full(params.n))
  route('POST', '/api/firings', 'staff', ({ body }) => { const d = day(body.date); must(d >= today(), 'Choose a date from today'); return { number: Number(run('INSERT INTO firings(programme_id,date) VALUES(?,?)', programme(body.programmeId).id, d).lastInsertRowid) } })
  route('POST', '/api/firings/:n/pieces', 'staff', ({ params, body }) => load(params.n, body))
  route('POST', '/api/firings/:n/start', 'staff', ({ params, user }) => start(params.n, user))
  route('POST', '/api/firings/:n/reading', 'staff', ({ params, body, user }) => read(params.n, body.temp, user))
  route('POST', '/api/firings/:n/cool', 'staff', ({ params }) => cool(params.n))
  route('POST', '/api/firings/:n/unload', 'staff', ({ params, body, user }) => unload(params.n, body, user))
  route('POST', '/api/pieces/:id/result', 'staff', ({ params, body }) => { const r = run('UPDATE pieces SET result=? WHERE id=?', text(body.result, 200), params.id); must(r.changes, 'Piece not found', 404) })
  route('POST', '/api/programmes', 'owner', ({ body }) => {
    const segments = (Array.isArray(body.segments) ? body.segments : String(body.segments ?? '').split(';').filter((x) => x.trim()).map((x) => { const [rate, to, hold] = x.split(',').map(Number); return { rate, to, hold: hold || 0 } }))
    must(segments.length, 'Add at least one segment')
    const clean = segments.map((s) => ({ rate: int(s.rate, 'Rate', 5, 600), to: int(s.to, 'Target', 20, 1350), hold: int(s.hold ?? 0, 'Hold minutes', 0, 1440) }))
    run('INSERT INTO programmes VALUES(?,?,?,?)', id(), str(body.name, 'Name', 80), JSON.stringify(clean), int(body.rate, 'Price per unit', 0, 1e7))
  })
  route('GET', '/api/members', 'staff', members)
  route('POST', '/api/members', 'staff', ({ body }) => { run('INSERT INTO members VALUES(?,?,?)', id(), id() + id(), str(body.name, 'Name', 80)) })
  route('POST', '/api/members/:id/settle', 'owner', ({ params, user }) => tx(() => { const r = run("UPDATE pieces SET billed=1 WHERE member_id=? AND billed=0 AND firing IN (SELECT n FROM firings WHERE stage='unloaded')", params.id); must(r.changes, 'Nothing owing', 409); audit(user.name, 'settled a member’s account') }))

  route('GET', '/api/public/member/:token', 'anyone', ({ params, req }) => {
    limit('member:' + req.socket.remoteAddress, 60)
    const m = get('SELECT * FROM members WHERE token=?', params.token)
    must(m, 'That link does not work', 404)
    return { studio: setting('studio'), currency: setting('currency'), name: m.name, pieces: all('SELECT p.what, p.cost, p.result, p.billed, f.date, f.stage, g.name programme FROM pieces p JOIN firings f ON f.n=p.firing JOIN programmes g ON g.id=f.programme_id WHERE member_id=? ORDER BY f.date DESC LIMIT 50', m.id) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'firings', description: 'Firings with stage, latest temperature and how far it is from plan', inputSchema: object({}), run: () => firings().map(({ curve: c, ...f }) => f) },
    { name: 'firing', description: 'One firing with its pieces and temperature log', inputSchema: object({ number: { type: 'integer' } }, ['number']), run: (a) => full(a.number) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kilnlog is running: http://localhost:${await build().listen()}`)
