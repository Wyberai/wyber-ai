// Plantwater: nothing wilts on your watch. Plants by room with their own
// interval, stretched in the cool months, one tap to water, "still damp" to
// push it back, a holiday list for whoever is minding them, and a history.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plants(id TEXT PRIMARY KEY, name TEXT NOT NULL, room TEXT NOT NULL, every INTEGER NOT NULL, how TEXT NOT NULL DEFAULT '', last TEXT NOT NULL, next TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS log_(plant TEXT NOT NULL REFERENCES plants(id), date TEXT NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS minders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, from_ TEXT NOT NULL, to_ TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'plantwater', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3213), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Plantwater', winterStretch: '50', south: '0' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['home', 'winterStretch', 'south'] })
  const today = () => isoDay(now())
  // Cool months: November to February in the north, May to August in the south.
  const cool = (date) => { const m = Number(date.slice(5, 7)); return (setting('south') === '1' ? [5, 6, 7, 8] : [11, 12, 1, 2]).includes(m) }
  const gap = (every, date) => (cool(date) ? Math.round(every * (1 + Number(setting('winterStretch')) / 100)) : every)
  const stageOf = (p) => (p.next <= today() ? 'thirsty' : p.next <= addDays(today(), 2) ? 'soon' : 'watered')
  const view = (p) => ({ ...p, stage: stageOf(p), overdue: Math.max(0, Math.round((Date.parse(today()) - Date.parse(p.next)) / 864e5)), gap: gap(p.every, today()), history: all('SELECT date, what, who FROM log_ WHERE plant=? ORDER BY rowid DESC LIMIT 5', p.id) })
  const plants = () => all('SELECT * FROM plants WHERE off=0 ORDER BY next, room, name').map(view)
  const plant = (pid) => { const p = get('SELECT * FROM plants WHERE id=? AND off=0', String(pid)); must(p, 'Plant not found', 404); return p }
  const water = (pid, who) => tx(() => { const p = plant(pid); must(p.last !== today(), 'Already watered today', 409); run('UPDATE plants SET last=?, next=? WHERE id=?', today(), addDays(today(), gap(p.every, today())), p.id); run('INSERT INTO log_ VALUES(?,?,?,?)', p.id, today(), 'watered', who); return view(plant(p.id)) })
  // Still damp: come back in two days and allow a little longer in future.
  const damp = (pid, who) => tx(() => { const p = plant(pid); must(p.next <= addDays(today(), 2), 'Not due yet', 409); run('UPDATE plants SET next=?, every=? WHERE id=?', addDays(today(), 2), Math.min(90, p.every + 1), p.id); run('INSERT INTO log_ VALUES(?,?,?,?)', p.id, today(), 'still damp', who) })
  const add = (b) => { const every = int(b.every, 'Water every how many days', 1, 90); const last = b.last ? day(b.last) : today(); must(last <= today(), 'Last watered cannot be in the future'); run('INSERT INTO plants(id,name,room,every,how,last,next) VALUES(?,?,?,?,?,?,?)', id(), str(b.name, 'Plant', 60), str(b.room, 'Room', 40), every, text(b.how, 200), last, addDays(last, gap(every, last))) }
  const minding = (token) => { const m = get('SELECT * FROM minders WHERE token=?', token); must(m && today() >= addDays(m.from_, -1) && today() <= m.to_, 'This list is not open today', 404); return m }
  const minderView = (m) => ({ home: setting('home'), name: m.name, to: m.to_, today: today(), plants: plants().filter((p) => p.next <= today() || p.last === today()).map(({ id: pid, name, room, how, stage, last }) => ({ id: pid, name, room, how, stage, done: last === today() })) })

  route('GET', '/api/garden', 'staff', () => ({ today: today(), plants: plants(), minders: all('SELECT * FROM minders WHERE to_>=? ORDER BY from_', today()) }))
  route('POST', '/api/plants', 'staff', ({ body }) => add(body))
  route('POST', '/api/plants/:id/water', 'staff', ({ params, user }) => water(params.id, user.name))
  route('POST', '/api/plants/:id/damp', 'staff', ({ params, user }) => damp(params.id, user.name))
  route('DELETE', '/api/plants/:id', 'staff', ({ params, user }) => { run('UPDATE plants SET off=1 WHERE id=?', plant(params.id).id); audit(user.name, 'removed a plant') })
  route('POST', '/api/minders', 'owner', ({ body }) => { const from = day(body.from), to = day(body.to); must(to >= from && to >= today() && to <= addDays(from, 60), 'Check the dates'); run('INSERT INTO minders VALUES(?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 60), from, to) })
  route('DELETE', '/api/minders/:id', 'owner', ({ params }) => { run('DELETE FROM minders WHERE id=?', params.id) })
  route('GET', '/api/public/mind/:token', 'anyone', ({ params, req }) => { limit('mind:' + req.socket.remoteAddress, 60); return minderView(minding(params.token)) })
  route('POST', '/api/public/mind/:token/water', 'anyone', ({ params, body, req }) => { limit('mindw:' + req.socket.remoteAddress, 60); const m = minding(params.token); must(plant(body.plant).next <= today(), 'That one does not need water', 409); water(body.plant, m.name); return minderView(m) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'thirsty_plants', description: 'Plants that need water today or in the next two days', inputSchema: object({}), run: () => plants().filter((p) => p.stage !== 'watered').map(({ name, room, stage, overdue }) => ({ name, room, stage, days_overdue: overdue })) },
    { name: 'water_plant', description: 'Record that a plant has been watered, by name', inputSchema: object({ name: { type: 'string' } }, ['name']), run: ({ name }) => { const p = plants().find((x) => x.name.toLowerCase() === String(name).toLowerCase()); must(p, 'No plant by that name', 404); const v = water(p.id, 'assistant'); return { next: v.next } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Plantwater is running: http://localhost:${await build().listen()}`)
