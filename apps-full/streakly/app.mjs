// Streakly: small wins, kept daily. Each person has their own habits with the
// days they apply, ticks or skips a day, and streaks count only the days that
// were due, so a planned day off never breaks one.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS habits(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL, days TEXT NOT NULL, since TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS marks(habit TEXT NOT NULL REFERENCES habits(id), date TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(habit, date));
`
// 0 is Monday.
const weekday = (date) => (new Date(date + 'T12:00:00').getDay() + 6) % 7

// Walks every due day from the start. Done adds one, a skip holds the run, a miss ends it.
export function streak(days, since, marks, today) {
  let run = 0, best = 0, done = 0, due = 0
  for (let d = since; d <= today; d = addDays(d, 1)) {
    const state = marks[d]
    if (!days.includes(weekday(d)) && state !== 'done') continue
    if (state === 'done') { run++; done++; due++ } else if (state !== 'skipped' && d !== today) { run = 0; due++ }
    best = Math.max(best, run)
  }
  return { current: run, best, rate: due ? Math.round((done / due) * 100) : 0 }
}

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'streakly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3200), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Streakly' }) })
  const { route, all, get, run, audit, emit, now } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const mine = (user, hid) => { const x = get('SELECT * FROM habits WHERE id=? AND person=?', String(hid), user.id); must(x, 'Habit not found', 404); return x }
  const view = (x) => { const marks = Object.fromEntries(all('SELECT date, state FROM marks WHERE habit=?', x.id).map((m) => [m.date, m.state])); const days = x.days.split(',').map(Number), t = today(); return { id: x.id, name: x.name, icon: x.icon, days, archived: !!x.archived, dueToday: days.includes(weekday(t)), today: marks[t] ?? null, ...streak(days, x.since, marks, t), week: Array.from({ length: 7 }, (_, i) => addDays(t, i - 6)).map((d) => ({ date: d, day: weekday(d), state: d < x.since ? 'before' : marks[d] ?? (days.includes(weekday(d)) ? (d === t ? 'open' : 'missed') : 'off') })) } }
  const list = (person) => all('SELECT * FROM habits WHERE person=? AND archived=0 ORDER BY rowid', person).map(view)
  const save = (user, b) => { const days = [...new Set((Array.isArray(b.days) ? b.days : []).map((d) => int(d, 'Day', 0, 6)))].sort(); must(days.length, 'Pick at least one day'); const name = str(b.name, 'Habit', 60), icon = str(b.icon || '✅', 'Icon', 8); if (b.id) { mine(user, b.id); run('UPDATE habits SET name=?, icon=?, days=? WHERE id=?', name, icon, days.join(','), b.id); return { id: b.id } } must(get('SELECT COUNT(*) n FROM habits WHERE person=? AND archived=0', user.id).n < 20, 'Twenty habits is plenty', 409); const hid = id(); run('INSERT INTO habits(id,person,name,icon,days,since) VALUES(?,?,?,?,?,?)', hid, user.id, name, icon, days.join(','), today()); return { id: hid } }
  const mark = (user, hid, b) => { const x = mine(user, hid); const date = b.date ? day(b.date) : today(); must(date <= today() && date >= addDays(today(), -6), 'Only the last seven days can be changed'); if (date < x.since) run('UPDATE habits SET since=? WHERE id=?', date, x.id); must(['done', 'skipped', 'clear'].includes(b.state), 'Done, skipped or clear'); if (b.state === 'clear') run('DELETE FROM marks WHERE habit=? AND date=?', x.id, date); else run('INSERT INTO marks VALUES(?,?,?) ON CONFLICT(habit,date) DO UPDATE SET state=excluded.state', x.id, date, b.state); const v = view(mine(user, hid)); if (b.state === 'done' && v.current > 0 && v.current % 7 === 0) emit('streak.milestone', { habit: x.name, streak: v.current }); return v }

  route('GET', '/api/today', 'staff', ({ user }) => ({ date: today(), habits: list(user.id) }))
  route('POST', '/api/habits', 'staff', ({ user, body }) => save(user, body))
  route('POST', '/api/habits/:id/mark', 'staff', ({ user, params, body }) => mark(user, params.id, body))
  route('DELETE', '/api/habits/:id', 'staff', ({ user, params }) => { const x = mine(user, params.id); run('UPDATE habits SET archived=1 WHERE id=?', x.id); audit(user.name, `archived ${x.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'my_streaks', description: 'The account owner’s habits, today’s state and streaks', inputSchema: object({}), run: () => list(owner()).map(({ name, today: t, current, best, rate }) => ({ name, today: t, current, best, rate })) },
    { name: 'tick_habit', description: 'Mark one of the owner’s habits done for today', inputSchema: object({ name: { type: 'string' } }, ['name']), run: ({ name }) => { const x = list(owner()).find((h_) => h_.name.toLowerCase() === String(name).toLowerCase()); must(x, 'No habit by that name', 404); return mark({ id: owner() }, x.id, { state: 'done' }) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Streakly is running: http://localhost:${await build().listen()}`)
