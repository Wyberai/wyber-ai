// Tankwatch: water testing for pools, fish farms and aquariums. Safe ranges per
// kind of water, what to add and how much, retests, and tanks that are overdue.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tanks(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, litres INTEGER NOT NULL, every_days INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0, public_token TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS tests(id TEXT PRIMARY KEY, tank_id TEXT NOT NULL REFERENCES tanks(id), date TEXT NOT NULL, at INTEGER NOT NULL, readings TEXT NOT NULL, problems INTEGER NOT NULL, who TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS doses(id TEXT PRIMARY KEY, test_id TEXT NOT NULL REFERENCES tests(id), what TEXT NOT NULL, grams INTEGER NOT NULL, done_by TEXT, done_at INTEGER);
`
// low, high, unit. A reading far outside the range closes the tank.
export const KINDS = {
  pool: { ph: [7.2, 7.6, ''], chlorine: [1, 3, 'mg/l'], alkalinity: [80, 120, 'mg/l'] },
  freshwater: { ph: [6.5, 7.8, ''], ammonia: [0, 0.25, 'mg/l'], nitrite: [0, 0.5, 'mg/l'], temperature: [22, 27, '°C'] },
  marine: { ph: [8, 8.4, ''], ammonia: [0, 0.1, 'mg/l'], salinity: [33, 36, 'ppt'], temperature: [24, 27, '°C'] },
}
const DANGER = { ph: 0.5, chlorine: 3, ammonia: 0.5, nitrite: 1, temperature: 4, salinity: 4, alkalinity: 60 }
// Rough amounts per 10,000 litres for each step of correction.
function advise(kind, key, value, low, high, litres) {
  const unit = litres / 10000
  const grams = (per) => Math.max(1, Math.round(per * unit))
  if (kind === 'pool') {
    if (key === 'ph') return value < low ? ['Add pH plus (sodium carbonate)', grams((low - value) / 0.2 * 100)] : ['Add pH minus (sodium bisulphate)', grams((value - high) / 0.2 * 120)]
    if (key === 'chlorine') return value < low ? ['Add chlorine granules', grams((2 - value) * 16)] : ['Stop dosing and retest', 0]
    if (key === 'alkalinity') return value < low ? ['Add sodium bicarbonate', grams((100 - value) / 10 * 170)] : ['Add pH minus and aerate', grams((value - 100) / 10 * 150)]
  }
  const change = { ammonia: 'Change a quarter of the water and check the filter', nitrite: 'Change a quarter of the water and feed less', ph: 'Change a tenth of the water and recheck', temperature: value < low ? 'Check the heater' : 'Cool the water and add aeration', salinity: value < low ? 'Add salt mix gradually' : 'Top up with fresh water' }
  return [change[key], 0]
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tankwatch', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3039), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { site: 'Fernside Leisure' })
      if (process.env.SAMPLE !== 'off') for (const t of [['t1', 'Main pool', 'pool', 375000, 1], ['t2', 'Learner pool', 'pool', 60000, 1], ['t3', 'Lobby aquarium', 'freshwater', 800, 7], ['t4', 'Reef tank', 'marine', 450, 3]]) run('INSERT OR IGNORE INTO tanks(id,name,kind,litres,every_days,public_token) VALUES(?,?,?,?,?,?)', ...t, id() + id())
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['site'] })
  const today = () => isoDay(now())

  const tank = (tid) => { const t = get('SELECT * FROM tanks WHERE id=?', String(tid)); must(t, 'Tank not found', 404); return t }
  const last = (tid) => get('SELECT * FROM tests WHERE tank_id=? ORDER BY at DESC, rowid DESC LIMIT 1', tid)
  const shapeTest = (x) => x && { ...x, readings: JSON.parse(x.readings), doses: all('SELECT * FROM doses WHERE test_id=?', x.id) }
  function status(t) {
    const x = last(t.id)
    const due = x ? addDays(x.date, t.every_days) : today()
    const openDoses = x ? get('SELECT COUNT(*) n FROM doses WHERE test_id=? AND done_at IS NULL', x.id).n : 0
    return t.closed ? 'closed' : openDoses ? 'adjusting' : x?.problems ? 'retest' : due <= today() ? 'due' : 'clear'
  }
  const tanks = () => all('SELECT * FROM tanks ORDER BY name').map(({ public_token, ...t }) => { const x = last(t.id); return { ...t, ranges: KINDS[t.kind], status: status(t), last: shapeTest(x), next: x ? addDays(x.date, t.every_days) : today() } })
  function record(tid, b, who) {
    return tx(() => {
      const t = tank(tid)
      const ranges = KINDS[t.kind]
      const readings = {}, doses = []
      let problems = 0, danger = []
      for (const [key, [low, high]] of Object.entries(ranges)) {
        const v = Number(b.readings?.[key])
        must(b.readings?.[key] !== '' && b.readings?.[key] != null && Number.isFinite(v) && v >= 0 && v < 1000, `Enter the ${key} reading`)
        readings[key] = v
        if (v >= low && v <= high) continue
        problems++
        if (Math.max(low - v, v - high) >= DANGER[key]) danger.push(key)
        doses.push(advise(t.kind, key, v, low, high, t.litres))
      }
      const tidNew = id()
      run('INSERT INTO tests VALUES(?,?,?,?,?,?,?,?)', tidNew, t.id, today(), now().getTime(), JSON.stringify(readings), problems, who, text(b.note, 500))
      for (const [what, grams] of doses) run('INSERT INTO doses(id,test_id,what,grams) VALUES(?,?,?,?)', id(), tidNew, what, grams)
      // Dangerous water closes at once; only a clean test reopens it.
      if (danger.length) { run('UPDATE tanks SET closed=1 WHERE id=?', t.id); audit(who, `closed ${t.name}: ${danger.join(', ')}`); emit('tank.closed', { tank: t.name, because: danger }) }
      else if (!problems && t.closed) { run('UPDATE tanks SET closed=0 WHERE id=?', t.id); audit(who, `reopened ${t.name}`); emit('tank.reopened', { tank: t.name }) }
      return { problems, closed: danger.length > 0, doses: doses.map(([what, grams]) => ({ what, grams })) }
    })
  }
  const history = (tid) => all('SELECT * FROM tests WHERE tank_id=? ORDER BY at DESC LIMIT 90', tank(tid).id).map(shapeTest)

  route('GET', '/api/tanks', 'staff', tanks)
  route('GET', '/api/tanks/:id', 'staff', ({ params }) => { const t = tank(params.id); return { ...t, ranges: KINDS[t.kind], status: status(t), history: history(t.id) } })
  route('POST', '/api/tanks', 'owner', ({ body }) => { must(KINDS[body.kind], 'Pool, freshwater or marine'); run('INSERT INTO tanks(id,name,kind,litres,every_days,public_token) VALUES(?,?,?,?,?,?)', id(), str(body.name, 'Name', 80), body.kind, int(body.litres, 'Litres', 10, 1e8), int(body.every, 'Days between tests', 1, 60), id() + id()) })
  route('POST', '/api/tanks/:id/test', 'staff', ({ params, body, user }) => record(params.id, body, user.name))
  route('POST', '/api/doses/:id/done', 'staff', ({ params, user }) => { must(run('UPDATE doses SET done_by=?, done_at=? WHERE id=? AND done_at IS NULL', user.name, now().getTime(), params.id).changes, 'Already done', 409) })
  route('GET', '/api/public/board/:token', 'anyone', ({ params }) => { const t = get('SELECT * FROM tanks WHERE public_token=?', params.token); must(t, 'That link does not work', 404); const x = shapeTest(last(t.id)); return { site: setting('site'), name: t.name, closed: !!t.closed, date: x?.date ?? null, at: x?.at ?? null, readings: x?.readings ?? {}, ranges: KINDS[t.kind] } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'water_status', description: 'Every tank with its status and last readings', inputSchema: object({}), run: () => tanks() },
    { name: 'test_history', description: 'Past tests for one tank', inputSchema: object({ tankId: s }, ['tankId']), run: (a) => history(a.tankId) },
    { name: 'record_test', description: 'Record readings, e.g. {"ph":7.4,"chlorine":2,"alkalinity":100}', inputSchema: object({ tankId: s, readings: { type: 'object' } }, ['tankId', 'readings']), run: (a, _c, user) => record(a.tankId, a, user.name) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tankwatch is running: http://localhost:${await build().listen()}`)
