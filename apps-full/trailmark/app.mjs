// Trailmark: walks worth repeating. A wishlist of walks, one planned for a date
// with a kit list, walked with time and weather, a route recorded from the
// phone's location if wanted, and a link to share a walk with a friend.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS walks(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, area TEXT NOT NULL, metres INTEGER NOT NULL, climb INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', planned TEXT, share TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS outings(id TEXT PRIMARY KEY, walk TEXT NOT NULL REFERENCES walks(id), person TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, weather TEXT NOT NULL, stars INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', track TEXT NOT NULL DEFAULT '[]');
`
// Naismith's rule: 5 km an hour, plus an hour for every 600 m climbed.
export const estimate = (metres, climb) => Math.round((metres / 5000) * 60 + (climb / 600) * 60)
const hop = (a, b) => { const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r; return Math.hypot(x, y) * 6371000 }
export const length = (track) => Math.round(track.slice(1).reduce((s, p, i) => s + hop(track[i], p), 0))

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'trailmark', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3209), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Trailmark' }) })
  const { route, all, get, run, tx, now, limit } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const view = (w) => { const outings = all('SELECT * FROM outings WHERE walk=? ORDER BY date DESC, rowid DESC', w.id).map((o) => ({ ...o, track: JSON.parse(o.track) })); return { ...w, estimate: estimate(w.metres, w.climb), outings, stage: w.planned ? 'planned' : outings.length ? 'walked' : 'wishlist', best: outings.length ? Math.min(...outings.map((o) => o.minutes)) : null } }
  const walks = (pid) => all('SELECT * FROM walks WHERE person=? ORDER BY planned IS NULL, planned, name', pid).map(view)
  const overview = (pid) => { const list = walks(pid), outs = list.flatMap((w) => w.outings.map((o) => ({ ...o, metres: w.metres, climb: w.climb }))); const year = today().slice(0, 4); const thisYear = outs.filter((o) => o.date.startsWith(year)); return { today: today(), walks: list, year: { walks: thisYear.length, km: Math.round(thisYear.reduce((s, o) => s + o.metres, 0) / 100) / 10, climb: thisYear.reduce((s, o) => s + o.climb, 0), hours: Math.round(thisYear.reduce((s, o) => s + o.minutes, 0) / 6) / 10 } } }
  const mine = (pid, wid) => { const w = get('SELECT * FROM walks WHERE id=? AND person=?', String(wid), pid); must(w, 'Walk not found', 404); return w }
  const add = (pid, b) => { const wid = id(); run('INSERT INTO walks(id,person,name,area,metres,climb,note) VALUES(?,?,?,?,?,?,?)', wid, pid, str(b.name, 'Name', 80), str(b.area, 'Area', 60), int(b.metres, 'Distance in metres', 100, 200000), int(b.climb || 0, 'Climb in metres', 0, 9000), text(b.note, 500)); return { id: wid } }
  const trail = (v) => { const list = Array.isArray(v) ? v : []; must(list.length <= 3000 && list.every((p) => Array.isArray(p) && p.length === 2 && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180), 'That route is not valid'); return list.map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]) }
  const walked = (pid, wid, b) => tx(() => { const w = mine(pid, wid), date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not happened yet'); const track = trail(b.track); run('INSERT INTO outings VALUES(?,?,?,?,?,?,?,?,?)', id(), w.id, pid, date, int(b.minutes, 'Minutes', 5, 2000), str(b.weather, 'Weather', 40), int(b.stars, 'Stars', 1, 5), text(b.note, 500), JSON.stringify(track)); run('UPDATE walks SET planned=NULL WHERE id=?', w.id); return { recorded_metres: length(track) } })

  route('GET', '/api/overview', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/walks', 'staff', ({ user, body }) => add(user.id, body))
  route('POST', '/api/walks/:id/plan', 'staff', ({ user, params, body }) => { const w = mine(user.id, params.id); const date = body.date ? day(body.date) : null; must(!date || date >= today(), 'Pick today or later'); run('UPDATE walks SET planned=? WHERE id=?', date, w.id) })
  route('POST', '/api/walks/:id/walked', 'staff', ({ user, params, body }) => walked(user.id, params.id, body))
  route('POST', '/api/walks/:id/share', 'staff', ({ user, params, body }) => { const w = mine(user.id, params.id); const token = body.on ? w.share ?? id() + id() : null; run('UPDATE walks SET share=? WHERE id=?', token, w.id); return { share: token } })
  route('DELETE', '/api/walks/:id', 'staff', ({ user, params }) => tx(() => { const w = mine(user.id, params.id); run('DELETE FROM outings WHERE walk=?', w.id); run('DELETE FROM walks WHERE id=?', w.id) }))
  // A shared walk never carries recorded routes, which can start at a front door.
  route('GET', '/api/public/walk/:token', 'anyone', ({ params, req }) => { limit('trail:' + req.socket.remoteAddress, 60); const w = get('SELECT * FROM walks WHERE share=?', params.token); must(w, 'This is no longer shared', 404); const v = view(w); return { name: w.name, area: w.area, metres: w.metres, climb: w.climb, note: w.note, estimate: v.estimate, walked: v.outings.length, stars: v.outings.length ? Math.round(v.outings.reduce((s, o) => s + o.stars, 0) / v.outings.length) : null } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'my_walks', description: 'The owner’s walks: wishlist, planned and walked, without recorded routes', inputSchema: object({}), run: () => walks(owner()).map((w) => ({ name: w.name, area: w.area, km: w.metres / 1000, climb: w.climb, stage: w.stage, planned: w.planned, times_walked: w.outings.length })) },
    { name: 'add_walk', description: 'Add a walk to the owner’s wishlist', inputSchema: object({ name: { type: 'string' }, area: { type: 'string' }, metres: { type: 'number' }, climb: { type: 'number' } }, ['name', 'area', 'metres']), run: (a) => add(owner(), a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Trailmark is running: http://localhost:${await build().listen()}`)
