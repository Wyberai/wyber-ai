// Farmbook: fields and their seasons. Rotation warnings, spray records with
// waiting periods that block harvest, weather-held tasks, yields and margins.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS fields(id TEXT PRIMARY KEY, name TEXT NOT NULL, hectares REAL NOT NULL, soil TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS crops(id TEXT PRIMARY KEY, field_id TEXT NOT NULL REFERENCES fields(id), crop TEXT NOT NULL, family TEXT NOT NULL, sown TEXT NOT NULL, harvested TEXT, tonnes REAL, price INTEGER);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, field_id TEXT NOT NULL REFERENCES fields(id), title TEXT NOT NULL, due TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'planned', dry INTEGER NOT NULL DEFAULT 0, done_on TEXT, done_by TEXT);
CREATE TABLE IF NOT EXISTS sprays(id TEXT PRIMARY KEY, crop_id TEXT NOT NULL REFERENCES crops(id), date TEXT NOT NULL, product TEXT NOT NULL, rate TEXT NOT NULL, wait_days INTEGER NOT NULL, wind INTEGER NOT NULL, operator TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS costs(id TEXT PRIMARY KEY, crop_id TEXT NOT NULL REFERENCES crops(id), what TEXT NOT NULL, amount INTEGER NOT NULL);
`
export const FAMILIES = ['cereal', 'brassica', 'legume', 'potato', 'root', 'grass', 'allium']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'farmbook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3031), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { farm: 'Low Meadow Farm', currency: 'USD', gap: '2' })
      if (process.env.SAMPLE !== 'off') for (const f of [['f1', 'Top Acre', 6.2, 'loam'], ['f2', 'River Field', 9.8, 'silt'], ['f3', 'Barn Paddock', 3.1, 'clay loam']]) run('INSERT OR IGNORE INTO fields VALUES(?,?,?,?)', ...f)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['farm', 'currency', 'gap'] })
  const today = () => isoDay(now())

  const field = (fid) => { const f = get('SELECT * FROM fields WHERE id=?', String(fid)); must(f, 'Field not found', 404); return f }
  const crop = (cid) => { const c = get('SELECT * FROM crops WHERE id=?', String(cid)); must(c, 'Crop not found', 404); return c }
  const current = (fid) => get('SELECT * FROM crops WHERE field_id=? AND harvested IS NULL', fid)
  // The latest safe-to-harvest date across every spray on the crop.
  const clearFrom = (cid) => all('SELECT date, wait_days FROM sprays WHERE crop_id=?', cid).map((s) => addDays(s.date, s.wait_days)).sort().pop() ?? null
  const money = (c) => {
    const f = field(c.field_id)
    const spent = get('SELECT COALESCE(SUM(amount),0) n FROM costs WHERE crop_id=?', c.id).n
    const income = c.tonnes != null ? Math.round(c.tonnes * c.price) : null
    return { spent, income, margin: income == null ? null : income - spent, yieldPerHa: c.tonnes != null ? Math.round(c.tonnes / f.hectares * 100) / 100 : null }
  }
  const history = (fid) => all('SELECT * FROM crops WHERE field_id=? ORDER BY sown DESC', fid).map((c) => ({ ...c, ...money(c), clearFrom: clearFrom(c.id) }))
  const fields = () => all('SELECT * FROM fields ORDER BY name').map((f) => { const c = current(f.id); return { ...f, crop: c ? { id: c.id, crop: c.crop, family: c.family, sown: c.sown, clearFrom: clearFrom(c.id) } : null, openTasks: get("SELECT COUNT(*) n FROM tasks WHERE field_id=? AND state<>'logged'", f.id).n } })

  function sow(fid, b, user) {
    return tx(() => {
      const f = field(fid)
      must(!current(f.id), `${f.name} still has a crop in it`, 409)
      must(FAMILIES.includes(b.family), 'Choose a crop family')
      const sown = day(b.sown)
      // Growing the same family too soon builds up disease; grass is exempt.
      const gap = Number(setting('gap'))
      const last = get('SELECT * FROM crops WHERE field_id=? AND family=? ORDER BY sown DESC', f.id, b.family)
      const years = last ? (new Date(sown) - new Date(last.sown)) / (365.25 * 864e5) : Infinity
      const soon = b.family !== 'grass' && years < gap
      must(!soon || b.anyway === true, `${f.name} grew ${last?.crop} (${b.family}) in ${last?.sown.slice(0, 4)}. Leave ${gap} years between.`, 409)
      const cid = id()
      run('INSERT INTO crops(id,field_id,crop,family,sown) VALUES(?,?,?,?,?)', cid, f.id, str(b.crop, 'Crop', 80), b.family, sown)
      if (soon) audit(user.name, `sowed ${b.crop} on ${f.name} against the rotation`)
      return { id: cid }
    })
  }
  const spray = (cid, b, user) => tx(() => {
    const c = crop(cid)
    must(!c.harvested, 'That crop has been harvested', 409)
    const date = day(b.date), wind = int(b.wind, 'Wind (km/h)', 0, 100)
    must(date <= today() && date >= c.sown, 'The date must be between sowing and today')
    must(wind <= 15, 'Too windy to spray: over 15 km/h', 409)
    run('INSERT INTO sprays VALUES(?,?,?,?,?,?,?,?)', id(), c.id, date, str(b.product, 'Product', 120), str(b.rate, 'Rate', 60), int(b.waitDays, 'Days before harvest', 0, 365), wind, user.name)
  })
  const harvest = (cid, b, user) => tx(() => {
    const c = crop(cid)
    must(!c.harvested, 'Already harvested', 409)
    const date = day(b.date)
    must(date <= today() && date > c.sown, 'The date must be after sowing and not in the future')
    const clear = clearFrom(c.id)
    must(!clear || date >= clear, `A spray waiting period runs until ${clear}`, 409)
    const tonnes = Number(b.tonnes)
    must(tonnes >= 0 && tonnes < 100000, 'Enter the tonnes harvested')
    run('UPDATE crops SET harvested=?, tonnes=?, price=? WHERE id=?', date, tonnes, int(b.price, 'Price a tonne', 0, 1e9), c.id)
    audit(user.name, `harvested ${c.crop}`)
    emit('crop.harvested', { crop: c.crop, tonnes })
  })
  const tasks = () => all("SELECT t.*, f.name field FROM tasks t JOIN fields f ON f.id=t.field_id ORDER BY t.state='logged', t.due LIMIT 300").map((t) => ({ ...t, late: t.state !== 'logged' && t.due < today() }))
  const addTask = (b) => { const f = field(b.fieldId); run('INSERT INTO tasks(id,field_id,title,due,dry) VALUES(?,?,?,?,?)', id(), f.id, str(b.title, 'Task', 160), day(b.due), b.dry && b.dry !== 'false' ? 1 : 0) }
  const move = (tid, b, user) => tx(() => {
    const t = get('SELECT * FROM tasks WHERE id=?', tid)
    must(t, 'Task not found', 404)
    must(t.state !== 'logged', 'Already logged', 409)
    if (b.state === 'under way') must(!t.dry || b.dryToday === true, 'This job needs dry ground. Confirm it is dry.', 409)
    must(['ready', 'under way', 'logged'].includes(b.state), 'Unknown state')
    run('UPDATE tasks SET state=?, done_on=?, done_by=? WHERE id=?', b.state, b.state === 'logged' ? today() : null, b.state === 'logged' ? user.name : null, t.id)
  })

  route('GET', '/api/fields', 'staff', fields)
  route('POST', '/api/fields', 'owner', ({ body }) => { const ha = Number(body.hectares); must(ha > 0 && ha < 100000, 'Enter the area in hectares'); run('INSERT INTO fields VALUES(?,?,?,?)', id(), str(body.name, 'Name', 80), ha, text(body.soil, 60)) })
  route('GET', '/api/fields/:id', 'staff', ({ params }) => { const f = field(params.id); const c = current(f.id); return { ...f, history: history(f.id), sprays: all('SELECT s.*, c.crop FROM sprays s JOIN crops c ON c.id=s.crop_id WHERE c.field_id=? ORDER BY s.date DESC', f.id), costs: c ? all('SELECT what, amount FROM costs WHERE crop_id=?', c.id) : [] } })
  route('POST', '/api/fields/:id/sow', 'staff', ({ params, body, user }) => sow(params.id, body, user))
  route('POST', '/api/crops/:id/spray', 'staff', ({ params, body, user }) => spray(params.id, body, user))
  route('POST', '/api/crops/:id/cost', 'staff', ({ params, body }) => { const c = crop(params.id); run('INSERT INTO costs VALUES(?,?,?,?)', id(), c.id, str(body.what, 'What', 120), int(body.amount, 'Amount', 1, 1e10)) })
  route('POST', '/api/crops/:id/harvest', 'owner', ({ params, body, user }) => harvest(params.id, body, user))
  route('GET', '/api/tasks', 'staff', tasks)
  route('POST', '/api/tasks', 'staff', ({ body }) => addTask(body))
  route('POST', '/api/tasks/:id/move', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('GET', '/api/seasons', 'owner', () => all('SELECT * FROM crops WHERE harvested IS NOT NULL ORDER BY harvested DESC').map((c) => ({ year: c.harvested.slice(0, 4), field: field(c.field_id).name, crop: c.crop, tonnes: c.tonnes, ...money(c) })))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'fields', description: 'Fields with the crop growing and the date harvest is allowed from', inputSchema: object({}), run: () => fields() },
    { name: 'farm_tasks', description: 'Field jobs and their state', inputSchema: object({}), run: () => tasks() },
    { name: 'plan_task', description: 'Add a job for a field (due YYYY-MM-DD)', inputSchema: object({ fieldId: s, title: s, due: s }, ['fieldId', 'title', 'due']), run: (a) => { addTask(a); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Farmbook is running: http://localhost:${await build().listen()}`)
