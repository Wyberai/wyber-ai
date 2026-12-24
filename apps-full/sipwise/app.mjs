// Sipwise: water without the nagging. Each person sets a daily amount and their
// usual glasses, logs in one tap, plans drinks ahead if they like, and sees the
// pace for the time of day and the week behind them.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(person TEXT PRIMARY KEY, goal INTEGER NOT NULL, wake INTEGER NOT NULL, sleep INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cups(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, ml INTEGER NOT NULL, counts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drinks(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, minute INTEGER NOT NULL, name TEXT NOT NULL, ml INTEGER NOT NULL, state TEXT NOT NULL);
`
// How much should be drunk by now if the day is spread evenly from waking to bed.
export const pace = (goal, wake, sleep, minute) => Math.round(goal * Math.min(1, Math.max(0, (minute - wake) / (sleep - wake))))

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sipwise', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3202), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Sipwise' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const minute = () => now().getHours() * 60 + now().getMinutes()
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const toMinute = (v) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v)); must(m, 'A time like 07:30'); return Number(m[1]) * 60 + Number(m[2]) }
  const plan = (pid) => { let p = get('SELECT * FROM plans WHERE person=?', pid); if (!p) { run('INSERT INTO plans VALUES(?,?,?,?)', pid, 2000, 420, 1380); for (const [n, ml, c] of [['Glass of water', 250, 100], ['Bottle', 500, 100], ['Tea', 200, 80]]) run('INSERT INTO cups VALUES(?,?,?,?,?)', id(), pid, n, ml, c); p = get('SELECT * FROM plans WHERE person=?', pid) } return p }
  const total = (pid, date) => get("SELECT COALESCE(SUM(ml),0) n FROM drinks WHERE person=? AND date=? AND state='logged'", pid, date).n
  const day = (pid) => { const p = plan(pid), drunk = total(pid, today()), due = pace(p.goal, p.wake, p.sleep, minute()); let streakDays = 0; for (let d = drunk >= p.goal ? today() : addDays(today(), -1); total(pid, d) >= p.goal; d = addDays(d, -1)) streakDays++; return { date: today(), goal: p.goal, wake: clock(p.wake), sleep: clock(p.sleep), drunk, due, behind: Math.max(0, due - drunk), streak: streakDays, cups: all('SELECT id, name, ml, counts FROM cups WHERE person=? ORDER BY rowid', pid), drinks: all("SELECT id, minute, name, ml, state FROM drinks WHERE person=? AND date=? AND state<>'skipped' ORDER BY minute", pid, today()).map((d) => ({ ...d, time: clock(d.minute) })), week: Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((date) => ({ date, ml: total(pid, date) })) } }
  // Only the share of a drink that counts is added: tea and coffee count for less.
  const log = (pid, b) => { const c = get('SELECT * FROM cups WHERE id=? AND person=?', String(b.cup), pid); must(c, 'Cup not found', 404); const planned = !!b.at; const at = planned ? toMinute(b.at) : minute(); const ml = Math.round((c.ml * c.counts) / 100); must(total(pid, today()) + ml <= 8000, 'That is a lot of water. Check the entries.', 409); run('INSERT INTO drinks VALUES(?,?,?,?,?,?,?)', id(), pid, today(), at, c.name, ml, planned ? 'planned' : 'logged'); return day(pid) }
  const change = (pid, did, state) => { const d = get('SELECT * FROM drinks WHERE id=? AND person=?', String(did), pid); must(d, 'Drink not found', 404); if (state === 'remove') run('DELETE FROM drinks WHERE id=?', d.id); else { must(d.state === 'planned' && ['logged', 'skipped'].includes(state), 'Already decided', 409); run('UPDATE drinks SET state=? WHERE id=?', state, d.id) } return day(pid) }

  route('GET', '/api/today', 'staff', ({ user }) => day(user.id))
  route('POST', '/api/drinks', 'staff', ({ user, body }) => { plan(user.id); return log(user.id, body) })
  route('POST', '/api/drinks/:id/:state', 'staff', ({ user, params }) => change(user.id, params.id, params.state))
  route('POST', '/api/plan', 'staff', ({ user, body }) => { plan(user.id); const goal = int(body.goal, 'Daily amount, ml', 500, 6000), wake = toMinute(body.wake), sleep = toMinute(body.sleep); must(sleep > wake + 240, 'Bed time should be well after waking'); run('UPDATE plans SET goal=?, wake=?, sleep=? WHERE person=?', goal, wake, sleep, user.id); return day(user.id) })
  route('POST', '/api/cups', 'staff', ({ user, body }) => tx(() => { plan(user.id); must(get('SELECT COUNT(*) n FROM cups WHERE person=?', user.id).n < 12, 'Twelve cups is enough', 409); run('INSERT INTO cups VALUES(?,?,?,?,?)', id(), user.id, str(body.name, 'Name', 40), int(body.ml, 'Size, ml', 30, 2000), int(body.counts, 'Counts as %', 10, 100)); return day(user.id) }))
  route('DELETE', '/api/cups/:id', 'staff', ({ user, params }) => { run('DELETE FROM cups WHERE id=? AND person=?', params.id, user.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'water_today', description: 'What the owner has drunk today against their goal and pace', inputSchema: object({}), run: () => (({ drunk, goal, due, behind, streak }) => ({ drunk, goal, due, behind, streak }))(day(owner())) },
    { name: 'log_drink', description: 'Log one of the owner’s cups by name', inputSchema: object({ cup: { type: 'string' } }, ['cup']), run: ({ cup }) => { const c = day(owner()).cups.find((x) => x.name.toLowerCase() === String(cup).toLowerCase()); must(c, 'No cup by that name', 404); return { drunk: log(owner(), { cup: c.id }).drunk } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sipwise is running: http://localhost:${await build().listen()}`)
