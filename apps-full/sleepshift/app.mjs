// Sleepshift: rest around rotating shifts. Put in your shifts, get a sleep
// window planned around each one, record what you really slept, and see the
// debt building before it bites. Guidance only, not medical advice.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS shifts(person TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, start TEXT, end_ TEXT, PRIMARY KEY(person, date));
CREATE TABLE IF NOT EXISTS sleeps(person TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, quality INTEGER NOT NULL, PRIMARY KEY(person, date));
CREATE TABLE IF NOT EXISTS wants(person TEXT PRIMARY KEY, minutes INTEGER NOT NULL);
`
export const KINDS = { early: ['06:00', '14:00'], late: ['14:00', '22:00'], night: ['22:00', '06:00'], day: ['09:00', '17:00'], off: [null, null] }
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const hm = (m) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String((((m % 1440) + 1440) % 1440) % 60).padStart(2, '0')}`
// The window for the sleep that follows or comes before the shift on a date.
export function plan(shift, want) {
  if (!shift || shift.kind === 'off') return { from: '23:00', to: hm(mins('23:00') + want), tip: 'A normal night. Keep the wake time steady.' }
  if (shift.kind === 'night') { const from = mins(shift.end_) + 90; return { from: hm(from), to: hm(from + want), tip: 'Sunglasses home, dark room, phone away.' } }
  const wake = mins(shift.start) - 75, tip = shift.kind === 'early' ? 'Early start: wind down an hour before.' : shift.kind === 'late' ? 'No need to stay up after; keep a steady bedtime.' : 'A normal night before a day shift.'
  if (shift.kind === 'late') return { from: hm(mins(shift.end_) + 90), to: hm(mins(shift.end_) + 90 + want), tip }
  return { from: hm(wake - want), to: hm(wake), tip }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sleepshift', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3226), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Sleepshift' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['home'], onRemove: (pid) => { for (const t of ['shifts', 'sleeps', 'wants']) run(`DELETE FROM ${t} WHERE person=?`, pid) } })
  const today = () => isoDay(now())
  const want = (pid) => get('SELECT minutes FROM wants WHERE person=?', pid)?.minutes ?? 480
  const nightView = (pid, date) => { const shift = get('SELECT * FROM shifts WHERE person=? AND date=?', pid, date), slept = get('SELECT * FROM sleeps WHERE person=? AND date=?', pid, date); return { date, shift: shift ?? null, plan: plan(shift, want(pid)), slept: slept?.minutes ?? null, quality: slept?.quality ?? null, stage: !slept ? 'planned' : slept.minutes < want(pid) - 60 ? 'short' : 'rested' } }
  // Debt over the last week: shortfall counts in full, long sleeps pay back half.
  const debt = (pid) => { let owed = 0; for (const s of all('SELECT * FROM sleeps WHERE person=? AND date>=? ORDER BY date', pid, addDays(today(), -6))) { const gap = want(pid) - s.minutes; owed = Math.max(0, owed + (gap > 0 ? gap : Math.round(gap / 2))) } return owed }
  const overview = (pid) => { const nights = Array.from({ length: 7 }, (_, i) => nightView(pid, addDays(today(), i))); const past = Array.from({ length: 7 }, (_, i) => nightView(pid, addDays(today(), i - 7))); const inNights = [...past.slice(-2), ...nights.slice(0, 2)].filter((n) => n.shift?.kind === 'night').length; const owed = debt(pid); return { today: today(), want: want(pid), nights, past, debt: owed, warning: owed >= 300 ? 'You are well short of sleep. Take care driving and ask for help if it goes on.' : inNights >= 3 ? 'Several nights in a row: protect your daytime sleep.' : null } }
  const setShift = (pid, b) => tx(() => { const date = day(b.date), kind = b.kind; must(Object.hasOwn(KINDS, kind), 'Early, late, night, day or off'); const times = kind === 'off' ? [null, null] : [b.start || KINDS[kind][0], b.end || KINDS[kind][1]]; for (const t of times) must(t === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(t), 'A time like 06:00'); const repeat = int(b.days || 1, 'Days', 1, 14); for (let i = 0; i < repeat; i++) run('INSERT INTO shifts VALUES(?,?,?,?,?) ON CONFLICT(person,date) DO UPDATE SET kind=excluded.kind, start=excluded.start, end_=excluded.end_', pid, addDays(date, i), kind, ...times) })
  const record = (pid, b) => { const date = b.date ? day(b.date) : today(); must(date <= today() && date >= addDays(today(), -14), 'Only the last two weeks'); run('INSERT INTO sleeps VALUES(?,?,?,?) ON CONFLICT(person,date) DO UPDATE SET minutes=excluded.minutes, quality=excluded.quality', pid, date, int(b.minutes, 'Minutes slept', 0, 960), int(b.quality || 3, 'Quality 1 to 5', 1, 5)) }

  route('GET', '/api/rest', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/shifts', 'staff', ({ user, body }) => setShift(user.id, body))
  route('POST', '/api/sleeps', 'staff', ({ user, body }) => record(user.id, body))
  route('POST', '/api/want', 'staff', ({ user, body }) => { run('INSERT INTO wants VALUES(?,?) ON CONFLICT(person) DO UPDATE SET minutes=excluded.minutes', user.id, int(body.minutes, 'Minutes', 300, 660)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'sleep_plan', description: 'The account owner’s shifts and planned sleep windows for the next week', inputSchema: object({}), run: () => overview(owner()).nights.map((n) => ({ date: n.date, shift: n.shift?.kind ?? 'not set', sleep_from: n.plan.from, sleep_to: n.plan.to })) },
    { name: 'record_sleep', description: 'Record minutes slept today', inputSchema: object({ minutes: { type: 'integer' } }, ['minutes']), run: (a) => { record(owner(), a); return { debt_minutes: debt(owner()) } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sleepshift is running: http://localhost:${await build().listen()}`)
