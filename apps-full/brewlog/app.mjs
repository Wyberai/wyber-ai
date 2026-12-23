// Brewlog: batches from mash to keg. Recipes, ingredient stock drawn down when a
// batch starts, gravity readings, tank occupancy, ABV and kegs out and back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stock(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, unit TEXT NOT NULL, grams INTEGER NOT NULL, low INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS recipes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, style TEXT NOT NULL, litres INTEGER NOT NULL, og INTEGER NOT NULL, fg INTEGER NOT NULL, parts TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tanks(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, litres INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS batches(n INTEGER PRIMARY KEY AUTOINCREMENT, recipe TEXT NOT NULL REFERENCES recipes(id), litres INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'planned', tank TEXT, date TEXT NOT NULL, og INTEGER, fg INTEGER, packaged INTEGER);
CREATE TABLE IF NOT EXISTS readings(id TEXT PRIMARY KEY, batch INTEGER NOT NULL REFERENCES batches(n), gravity INTEGER NOT NULL, temp INTEGER, at INTEGER NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kegs(code TEXT PRIMARY KEY, batch INTEGER, at TEXT NOT NULL DEFAULT 'empty', since TEXT NOT NULL);
`
// Gravity is kept as points x1000 (1048 means 1.048).
export const abv = (og, fg) => (og && fg ? Math.round((og - fg) * 131.25 / 100) / 10 : null)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'brewlog', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3066), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { brewery: 'Three Larches Brewing' })
      if (process.env.SAMPLE !== 'off') {
        for (const [sid, name, unit, grams, low] of [['pale', 'Pale malt', 'kg', 200000, 50000], ['crystal', 'Crystal malt', 'kg', 25000, 5000], ['cascade', 'Cascade hops', 'g', 3000, 500], ['yeast', 'Ale yeast', 'g', 500, 100]]) run('INSERT OR IGNORE INTO stock VALUES(?,?,?,?,?)', sid, name, unit, grams, low)
        run('INSERT OR IGNORE INTO recipes VALUES(?,?,?,?,?,?,?)', 'larch', 'Larch Pale', 'Pale ale', 400, 1046, 1010, JSON.stringify([{ stock: 'pale', grams: 80000 }, { stock: 'crystal', grams: 6000 }, { stock: 'cascade', grams: 900 }, { stock: 'yeast', grams: 120 }]))
        for (const [t, l] of [['FV1', 500], ['FV2', 500], ['BT1', 1000]]) run('INSERT OR IGNORE INTO tanks VALUES(?,?,?)', t, t, l)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['brewery'] })
  const today = () => isoDay(now())

  const recipe = (r) => { const x = get('SELECT * FROM recipes WHERE id=?', String(r)); must(x, 'Choose a recipe'); return { ...x, parts: JSON.parse(x.parts) } }
  const batch = (n) => { const x = get('SELECT * FROM batches WHERE n=?', Number(n)); must(x, 'Batch not found', 404); return x }
  const needs = (r, litres) => r.parts.map((p) => { const s = get('SELECT * FROM stock WHERE id=?', p.stock); const grams = Math.round(p.grams * litres / r.litres); return { ...s, need: grams, short: Math.max(0, grams - s.grams) } })
  const shape = (b) => { const r = recipe(b.recipe); const rs = all('SELECT gravity, temp, at FROM readings WHERE batch=? ORDER BY at, rowid', b.n); const last = rs.at(-1); return { ...b, recipeName: r.name, style: r.style, target: { og: r.og, fg: r.fg }, readings: rs, gravity: last?.gravity ?? null, abv: abv(b.og, b.fg ?? last?.gravity) } }
  const batches = () => all("SELECT * FROM batches ORDER BY stage='packaged', n DESC LIMIT 50").map(shape)
  const free = (tank) => !get("SELECT 1 FROM batches WHERE tank=? AND stage IN ('fermenting','conditioning')", tank)

  // Ingredients leave the store when the mash starts, all or nothing.
  const mash = (n, user) => tx(() => {
    const b = batch(n); must(b.stage === 'planned', 'Already started', 409)
    const list = needs(recipe(b.recipe), b.litres); const short = list.filter((x) => x.short)
    must(!short.length, 'Not enough ' + short.map((x) => x.name.toLowerCase()).join(', '), 409)
    for (const x of list) run('UPDATE stock SET grams=grams-? WHERE id=?', x.need, x.id)
    run("UPDATE batches SET stage='mashing', date=? WHERE n=?", today(), b.n); audit(user.name, `mashed batch ${b.n}`)
  })
  const ferment = (n, body) => tx(() => { const b = batch(n); must(b.stage === 'mashing', 'Mash it first', 409); const t = get('SELECT * FROM tanks WHERE id=?', String(body.tank)); must(t, 'Choose a tank'); must(t.litres >= b.litres, `${t.name} holds ${t.litres} L`, 409); must(free(t.id), `${t.name} is in use`, 409); run("UPDATE batches SET stage='fermenting', tank=?, og=? WHERE n=?", t.id, int(body.og, 'Original gravity', 1010, 1150), b.n) })
  const reading = (n, body, user) => { const b = batch(n); must(['fermenting', 'conditioning'].includes(b.stage), 'Not in tank', 409); run('INSERT INTO readings VALUES(?,?,?,?,?,?)', id(), b.n, int(body.gravity, 'Gravity', 980, 1150), body.temp === '' || body.temp == null ? null : int(body.temp, 'Temperature', -5, 45), now().getTime(), user.name) }
  // Conditioning needs the gravity to have stopped moving, so nothing is bottled still working.
  const condition = (n) => tx(() => { const b = batch(n); must(b.stage === 'fermenting', 'Not fermenting', 409); const last = all('SELECT gravity, at FROM readings WHERE batch=? ORDER BY at DESC, rowid DESC LIMIT 2', b.n); must(last.length === 2 && Math.abs(last[0].gravity - last[1].gravity) <= 1 && last[0].at - last[1].at >= 864e5, 'Take two matching readings at least a day apart', 409); run("UPDATE batches SET stage='conditioning', fg=? WHERE n=?", last[0].gravity, b.n) })
  const pack = (n, codes, user) => tx(() => {
    const b = batch(n); must(b.stage === 'conditioning', 'Condition it first', 409)
    const list = [...new Set((Array.isArray(codes) ? codes : String(codes ?? '').split(',')).map((c) => c.trim().toUpperCase()).filter(Boolean))]
    must(list.length, 'List the keg codes')
    for (const code of list) { const k = get('SELECT * FROM kegs WHERE code=?', code); must(k, `No keg ${code}`, 404); must(k.at === 'empty', `Keg ${code} is not empty`, 409); run("UPDATE kegs SET batch=?, at='cellar', since=? WHERE code=?", b.n, today(), code) }
    run("UPDATE batches SET stage='packaged', tank=NULL, packaged=? WHERE n=?", list.length, b.n); audit(user.name, `packaged batch ${b.n} into ${list.length} keg(s)`); emit('batch.packaged', { batch: b.n, kegs: list.length })
  })
  const moveKeg = (code, to) => { const k = get('SELECT * FROM kegs WHERE code=?', String(code).toUpperCase()); must(k, 'Keg not found', 404); const where = str(to, 'Where', 80); must(where !== 'empty' || k.at !== 'empty', 'It is already empty', 409); must(where === 'empty' || k.batch, 'An empty keg cannot go out', 409); run('UPDATE kegs SET at=?, batch=CASE WHEN ?=\'empty\' THEN NULL ELSE batch END, since=? WHERE code=?', where, where, today(), k.code) }
  const kegs = () => all('SELECT k.*, r.name beer FROM kegs k LEFT JOIN batches b ON b.n=k.batch LEFT JOIN recipes r ON r.id=b.recipe ORDER BY k.code')
  const overview = () => ({ batches: batches(), tanks: all('SELECT * FROM tanks ORDER BY name').map((t) => ({ ...t, batch: batches().find((b) => b.tank === t.id && b.stage !== 'packaged') ?? null })), recipes: all('SELECT id FROM recipes ORDER BY name').map((r) => recipe(r.id)), stock: all('SELECT * FROM stock ORDER BY name'), today: today() })

  route('GET', '/api/brewery', 'staff', overview)
  route('POST', '/api/batches', 'staff', ({ body }) => { const r = recipe(body.recipe); return { number: Number(run('INSERT INTO batches(recipe,litres,date) VALUES(?,?,?)', r.id, int(body.litres ?? r.litres, 'Litres', 5, 100000), day(body.date)).lastInsertRowid) } })
  route('GET', '/api/batches/:n', 'staff', ({ params }) => { const b = batch(params.n); return { ...shape(b), needs: needs(recipe(b.recipe), b.litres) } })
  route('POST', '/api/batches/:n/mash', 'staff', ({ params, user }) => mash(params.n, user))
  route('POST', '/api/batches/:n/ferment', 'staff', ({ params, body }) => ferment(params.n, body))
  route('POST', '/api/batches/:n/reading', 'staff', ({ params, body, user }) => reading(params.n, body, user))
  route('POST', '/api/batches/:n/condition', 'staff', ({ params }) => condition(params.n))
  route('POST', '/api/batches/:n/package', 'staff', ({ params, body, user }) => pack(params.n, body.kegs, user))
  route('GET', '/api/kegs', 'staff', kegs)
  route('POST', '/api/kegs', 'owner', ({ body }) => tx(() => { const count = int(body.count, 'How many', 1, 500), start = get('SELECT COUNT(*) n FROM kegs').n; for (let i = 1; i <= count; i++) run('INSERT INTO kegs(code,since) VALUES(?,?)', `K${String(start + i).padStart(3, '0')}`, today()) }))
  route('POST', '/api/kegs/:code/move', 'staff', ({ params, body }) => moveKeg(params.code, body.to))
  route('POST', '/api/stock/:id/receive', 'staff', ({ params, body, user }) => { const r = run('UPDATE stock SET grams=grams+? WHERE id=?', int(body.grams, 'Grams', 1, 1e9), params.id); must(r.changes, 'Not in stock list', 404); audit(user.name, 'received stock') })
  route('POST', '/api/stock', 'owner', ({ body }) => { const name = str(body.name, 'Ingredient', 80); must(!get('SELECT 1 FROM stock WHERE name=?', name), 'Already listed', 409); run('INSERT INTO stock VALUES(?,?,?,?,?)', id(), name, body.unit === 'g' ? 'g' : 'kg', int(body.grams ?? 0, 'Grams', 0, 1e9), int(body.low ?? 0, 'Low mark', 0, 1e9)) })
  route('POST', '/api/recipes', 'owner', ({ body }) => { must(Array.isArray(body.parts) && body.parts.length, 'Add ingredients'); const parts = body.parts.map((p) => { must(get('SELECT 1 FROM stock WHERE id=?', String(p.stock)), 'Unknown ingredient'); return { stock: p.stock, grams: int(p.grams, 'Grams', 1, 1e9) } }); const name = str(body.name, 'Name', 80); must(!get('SELECT 1 FROM recipes WHERE name=?', name), 'That recipe exists', 409); run('INSERT INTO recipes VALUES(?,?,?,?,?,?,?)', id(), name, str(body.style, 'Style', 60), int(body.litres, 'Litres', 5, 100000), int(body.og, 'Original gravity', 1010, 1150), int(body.fg, 'Final gravity', 980, 1060), JSON.stringify(parts)) })
  route('POST', '/api/tanks', 'owner', ({ body }) => { const name = str(body.name, 'Tank', 20); must(!get('SELECT 1 FROM tanks WHERE name=?', name), 'That tank exists', 409); run('INSERT INTO tanks VALUES(?,?,?)', id(), name, int(body.litres, 'Litres', 5, 100000)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'batches', description: 'Batches with stage, gravity and ABV', inputSchema: object({}), run: () => batches().map(({ readings, ...b }) => b) },
    { name: 'stock', description: 'Ingredient stock in grams', inputSchema: object({}), run: () => all('SELECT * FROM stock ORDER BY name') },
    { name: 'kegs', description: 'Where each keg is', inputSchema: object({}), run: () => kegs() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Brewlog is running: http://localhost:${await build().listen()}`)
