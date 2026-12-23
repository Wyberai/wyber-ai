// Tidyten: ten minutes, one corner. Spots around the house with how often they
// get messy, one picked for you each time, a ten minute timer, and a record of
// minutes and corners cleared.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY, name TEXT NOT NULL, room TEXT NOT NULL, every INTEGER NOT NULL, cleared TEXT, started INTEGER, skipped TEXT, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bursts(id TEXT PRIMARY KEY, spot TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, finished INTEGER NOT NULL, who TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tidyten', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3217), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { home: 'Tidyten' }); if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM spots').length) for (const [n, r, e] of [['Kitchen counter', 'Kitchen', 2], ['Shoe pile', 'Hall', 5], ['Desk', 'Study', 7], ['Bathroom shelf', 'Bathroom', 14], ['The chair with clothes on', 'Bedroom', 4]]) run('INSERT INTO spots(id,name,room,every) VALUES(?,?,?,?)', id(), n, r, e) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  // How overdue a spot is, in multiples of its own interval. Never done comes first.
  const mess = (s) => (s.cleared ? (Date.parse(today()) - Date.parse(s.cleared)) / 864e5 / s.every : 99)
  const view = (s) => ({ id: s.id, name: s.name, room: s.room, every: s.every, cleared: s.cleared, started: s.started, mess: mess(s), stage: s.started ? 'started' : mess(s) >= 1 ? 'messy' : 'cleared' })
  const spots = () => all('SELECT * FROM spots WHERE off=0').map(view).sort((a, b) => b.mess - a.mess || a.name.localeCompare(b.name))
  const spot = (sid) => { const s = get('SELECT * FROM spots WHERE id=? AND off=0', String(sid)); must(s, 'Spot not found', 404); return s }
  const pick = () => { const list = spots(); return list.find((s) => s.stage === 'started') ?? list.find((s) => s.stage === 'messy' && get('SELECT skipped FROM spots WHERE id=?', s.id).skipped !== today()) ?? null }
  const stats = () => { let streak = 0; const did = (d) => get('SELECT 1 FROM bursts WHERE date=?', d); for (let d = did(today()) ? today() : addDays(today(), -1); did(d); d = addDays(d, -1)) streak++; const since = addDays(today(), -6); return { streak, weekMinutes: get('SELECT COALESCE(SUM(minutes),0) n FROM bursts WHERE date>=?', since).n, cleared: get('SELECT COUNT(*) n FROM bursts WHERE finished=1 AND date>=?', since).n, week: Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((date) => ({ date, minutes: get('SELECT COALESCE(SUM(minutes),0) n FROM bursts WHERE date=?', date).n })), who: all('SELECT who name, SUM(minutes) value FROM bursts WHERE date>=? GROUP BY who ORDER BY 2 DESC', since) } }
  const start = (sid) => tx(() => { const s = spot(sid); must(!s.started, 'Already going', 409); run('UPDATE spots SET started=? WHERE id=?', now().getTime(), s.id) })
  // Ten minutes is the cap, however long the screen was left open.
  const stop = (sid, b, user) => tx(() => { const s = spot(sid); must(s.started, 'Start it first', 409); const minutes = Math.min(10, Math.max(1, Math.round((now().getTime() - s.started) / 60000))); run('INSERT INTO bursts VALUES(?,?,?,?,?,?)', id(), s.id, today(), minutes, b.finished ? 1 : 0, user.name); run('UPDATE spots SET started=NULL, cleared=? WHERE id=?', b.finished ? today() : s.cleared, s.id); if (b.finished) emit('spot.cleared', { spot: s.name }); return { minutes } })

  route('GET', '/api/home', 'staff', () => ({ now: now().getTime(), next: pick(), spots: spots(), stats: stats() }))
  route('POST', '/api/spots', 'staff', ({ body }) => { run('INSERT INTO spots(id,name,room,every) VALUES(?,?,?,?)', id(), str(body.name, 'Spot', 60), str(body.room, 'Room', 40), int(body.every, 'Gets messy every how many days', 1, 120)) })
  route('POST', '/api/spots/:id/start', 'staff', ({ params }) => start(params.id))
  route('POST', '/api/spots/:id/stop', 'staff', ({ params, body, user }) => stop(params.id, body, user))
  route('POST', '/api/spots/:id/skip', 'staff', ({ params }) => { run('UPDATE spots SET skipped=?, started=NULL WHERE id=?', today(), spot(params.id).id) })
  route('DELETE', '/api/spots/:id', 'staff', ({ params, user }) => { run('UPDATE spots SET off=1 WHERE id=?', spot(params.id).id); audit(user.name, 'removed a spot') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'messiest_spots', description: 'Which corners of the home most need ten minutes', inputSchema: object({}), run: () => spots().filter((s) => s.stage !== 'cleared').slice(0, 5).map(({ name, room, cleared }) => ({ name, room, last_cleared: cleared })) },
    { name: 'tidy_week', description: 'Minutes tidied and corners cleared this week', inputSchema: object({}), run: () => (({ weekMinutes, cleared, streak }) => ({ minutes: weekMinutes, cleared, days_in_a_row: streak }))(stats()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tidyten is running: http://localhost:${await build().listen()}`)
