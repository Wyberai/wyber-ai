// Catchlog: fish, water and weather. Each catch with species, weight, bait and
// conditions, what was returned, waters with their close seasons, and which
// bait and time of day actually work.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS waters(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, closed_from TEXT NOT NULL, closed_to TEXT NOT NULL, rules TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS catches(id TEXT PRIMARY KEY, person TEXT NOT NULL, who TEXT NOT NULL, water TEXT NOT NULL REFERENCES waters(id), date TEXT NOT NULL, time TEXT NOT NULL, species TEXT NOT NULL, grams INTEGER NOT NULL, bait TEXT NOT NULL, weather TEXT NOT NULL, degrees INTEGER, state TEXT NOT NULL DEFAULT 'landed', note TEXT NOT NULL DEFAULT '');
`
const md = (v) => { const s = String(v ?? '').trim(); if (!s) return ''; must(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s), 'Dates like 03-15'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'catchlog', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3244), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Catchlog' }) })
  const { route, all, get, run, audit, emit, now } = app
  common(app, { editable: ['club'] })
  const today = () => isoDay(now())
  // A close season may run over the new year.
  const closed = (w, date) => { if (!w.closed_from || !w.closed_to) return false; const d = date.slice(5); return w.closed_from <= w.closed_to ? d >= w.closed_from && d <= w.closed_to : d >= w.closed_from || d <= w.closed_to }
  const waters = () => all('SELECT * FROM waters ORDER BY name').map((w) => ({ ...w, closed: closed(w, today()) }))
  const catches = () => all('SELECT c.*, w.name water_name FROM catches c JOIN waters w ON w.id=c.water ORDER BY c.date DESC, c.time DESC LIMIT 200')
  const part = (t) => { const h = Number(t.slice(0, 2)); return h < 9 ? 'Dawn' : h < 16 ? 'Day' : h < 21 ? 'Evening' : 'Night' }
  const what = () => { const list = all('SELECT * FROM catches'); const count = (key) => { const m = {}; for (const c of list) { const k = key(c); if (k) m[k] = (m[k] || 0) + 1 } return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6) }; const best = {}; for (const c of list) if (c.grams > (best[c.species]?.grams ?? 0)) best[c.species] = c; return { total: list.length, returned: list.filter((c) => c.state === 'released').length, baits: count((c) => c.bait), times: count((c) => part(c.time)), best: Object.values(best).sort((a, b) => b.grams - a.grams).map(({ species, grams, who, date }) => ({ species, grams, who, date })) } }
  const add = (b, user) => { const w = get('SELECT * FROM waters WHERE id=?', String(b.water)); must(w, 'Which water?', 404); const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not come'); must(!closed(w, date), `${w.name} is closed on that date`, 409); const time = String(b.time || ''); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'A time like 06:30'); run('INSERT INTO catches(id,person,who,water,date,time,species,grams,bait,weather,degrees,state,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), user.id, user.name, w.id, date, time, str(b.species, 'Species', 40).toLowerCase(), int(b.grams || 0, 'Weight in grams', 0, 500000), text(b.bait, 40).toLowerCase(), text(b.weather, 30), b.degrees === '' || b.degrees == null ? null : int(b.degrees, 'Water temperature', -2, 40), b.released ? 'released' : 'landed', text(b.note, 150)); emit('catch.logged', { water: w.name }) }
  const own = (cid, user) => { const c = get('SELECT * FROM catches WHERE id=?', String(cid)); must(c, 'Catch not found', 404); must(c.person === user.id || user.role === 'owner', 'That is someone else’s catch', 403); return c }

  route('GET', '/api/log', 'staff', ({ user }) => ({ me: user.id, today: today(), waters: waters(), catches: catches(), what: what() }))
  route('POST', '/api/waters', 'staff', ({ body }) => { const from = md(body.closed_from), to = md(body.closed_to); must(!from === !to, 'Give both ends of the close season'); run('INSERT INTO waters VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET closed_from=excluded.closed_from, closed_to=excluded.closed_to, rules=excluded.rules', id(), str(body.name, 'Water', 60), from, to, text(body.rules, 200)) })
  route('POST', '/api/catches', 'staff', ({ body, user }) => add(body, user))
  route('POST', '/api/catches/:id/release', 'staff', ({ params, user }) => { run("UPDATE catches SET state='released' WHERE id=?", own(params.id, user).id) })
  route('DELETE', '/api/catches/:id', 'staff', ({ params, user }) => { const c = own(params.id, user); run('DELETE FROM catches WHERE id=?', c.id); audit(user.name, `deleted a ${c.species}`) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['date', 'time', 'angler', 'water', 'species', 'grams', 'bait', 'weather', 'water temp', 'returned', 'note'], ...catches().map((c) => [c.date, c.time, c.who, c.water_name, c.species, c.grams, c.bait, c.weather, c.degrees ?? '', c.state === 'released' ? 'yes' : '', c.note])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'what_works', description: 'Best baits, times of day and biggest fish by species', inputSchema: object({}), run: () => what() },
    { name: 'waters_open', description: 'Waters and whether each is in its close season today', inputSchema: object({}), run: () => waters().map(({ name, closed: shut, rules }) => ({ name, closed: shut, rules })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Catchlog is running: http://localhost:${await build().listen()}`)
