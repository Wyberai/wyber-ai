// Sunrise Stretch: loosen up in five. Short routines that lead you stretch by
// stretch with a figure and a timer, a self-rating of how stiff you feel before
// and after, and a morning streak.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS routines(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, steps TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mornings(id TEXT PRIMARY KEY, person TEXT NOT NULL, routine TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE, date TEXT NOT NULL, started INTEGER NOT NULL, before_ INTEGER NOT NULL, after_ INTEGER, held INTEGER NOT NULL DEFAULT 0);
`
const STRETCHES = { 'Neck rolls': 'Slow half circles, chin to each shoulder.', 'Shoulder circles': 'Big circles back, then forward.', 'Cat and cow': 'On hands and knees, round then arch.', 'Child’s pose': 'Sit back on your heels, arms long.', 'Hip flexor lunge': 'Half kneel, tuck the hips, lean gently. Swap sides halfway.', 'Hamstring reach': 'Soft knees, fold from the hips.', 'Chest opener': 'Hands behind you, lift the chest.', 'Side bend': 'Reach up and over, both sides.', 'Calf stretch': 'Back heel down against a wall. Swap halfway.', 'Seated twist': 'Sit tall, turn gently each way.' }
const STARTERS = [['Five minute wake-up', ['Neck rolls', 'Shoulder circles', 'Cat and cow', 'Hip flexor lunge', 'Hamstring reach', 'Side bend', 'Chest opener', 'Child’s pose', 'Seated twist', 'Calf stretch'], 30], ['Desk back rescue', ['Chest opener', 'Seated twist', 'Side bend', 'Neck rolls'], 45]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sunrise-stretch', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3289), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { studio: 'Sunrise Stretch' }); if (!get('SELECT 1 FROM routines LIMIT 1')) for (const [name, list, s] of STARTERS) run('INSERT INTO routines VALUES(?,?,?)', id(), name, JSON.stringify(list.map((x) => ({ name: x, seconds: s })))) } })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['studio'], onRemove: (pid) => { run('DELETE FROM mornings WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const shape = (r) => { const steps = JSON.parse(r.steps).map((s) => ({ ...s, how: STRETCHES[s.name] ?? '' })); return { ...r, steps, seconds: steps.reduce((t, s) => t + s.seconds, 0) } }
  const home = (pid) => { const days = new Set(all('SELECT date FROM mornings WHERE person=? AND held=1', pid).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1), streak = 0; while (days.has(d)) { streak++; d = addDays(d, -1) } const rated = all('SELECT before_, after_ FROM mornings WHERE person=? AND held=1 AND after_ IS NOT NULL', pid); return { today: today(), stretches: Object.keys(STRETCHES), streak, routines: all('SELECT * FROM routines ORDER BY rowid').map((r) => ({ ...shape(r), stage: get('SELECT 1 FROM mornings WHERE person=? AND routine=? AND date=? AND held=1', pid, r.id, today()) ? 'held' : 'next' })), eased: rated.length ? Math.round((rated.reduce((t, x) => t + x.before_ - x.after_, 0) / rated.length) * 10) / 10 : null, month: Array.from({ length: 28 }, (_, i) => { const x = addDays(today(), i - 27); return { date: x, held: days.has(x) } }) } }
  const start = (rid, b, pid) => { must(get('SELECT 1 FROM routines WHERE id=?', String(rid)), 'Routine not found', 404); run('DELETE FROM mornings WHERE person=? AND held=0', pid); const mid = id(); run('INSERT INTO mornings(id,person,routine,date,started,before_) VALUES(?,?,?,?,?,?)', mid, pid, String(rid), today(), now().getTime(), int(b.stiff, 'How stiff, 1 to 5', 1, 5)); return { id: mid } }
  // Held means most of the routine's time actually went by.
  const finish = (mid, b, pid) => tx(() => { const m = get('SELECT * FROM mornings WHERE id=? AND person=? AND held=0', String(mid), pid); must(m, 'Not running', 409); const r = shape(get('SELECT * FROM routines WHERE id=?', m.routine)); must(now().getTime() - m.started >= r.seconds * 800, 'Not quite: stay with it', 409); run('UPDATE mornings SET held=1, after_=? WHERE id=?', int(b.stiff, 'How stiff, 1 to 5', 1, 5), m.id) })
  const save = (b) => { const name = str(b.name, 'Name', 50); must(!get('SELECT 1 FROM routines WHERE name=?', name), 'Already there', 409); const list = Array.isArray(b.steps) ? b.steps : []; must(list.length >= 1 && list.length <= 20 && list.every((s) => Object.hasOwn(STRETCHES, s)), 'Pick some stretches'); const seconds = int(b.seconds || 30, 'Seconds each', 10, 120); run('INSERT INTO routines VALUES(?,?,?)', id(), name, JSON.stringify(list.map((x) => ({ name: x, seconds })))) }

  route('GET', '/api/home', 'staff', ({ user }) => home(user.id))
  route('POST', '/api/routines', 'staff', ({ body }) => save(body))
  route('DELETE', '/api/routines/:id', 'staff', ({ params }) => { must(run('DELETE FROM routines WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/routines/:id/start', 'staff', ({ params, body, user }) => start(params.id, body, user.id))
  route('POST', '/api/mornings/:id/finish', 'staff', ({ params, body, user }) => finish(params.id, body, user.id))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'stretch_streak', description: 'The owner’s streak, whether they stretched today and how much stiffness eases', inputSchema: object({}), run: () => { const d = home(owner()); return { streak: d.streak, done_today: d.month.at(-1).held, average_eased_points: d.eased } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sunrise Stretch is running: http://localhost:${await build().listen()}`)
