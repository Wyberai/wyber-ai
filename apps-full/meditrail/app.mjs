// Meditrail: streaks of stillness. A timer with bells that works with the
// screen dimmed, a plan of days, sits recorded from the clock, a trail that
// grows with each one, and streaks that forgive a planned rest day.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(person TEXT PRIMARY KEY, minutes INTEGER NOT NULL, rest TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sits(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, started INTEGER NOT NULL, seconds INTEGER, planned INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'meditrail', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3264), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { place: 'Meditrail' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['place'], onRemove: (pid) => { run('DELETE FROM plans WHERE person=?', pid); run('DELETE FROM sits WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const planOf = (pid) => { const p = get('SELECT * FROM plans WHERE person=?', pid); return p ? { minutes: p.minutes, rest: JSON.parse(p.rest) } : { minutes: 10, rest: [] } }
  const weekday = (d) => new Date(d + 'T12:00:00').getDay()
  const satOn = (pid) => new Set(all('SELECT DISTINCT date FROM sits WHERE person=? AND seconds>=60', pid).map((r) => r.date))
  // A rest day neither breaks a streak nor adds to it.
  const streak = (pid) => { const days = satOn(pid), rest = planOf(pid).rest; if (!days.size) return 0; const first = [...days].sort()[0]; let d = days.has(today()) ? today() : addDays(today(), -1), n = 0; while (d >= first) { if (days.has(d)) n++; else if (!rest.includes(weekday(d))) break; d = addDays(d, -1) } return n }
  const home = (pid) => { const plan = planOf(pid), days = satOn(pid); const trail = Array.from({ length: 28 }, (_, i) => { const d = addDays(today(), i - 27); return { date: d, stage: days.has(d) ? 'sat' : plan.rest.includes(weekday(d)) ? 'rest' : d === today() ? 'planned' : 'skipped' } }); const t = get('SELECT COALESCE(SUM(seconds),0) s, COUNT(*) n FROM sits WHERE person=? AND seconds>=60', pid); return { today: today(), plan, streak: streak(pid), trail, sits: t.n, minutes: Math.floor(t.s / 60), running: get('SELECT id, started, planned FROM sits WHERE person=? AND seconds IS NULL', pid) ?? null, recent: all('SELECT date, seconds, note FROM sits WHERE person=? AND seconds>=60 ORDER BY started DESC LIMIT 10', pid) } }
  const begin = (b, pid) => tx(() => { run('DELETE FROM sits WHERE person=? AND seconds IS NULL', pid); const minutes = int(b.minutes || planOf(pid).minutes, 'Minutes', 1, 120); run('INSERT INTO sits(id,person,date,started,planned) VALUES(?,?,?,?,?)', id(), pid, today(), now().getTime(), minutes * 60); return home(pid).running })
  // Length comes from the server clock and never exceeds what was planned.
  const end = (b, pid) => tx(() => { const s = get('SELECT * FROM sits WHERE person=? AND seconds IS NULL', pid); must(s, 'No sit is running', 409); const seconds = Math.max(0, Math.min(s.planned, Math.round((now().getTime() - s.started) / 1000))); if (seconds < 60) { run('DELETE FROM sits WHERE id=?', s.id); return { kept: false } } run('UPDATE sits SET seconds=?, note=? WHERE id=?', seconds, text(b.note, 150), s.id); return { kept: true, seconds } })

  route('GET', '/api/trail', 'staff', ({ user }) => home(user.id))
  route('POST', '/api/sits', 'staff', ({ body, user }) => begin(body, user.id))
  route('POST', '/api/sits/end', 'staff', ({ body, user }) => end(body, user.id))
  route('POST', '/api/plan', 'staff', ({ body, user }) => { const rest = Array.isArray(body.rest) ? [...new Set(body.rest.map(Number))] : []; must(rest.every((x) => Number.isInteger(x) && x >= 0 && x <= 6) && rest.length <= 3, 'Up to three rest days'); run('INSERT INTO plans VALUES(?,?,?) ON CONFLICT(person) DO UPDATE SET minutes=excluded.minutes, rest=excluded.rest', user.id, int(body.minutes, 'Minutes', 1, 120), JSON.stringify(rest)) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'minutes', 'note'], ...all('SELECT date, seconds, note FROM sits WHERE person=? AND seconds>=60 ORDER BY started', user.id).map((s) => [s.date, Math.round(s.seconds / 6) / 10, s.note])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'stillness', description: 'The owner’s streak, total sits and minutes', inputSchema: object({}), run: () => { const t = home(owner()); return { streak: t.streak, sits: t.sits, minutes: t.minutes, sat_today: t.trail.at(-1).stage === 'sat' } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Meditrail is running: http://localhost:${await build().listen()}`)
