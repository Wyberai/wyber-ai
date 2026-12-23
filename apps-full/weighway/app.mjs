// Weighway: trend, not daily noise. One weigh-in a day, a smoothed trend line,
// the weekly rate it is moving, and a goal with an honest estimate. Everyone
// sees only their own numbers.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS weighs(person TEXT NOT NULL, date TEXT NOT NULL, grams INTEGER NOT NULL, note TEXT NOT NULL, PRIMARY KEY(person, date));
CREATE TABLE IF NOT EXISTS goals(person TEXT PRIMARY KEY, grams INTEGER NOT NULL);
`
const gapDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
// Exponential smoothing that allows for missed days: a week's gap moves the
// trend as far as seven daily readings of the new weight would.
export function trend(list) {
  let t = null, last = null
  return list.map((w) => { t = t === null ? w.grams : t + (w.grams - t) * (1 - 0.9 ** gapDays(last, w.date)); last = w.date; return { ...w, trend: Math.round(t) } })
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'weighway', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3294), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Weighway' }) })
  const { route, all, get, run, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => { run('DELETE FROM weighs WHERE person=?', pid); run('DELETE FROM goals WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const kg = (v, label) => { const n = Number(v); must(Number.isFinite(n), `${label} in kg`); return int(Math.round(n * 1000), label, 20_000, 400_000) }
  const home = (pid) => {
    const points = trend(all('SELECT date, grams, note FROM weighs WHERE person=? ORDER BY date', pid))
    const now_ = points.at(-1) ?? null
    const month = now_ ? points.filter((p) => p.date >= addDays(now_.date, -28)) : []
    const span = month.length > 1 ? gapDays(month[0].date, month.at(-1).date) : 0
    // A rate is only offered once there is at least a week to judge it from.
    const weekly = span >= 7 ? Math.round(((month.at(-1).trend - month[0].trend) / span) * 7) : null
    const goal = get('SELECT grams FROM goals WHERE person=?', pid)?.grams ?? null
    let eta = null
    if (goal && now_ && weekly && Math.sign(goal - now_.trend) === Math.sign(weekly)) { const days = Math.ceil(((goal - now_.trend) / weekly) * 7); if (days <= 730) eta = addDays(now_.date, days) }
    const fortnight = Array.from({ length: 14 }, (_, i) => { const date = addDays(today(), i - 13); return { date, stage: points.some((p) => p.date === date) ? 'logged' : date === today() ? 'planned' : 'skipped' } })
    return { today: today(), points: points.slice(-90), trend: now_?.trend ?? null, weekly, goal, eta, reached: !!(goal && now_ && Math.abs(now_.trend - goal) <= 300), fortnight }
  }
  const log = (b, pid) => { const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not come'); run('INSERT INTO weighs VALUES(?,?,?,?) ON CONFLICT(person,date) DO UPDATE SET grams=excluded.grams, note=excluded.note', pid, date, kg(b.kg, 'Weight'), text(b.note, 120)) }

  route('GET', '/api/home', 'staff', ({ user }) => home(user.id))
  route('POST', '/api/weighs', 'staff', ({ body, user }) => log(body, user.id))
  route('DELETE', '/api/weighs/:date', 'staff', ({ params, user }) => { must(run('DELETE FROM weighs WHERE person=? AND date=?', user.id, params.date).changes, 'Not found', 404) })
  route('POST', '/api/goal', 'staff', ({ body, user }) => { if (body.kg === '' || body.kg == null) return run('DELETE FROM goals WHERE person=?', user.id) && undefined; run('INSERT INTO goals VALUES(?,?) ON CONFLICT(person) DO UPDATE SET grams=excluded.grams', user.id, kg(body.kg, 'Goal')) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'kg', 'trend_kg', 'note'], ...trend(all('SELECT date, grams, note FROM weighs WHERE person=? ORDER BY date', user.id)).map((p) => [p.date, p.grams / 1000, p.trend / 1000, p.note])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'weight_trend', description: 'The owner’s smoothed weight, weekly change and goal', inputSchema: object({}), run: () => { const d = home(owner()); return { trend_kg: d.trend === null ? null : d.trend / 1000, weekly_change_kg: d.weekly === null ? null : d.weekly / 1000, goal_kg: d.goal === null ? null : d.goal / 1000, goal_date_at_this_rate: d.eta } } },
    { name: 'log_weight', description: 'Record the owner’s weight today in kg', inputSchema: object({ kg: { type: 'number' } }, ['kg']), run: (a) => { log(a, owner()); return { logged: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Weighway is running: http://localhost:${await build().listen()}`)
