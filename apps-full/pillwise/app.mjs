// Pillwise: the right one at the right time. Each person lists what they take
// and when, ticks each dose, sees what was missed, tracks how many are left,
// and can let one other person see whether today's were taken.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS meds(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, dose TEXT NOT NULL, times TEXT NOT NULL, per INTEGER NOT NULL, left_ INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', since INTEGER NOT NULL, stopped INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS taken(med TEXT NOT NULL REFERENCES meds(id), date TEXT NOT NULL, time TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(med, date, time));
CREATE TABLE IF NOT EXISTS watchers(person TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL);
`
// A dose counts as missed two hours after its time.
const GRACE = 120
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pillwise', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3208), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Pillwise' }) })
  const { route, all, get, run, tx, emit, now, limit } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const at = (date, time) => new Date(`${date}T${time}:00`).getTime()
  const meds = (pid) => all('SELECT * FROM meds WHERE person=? AND stopped=0 ORDER BY name', pid)
  const state = (m, date, time) => (get('SELECT 1 FROM taken WHERE med=? AND date=? AND time=?', m.id, date, time) ? 'taken' : now().getTime() > at(date, time) + GRACE * 60000 ? 'missed' : 'due')
  // Doses on a day, leaving out any whose time passed before the medicine was added.
  const doses = (pid, date) => meds(pid).flatMap((m) => m.times.split(',').filter((t) => at(date, t) + GRACE * 60000 >= m.since || get('SELECT 1 FROM taken WHERE med=? AND date=? AND time=?', m.id, date, t)).map((time) => ({ med: m.id, name: m.name, dose: m.dose, note: m.note, time, state: state(m, date, time) }))).sort((a, b) => a.time.localeCompare(b.time))
  const stock = (m) => { const each = m.times.split(',').length * m.per, days = each ? Math.floor(m.left_ / each) : null; return { id: m.id, name: m.name, dose: m.dose, times: m.times.split(','), per: m.per, left: m.left_, days, low: days !== null && days <= 7, note: m.note } }
  const week = (pid) => Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((date) => { const d = doses(pid, date); return { date, due: d.filter((x) => x.state !== 'due').length, taken: d.filter((x) => x.state === 'taken').length } })
  const overview = (pid) => ({ today: today(), doses: doses(pid, today()), meds: meds(pid).map(stock), week: week(pid), watch: get('SELECT token FROM watchers WHERE person=?', pid)?.token ?? null })

  const parseTimes = (v) => { const list = [...new Set((Array.isArray(v) ? v : []).map(String))].sort(); must(list.length >= 1 && list.length <= 6 && list.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)), 'One to six times like 08:00'); return list.join(',') }
  const add = (pid, b) => { must(meds(pid).length < 30, 'That is a long list: ask a pharmacist to review it', 409); run('INSERT INTO meds(id,person,name,dose,times,per,left_,note,since) VALUES(?,?,?,?,?,?,?,?,?)', id(), pid, str(b.name, 'Name', 60), str(b.dose, 'Dose as on the label', 60), parseTimes(b.times), int(b.per, 'How many each time', 1, 20), int(b.left, 'How many you have', 0, 10000), text(b.note, 200), now().getTime()) }
  const mine = (pid, mid) => { const m = get('SELECT * FROM meds WHERE id=? AND person=? AND stopped=0', String(mid), pid); must(m, 'Not found', 404); return m }
  // Ticking takes from the count; unticking puts it back. Never twice for one time.
  const tick = (pid, mid, b) => tx(() => { const m = mine(pid, mid), time = String(b.time); must(m.times.split(',').includes(time), 'No dose at that time'); const has = get('SELECT 1 FROM taken WHERE med=? AND date=? AND time=?', m.id, today(), time); if (b.undo) { must(has, 'Not ticked', 409); run('DELETE FROM taken WHERE med=? AND date=? AND time=?', m.id, today(), time); run('UPDATE meds SET left_=left_+? WHERE id=?', m.per, m.id) } else { must(!has, 'Already taken: do not take it twice', 409); must(now().getTime() >= at(today(), time) - 90 * 60000, 'Too early for that one', 409); run('INSERT INTO taken VALUES(?,?,?,?)', m.id, today(), time, now().getTime()); run('UPDATE meds SET left_=MAX(0,left_-?) WHERE id=?', m.per, m.id); const s = stock(mine(pid, mid)); if (s.low && stock(m).days > 7) emit('medicine.low', { days: s.days }) } return overview(pid) })

  route('GET', '/api/overview', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/meds', 'staff', ({ user, body }) => add(user.id, body))
  route('POST', '/api/meds/:id/take', 'staff', ({ user, params, body }) => tick(user.id, params.id, body))
  route('POST', '/api/meds/:id/refill', 'staff', ({ user, params, body }) => { const m = mine(user.id, params.id); run('UPDATE meds SET left_=left_+? WHERE id=?', int(body.count, 'How many', 1, 10000), m.id) })
  route('DELETE', '/api/meds/:id', 'staff', ({ user, params }) => { run('UPDATE meds SET stopped=1 WHERE id=?', mine(user.id, params.id).id) })
  route('POST', '/api/watch', 'staff', ({ user, body }) => { run('DELETE FROM watchers WHERE person=?', user.id); if (body.on) run('INSERT INTO watchers VALUES(?,?)', user.id, id() + id()); return overview(user.id) })
  // Someone the person trusts sees only whether today's doses were taken.
  route('GET', '/api/public/watch/:token', 'anyone', ({ params, req }) => { limit('watch:' + req.socket.remoteAddress, 60); const w = get('SELECT w.person, u.name FROM watchers w JOIN users u ON u.id=w.person WHERE w.token=? AND u.active=1', params.token); must(w, 'This link no longer works', 404); const d = doses(w.person, today()); return { name: w.name, date: today(), doses: d.map((x) => ({ time: x.time, state: x.state })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'todays_doses', description: 'The owner’s medicines due today and whether each was taken', inputSchema: object({}), run: () => doses(owner(), today()).map(({ name, dose, time, state: s }) => ({ name, dose, time, state: s })) },
    { name: 'running_low', description: 'The owner’s medicines with a week or less left', inputSchema: object({}), run: () => meds(owner()).map(stock).filter((s) => s.low).map(({ name, left, days }) => ({ name, left, days })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pillwise is running: http://localhost:${await build().listen()}`)
