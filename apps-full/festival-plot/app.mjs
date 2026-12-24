// Festival Plot: your weekend line-up. A festival's stages and set times, each
// friend marking what they want to see, clashes spotted, walking time between
// stages allowed for, and where the group overlaps.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS acts(id TEXT PRIMARY KEY, name TEXT NOT NULL, stage TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS friends(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS picks(friend TEXT NOT NULL REFERENCES friends(id) ON DELETE CASCADE, act TEXT NOT NULL REFERENCES acts(id) ON DELETE CASCADE, must INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(friend, act));
`
// Set times are minutes since 1970 in local wall-clock terms, so a set that runs
// past midnight still sorts and compares correctly.
const minutes = (date, time) => Math.round(Date.parse(`${date}T${time}:00Z`) / 60000)
export const clashes = (a, b, walk) => { if (a.id === b.id) return false; const gap = a.stage === b.stage ? 0 : walk; return a.starts < b.ends + gap && b.starts < a.ends + gap }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'festival-plot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3291), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { festival: 'Festival Plot', walk: '10' }) })
  const { route, all, get, run, tx, now, limit } = app
  const { setting } = common(app, { editable: ['festival', 'walk'] })
  const clockNow = () => { const d = now(); return minutes(isoDay(d), `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`) }
  // A festival day runs until six in the morning.
  const shape = (a) => { const s = new Date(a.starts * 60000).toISOString(), e = new Date(a.ends * 60000).toISOString(); const time = s.slice(11, 16); return { ...a, day: time < '06:00' ? addDays(s.slice(0, 10), -1) : s.slice(0, 10), from: time, to: e.slice(11, 16), over: a.ends < clockNow() } }
  const acts = () => all('SELECT * FROM acts ORDER BY starts, stage').map(shape)
  const plan = (fid) => { const walk = Number(setting('walk')); const picks = new Map(all('SELECT * FROM picks WHERE friend=?', fid).map((p) => [p.act, p])); const list = acts(); const wanted = list.filter((a) => picks.has(a.id)); return list.map((a) => { const p = picks.get(a.id); const bad = p ? wanted.filter((w) => clashes(a, w, walk)).map((w) => w.name) : []; const others = all('SELECT f.name FROM picks p JOIN friends f ON f.id=p.friend WHERE p.act=? AND p.friend<>? ORDER BY f.name', a.id, fid).map((x) => x.name); return { ...a, picked: !!p, must: !!p?.must, seen: !!p?.seen, friends: others, clash: bad, status: !p ? '' : p.seen ? 'seen' : bad.length ? 'clash' : 'want' } }) }
  const addAct = (b) => { const date = day(b.date); const t = (v) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)), 'Time as HH:MM'); return v }; let starts = minutes(date, t(b.from)), ends = minutes(date, t(b.to)); if (b.from < '06:00') { starts += 1440; ends += 1440 } if (ends <= starts) ends += 1440; must(ends - starts <= 360, 'A set of six hours at most'); const stage = str(b.stage, 'Stage', 40); must(!get('SELECT 1 FROM acts WHERE stage=? AND starts<? AND ends>?', stage, ends, starts), 'That stage is taken then', 409); run('INSERT INTO acts VALUES(?,?,?,?,?)', id(), str(b.name, 'Act', 80), stage, starts, ends) }
  const friend = (token) => { const f = get('SELECT * FROM friends WHERE token=?', token); must(f, 'Not found', 404); return f }
  const view = (f) => ({ festival: setting('festival'), name: f.name, walk: Number(setting('walk')), acts: plan(f.id) })
  const change = (f, b) => tx(() => { const a = get('SELECT * FROM acts WHERE id=?', String(b.act)); must(a, 'Act not found', 404); if (b.what === 'drop') return run('DELETE FROM picks WHERE friend=? AND act=?', f.id, a.id) && undefined; if (b.what === 'seen') { must(a.starts <= clockNow(), 'They have not played yet', 409); run('INSERT INTO picks VALUES(?,?,0,1) ON CONFLICT(friend,act) DO UPDATE SET seen=1', f.id, a.id); return } must(b.what === 'want' || b.what === 'must', 'Unknown action'); run('INSERT INTO picks(friend,act,must) VALUES(?,?,?) ON CONFLICT(friend,act) DO UPDATE SET must=excluded.must', f.id, a.id, b.what === 'must' ? 1 : 0) })

  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 10); const token = id() + id(); run('INSERT INTO friends VALUES(?,?,?)', id(), token, str(body.name, 'Your name', 30)); return { token } })
  route('GET', '/api/public/friend/:token', 'anyone', ({ params, req }) => { limit('f:' + req.socket.remoteAddress, 180); return view(friend(params.token)) })
  route('POST', '/api/public/friend/:token', 'anyone', ({ params, body, req }) => { limit('fw:' + req.socket.remoteAddress, 120); const f = friend(params.token); change(f, body); return view(f) })
  route('GET', '/api/lineup', 'staff', () => ({ acts: acts().map((a) => ({ ...a, fans: all('SELECT f.name FROM picks p JOIN friends f ON f.id=p.friend WHERE p.act=?', a.id).map((x) => x.name) })), friends: all('SELECT id, name FROM friends ORDER BY name') }))
  route('POST', '/api/acts', 'staff', ({ body }) => addAct(body))
  route('DELETE', '/api/acts/:id', 'staff', ({ params }) => { must(run('DELETE FROM acts WHERE id=?', params.id).changes, 'Not found', 404) })
  route('DELETE', '/api/friends/:id', 'owner', ({ params }) => { run('DELETE FROM friends WHERE id=?', params.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'group_favourites', description: 'Acts the group most wants to see that have not finished', inputSchema: object({}), run: () => acts().filter((a) => !a.over).map((a) => ({ act: a.name, stage: a.stage, day: a.day, from: a.from, to: a.to, fans: get('SELECT COUNT(*) n FROM picks WHERE act=?', a.id).n })).filter((a) => a.fans).sort((a, b) => b.fans - a.fans).slice(0, 15) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Festival Plot is running: http://localhost:${await build().listen()}`)
