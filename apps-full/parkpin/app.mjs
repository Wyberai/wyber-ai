// Parkpin: remember where you left it. Pin the place with level, bay and a
// photo-free note, know when the ticket runs out, find it again on a map link,
// share it, and see what parking has cost.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS vehicles(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, plate TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, vehicle TEXT NOT NULL REFERENCES vehicles(id), place TEXT NOT NULL, level TEXT NOT NULL, note TEXT NOT NULL, lat REAL, lng REAL, at INTEGER NOT NULL, until INTEGER, cost INTEGER NOT NULL DEFAULT 0, who TEXT NOT NULL, collected INTEGER);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'parkpin', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3222), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { home: 'Parkpin', currency: 'USD', warnMinutes: '15' }); if (!all('SELECT 1 FROM vehicles').length) run('INSERT INTO vehicles VALUES(?,?,?)', id(), 'My car', '') } })
  const { route, all, get, run, tx, emit, now, limit } = app
  const { setting } = common(app, { editable: ['home', 'currency', 'warnMinutes'] })
  const nowMs = () => now().getTime()
  const coord = (v, max) => { if (v == null || v === '') return null; const n = Number(v); must(Number.isFinite(n) && Math.abs(n) <= max, 'Bad position'); return n }
  const view = (s) => { const left = s.until == null ? null : Math.ceil((s.until - nowMs()) / 60000); return { ...s, vehicle_name: get('SELECT name FROM vehicles WHERE id=?', s.vehicle).name, left, stage: s.collected ? 'collected' : left !== null && left <= Number(setting('warnMinutes')) ? 'expiring' : 'parked', map: s.lat == null ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(s.place)}` : `https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=19/${s.lat}/${s.lng}` } }
  const vehicles = () => all('SELECT * FROM vehicles ORDER BY rowid')
  const parked = () => all('SELECT * FROM spots WHERE collected IS NULL ORDER BY at DESC').map(view)
  const spot = (sid) => { const s = get('SELECT * FROM spots WHERE id=? AND collected IS NULL', String(sid)); must(s, 'Not parked there', 404); return s }
  // Parking a vehicle again closes off wherever it was before.
  const park = (b, who) => tx(() => { const v = get('SELECT * FROM vehicles WHERE id=?', String(b.vehicle)); must(v, 'Which vehicle?', 404); const lat = coord(b.lat, 90), lng = coord(b.lng, 180); run('UPDATE spots SET collected=? WHERE vehicle=? AND collected IS NULL', nowMs(), v.id); const mins = b.minutes ? int(b.minutes, 'Ticket minutes', 1, 20160) : null; run('INSERT INTO spots(id,token,vehicle,place,level,note,lat,lng,at,until,cost,who) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), v.id, str(b.place, 'Where', 80), text(b.level, 40), text(b.note, 200), lat, lat == null || lng == null ? null : lng, nowMs(), mins ? nowMs() + mins * 60000 : null, int(b.cost || 0, 'Cost', 0, 1e8), who) })
  const extend = (sid, b) => tx(() => { const s = spot(sid); const mins = int(b.minutes, 'Minutes', 1, 1440); run('UPDATE spots SET until=?, cost=cost+? WHERE id=?', Math.max(nowMs(), s.until ?? nowMs()) + mins * 60000, int(b.cost || 0, 'Cost', 0, 1e8), s.id) })
  const collect = (sid) => { const s = spot(sid); run('UPDATE spots SET collected=? WHERE id=?', nowMs(), s.id); emit('spot.collected', { place: s.place }) }
  const month = () => { const from = new Date(isoDay(now()).slice(0, 8) + '01T00:00:00').getTime(); return { spent: get('SELECT COALESCE(SUM(cost),0) n FROM spots WHERE at>=?', from).n, times: get('SELECT COUNT(*) n FROM spots WHERE at>=?', from).n, favourites: all('SELECT place name, COUNT(*) value FROM spots GROUP BY lower(place) ORDER BY 2 DESC LIMIT 5') } }

  route('GET', '/api/garage', 'staff', () => ({ currency: setting('currency'), warnMinutes: Number(setting('warnMinutes')), vehicles: vehicles(), parked: parked(), past: all('SELECT * FROM spots WHERE collected IS NOT NULL ORDER BY at DESC LIMIT 20').map(view), month: month() }))
  route('POST', '/api/vehicles', 'staff', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM vehicles WHERE name=?', name), 'Already there', 409); run('INSERT INTO vehicles VALUES(?,?,?)', id(), name, text(body.plate, 16).toUpperCase()) })
  route('POST', '/api/spots', 'staff', ({ body, user }) => park(body, user.name))
  route('POST', '/api/spots/:id/extend', 'staff', ({ params, body }) => extend(params.id, body))
  route('POST', '/api/spots/:id/collect', 'staff', ({ params }) => collect(params.id))
  route('GET', '/api/public/spot/:token', 'anyone', ({ params, req }) => { limit('pin:' + req.socket.remoteAddress, 60); const s = get('SELECT * FROM spots WHERE token=?', params.token); must(s && !s.collected, 'That car has been collected', 404); const { vehicle_name, place, level, note, left, map, stage } = view(s); return { vehicle_name, place, level, note, left, map, stage } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'where_is_it_parked', description: 'Where each vehicle is parked and ticket minutes left', inputSchema: object({}), run: () => parked().map(({ vehicle_name, place, level, note, left, map }) => ({ vehicle: vehicle_name, place, level, note, minutes_left: left, map })) },
    { name: 'park_vehicle', description: 'Record where the first vehicle has been parked', inputSchema: object({ place: { type: 'string' }, level: { type: 'string' }, minutes: { type: 'integer' } }, ['place']), run: (a) => { park({ ...a, vehicle: vehicles()[0].id }, 'assistant'); return { parked: a.place } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Parkpin is running: http://localhost:${await build().listen()}`)
