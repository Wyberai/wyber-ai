// Hivekeeper: apiaries and hives. Inspections that set each hive's state, the next
// check date, treatments with a honey withholding period, and harvests.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS apiaries(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, place TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS hives(id TEXT PRIMARY KEY, apiary TEXT NOT NULL REFERENCES apiaries(id), code TEXT UNIQUE NOT NULL, queen_year INTEGER, state TEXT NOT NULL DEFAULT 'healthy', due TEXT NOT NULL, retired INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS inspections(id TEXT PRIMARY KEY, hive TEXT NOT NULL REFERENCES hives(id), date TEXT NOT NULL, queen INTEGER NOT NULL, brood INTEGER NOT NULL, stores INTEGER NOT NULL, mites REAL, disease INTEGER NOT NULL, cells INTEGER NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS treatments(id TEXT PRIMARY KEY, hive TEXT NOT NULL REFERENCES hives(id), product TEXT NOT NULL, start TEXT NOT NULL, finish TEXT NOT NULL, clear TEXT NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS harvests(id TEXT PRIMARY KEY, hive TEXT NOT NULL REFERENCES hives(id), date TEXT NOT NULL, grams INTEGER NOT NULL, lot TEXT NOT NULL, who TEXT NOT NULL);
`
// What the last look says about a hive, most serious first.
export function assess(x, mitesLimit) {
  const why = []
  if (x.disease) why.push('disease signs')
  if (x.mites != null && x.mites >= mitesLimit) why.push(`mites ${x.mites}%`)
  if (why.length) return { state: 'treat', why }
  if (!x.queen) why.push('no queen or eggs')
  if (x.cells) why.push('queen cells')
  if (x.stores <= 1) why.push('low stores')
  if (x.brood <= 1) why.push('little brood')
  return why.length ? { state: 'watch', why } : { state: x.stores >= 5 ? 'harvest' : 'healthy', why }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'hivekeeper', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3067), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { keeper: 'Clover Field Apiaries', mites: '3', interval: '9' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['keeper', 'mites', 'interval'] })
  const today = () => isoDay(now())

  const hive = (h) => { const x = get('SELECT * FROM hives WHERE id=? AND retired=0', String(h)); must(x, 'Hive not found', 404); return x }
  const clear = (h) => get('SELECT MAX(clear) c FROM treatments WHERE hive=?', h).c
  const shape = (h) => { const last = get('SELECT * FROM inspections WHERE hive=? ORDER BY date DESC, rowid DESC', h.id); const c = clear(h.id); return { ...h, why: last ? assess(last, Number(setting('mites'))).why : [], last: last?.date ?? null, overdue: h.due < today(), withheldUntil: c && c > today() ? c : null, honey: get('SELECT COALESCE(SUM(grams),0) n FROM harvests WHERE hive=? AND substr(date,1,4)=?', h.id, today().slice(0, 4)).n } }
  const overview = () => ({ today: today(), apiaries: all('SELECT * FROM apiaries ORDER BY name').map((a) => ({ ...a, hives: all('SELECT * FROM hives WHERE apiary=? AND retired=0 ORDER BY code', a.id).map(shape) })) })
  const due = () => overview().apiaries.flatMap((a) => a.hives.filter((h) => h.due <= today()).map((h) => ({ hive: h.code, apiary: a.name, due: h.due, state: h.state })))

  const inspect = (h, b, user) => tx(() => {
    const x = hive(h), date = b.date ? day(b.date) : today()
    must(date <= today(), 'That date has not happened')
    const r = { queen: b.queen ? 1 : 0, brood: int(b.brood, 'Brood', 0, 5), stores: int(b.stores, 'Stores', 0, 5), mites: b.mites === '' || b.mites == null ? null : Number(b.mites), disease: b.disease ? 1 : 0, cells: b.cells ? 1 : 0 }
    must(r.mites == null || (r.mites >= 0 && r.mites <= 100), 'Mites is a percentage')
    run('INSERT INTO inspections VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), x.id, date, r.queen, r.brood, r.stores, r.mites, r.disease, r.cells, text(b.note, 1000), user.name)
    const { state } = assess(r, Number(setting('mites')))
    // A hive in trouble is looked at again sooner.
    run('UPDATE hives SET state=?, due=? WHERE id=?', state, addDays(date, state === 'healthy' || state === 'harvest' ? Number(setting('interval')) : Math.ceil(Number(setting('interval')) / 2)), x.id)
    if (state === 'treat') emit('hive.needs_treatment', { hive: x.code })
    return { state }
  })
  const treat = (h, b, user) => tx(() => { const x = hive(h), start = day(b.start), finish = day(b.finish); must(finish >= start, 'It cannot finish before it starts'); run('INSERT INTO treatments VALUES(?,?,?,?,?,?,?)', id(), x.id, str(b.product, 'Product', 80), start, finish, addDays(finish, int(b.withhold, 'Withholding days', 0, 365)), user.name); audit(user.name, `treatment recorded on ${x.code}`) })
  // Honey cannot be taken from a hive still inside a withholding period.
  const harvest = (h, b, user) => tx(() => { const x = hive(h), date = b.date ? day(b.date) : today(); must(date <= today(), 'That date has not happened'); const blocked = get('SELECT * FROM treatments WHERE hive=? AND start<=? AND clear>?', x.id, date, date); must(!blocked, blocked && `${x.code} is withheld until ${blocked.clear} after ${blocked.product}`, 409); run('INSERT INTO harvests VALUES(?,?,?,?,?,?)', id(), x.id, date, int(b.grams, 'Grams', 100, 200000), `${x.code}-${date.replace(/-/g, '')}`, user.name) })

  route('GET', '/api/yard', 'staff', overview)
  route('GET', '/api/hives/:id', 'staff', ({ params }) => { const h = hive(params.id); return { ...shape(h), inspections: all('SELECT * FROM inspections WHERE hive=? ORDER BY date DESC, rowid DESC LIMIT 30', h.id), treatments: all('SELECT * FROM treatments WHERE hive=? ORDER BY start DESC', h.id), harvests: all('SELECT * FROM harvests WHERE hive=? ORDER BY date DESC', h.id) } })
  route('POST', '/api/apiaries', 'owner', ({ body }) => { const name = str(body.name, 'Name', 80); must(!get('SELECT 1 FROM apiaries WHERE name=?', name), 'That apiary exists', 409); const a = id(); run('INSERT INTO apiaries VALUES(?,?,?)', a, name, text(body.place, 200)); return { id: a } })
  route('POST', '/api/hives', 'staff', ({ body }) => { must(get('SELECT 1 FROM apiaries WHERE id=?', String(body.apiary)), 'Choose an apiary'); const code = str(body.code, 'Hive', 12).toUpperCase(); must(!get('SELECT 1 FROM hives WHERE code=?', code), 'That hive exists', 409); const h = id(); run('INSERT INTO hives(id,apiary,code,queen_year,due) VALUES(?,?,?,?,?)', h, body.apiary, code, body.queenYear ? int(body.queenYear, 'Queen year', 2000, 2100) : null, today()); return { id: h } })
  route('POST', '/api/hives/:id/inspect', 'staff', ({ params, body, user }) => inspect(params.id, body, user))
  route('POST', '/api/hives/:id/treat', 'staff', ({ params, body, user }) => treat(params.id, body, user))
  route('POST', '/api/hives/:id/harvest', 'staff', ({ params, body, user }) => harvest(params.id, body, user))
  route('POST', '/api/hives/:id/retire', 'owner', ({ params, user }) => { const h = hive(params.id); run('UPDATE hives SET retired=1 WHERE id=?', h.id); audit(user.name, `retired ${h.code}`) })
  route('GET', '/api/records', 'staff', () => ({ treatments: all('SELECT t.*, h.code FROM treatments t JOIN hives h ON h.id=t.hive ORDER BY start DESC'), harvests: all('SELECT x.*, h.code FROM harvests x JOIN hives h ON h.id=x.hive ORDER BY date DESC') }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'hives_due', description: 'Hives due for inspection', inputSchema: object({}), run: () => due() },
    { name: 'yard', description: 'Every hive with its state and reasons', inputSchema: object({}), run: () => overview().apiaries.map((a) => ({ apiary: a.name, hives: a.hives.map((h) => ({ code: h.code, state: h.state, why: h.why, withheldUntil: h.withheldUntil })) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Hivekeeper is running: http://localhost:${await build().listen()}`)
