// Greenhouse Log: propagation. Crops with their timings, sowings worked back from
// a sale date, germination counts, potting on, losses and bench space.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS crops(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, germ INTEGER NOT NULL, pot INTEGER NOT NULL, ready INTEGER NOT NULL, rate INTEGER NOT NULL, cells INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS benches(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, trays INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS batches(n INTEGER PRIMARY KEY AUTOINCREMENT, crop TEXT NOT NULL REFERENCES crops(id), bench TEXT NOT NULL REFERENCES benches(id), trays INTEGER NOT NULL, sown TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'sown', seeds INTEGER NOT NULL, up INTEGER, plants INTEGER, sold INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, batch INTEGER NOT NULL REFERENCES batches(n), what TEXT NOT NULL, date TEXT NOT NULL, who TEXT NOT NULL);
`
// Work back from the day the plants must be ready.
export const plan = (crop, readyBy, wanted) => {
  const sow = addDays(readyBy, -crop.ready)
  const seeds = Math.ceil(wanted / (crop.rate / 100))
  return { sow, germinated: addDays(sow, crop.germ), potOn: addDays(sow, crop.pot), seeds, trays: Math.ceil(seeds / crop.cells) }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'greenhouse-log', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3075), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { nursery: 'Foxglove Nursery' })
      if (process.env.SAMPLE !== 'off') {
        for (const c of [['tomato', 'Tomato', 8, 21, 56, 90, 72], ['basil', 'Basil', 7, 20, 42, 80, 104], ['lupin', 'Lupin', 14, 35, 90, 70, 40], ['lettuce', 'Lettuce', 5, 14, 35, 92, 104]]) run('INSERT OR IGNORE INTO crops VALUES(?,?,?,?,?,?,?)', ...c)
        for (const [b, t] of [['Heated bench', 20], ['Cold frame', 30], ['Tunnel', 60]]) run('INSERT OR IGNORE INTO benches VALUES(?,?,?)', b, b, t)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['nursery'] })
  const today = () => isoDay(now())

  const crop = (c) => { const x = get('SELECT * FROM crops WHERE id=?', String(c)); must(x, 'Choose a crop'); return x }
  const batch = (n) => { const x = get('SELECT * FROM batches WHERE n=?', Number(n)); must(x, 'Sowing not found', 404); return x }
  const used = (bench) => get("SELECT COALESCE(SUM(trays),0) n FROM batches WHERE bench=? AND stage NOT IN ('finished')", bench).n
  const benchFor = (bid, trays) => { const b = get('SELECT * FROM benches WHERE id=?', String(bid)); must(b, 'Choose a bench'); must(used(b.id) + trays <= b.trays, `${b.name} has room for ${b.trays - used(b.id)} more tray(s)`, 409); return b }
  const log = (n, what, user) => run('INSERT INTO events VALUES(?,?,?,?,?)', id(), n, what, today(), user.name)
  const next = (b) => {
    const c = crop(b.crop)
    if (b.stage === 'sown') return { task: 'Count germination', due: addDays(b.sown, c.germ) }
    if (b.stage === 'germinated') return { task: 'Pot on', due: addDays(b.sown, c.pot) }
    if (b.stage === 'potted on') return { task: 'Check ready', due: addDays(b.sown, c.ready) }
    return null
  }
  const shape = (b) => { const c = crop(b.crop), t = next(b); return { ...b, crop: c.name, cells: c.cells, task: t?.task ?? null, due: t?.due ?? null, late: !!t && t.due < today(), germination: b.up == null ? null : Math.round(b.up / b.seeds * 100), expected: c.rate, available: b.stage === 'ready' ? b.plants - b.sold : 0 } }
  const batches = () => all("SELECT * FROM batches WHERE stage<>'finished' ORDER BY n DESC").map(shape)
  const overview = () => ({ today: today(), batches: batches(), benches: all('SELECT * FROM benches ORDER BY name').map((b) => ({ ...b, used: used(b.id) })), crops: all('SELECT * FROM crops ORDER BY name') })

  const sow = (b, user) => tx(() => { const c = crop(b.crop), seeds = int(b.seeds, 'Seeds', 1, 1e6), trays = Math.ceil(seeds / c.cells), bench = benchFor(b.bench, trays); const date = b.date ? day(b.date) : today(); must(date <= today(), 'Log a sowing on or after the day'); const n = Number(run('INSERT INTO batches(crop,bench,trays,sown,seeds) VALUES(?,?,?,?,?)', c.id, bench.id, trays, date, seeds).lastInsertRowid); log(n, `Sowed ${seeds} seeds`, user); return { number: n, trays } })
  const germinate = (n, count, user) => tx(() => { const b = batch(n); must(b.stage === 'sown', 'Already counted', 409); const up = int(count, 'Seedlings up', 0, b.seeds); run("UPDATE batches SET stage=?, up=?, plants=? WHERE n=?", up ? 'germinated' : 'finished', up, up, b.n); log(b.n, `${up} of ${b.seeds} came up`, user); if (up / b.seeds * 100 < crop(b.crop).rate - 20) emit('germination.poor', { sowing: b.n, up, seeds: b.seeds }) })
  const potOn = (n, body, user) => tx(() => { const b = batch(n); must(b.stage === 'germinated', 'Not waiting to be potted on', 409); const plants = int(body.plants, 'Plants potted', 1, b.plants), trays = int(body.trays, 'Trays or crates', 1, 10000); run("UPDATE batches SET stage='potted on', trays=0 WHERE n=?", b.n); const bench = benchFor(body.bench, trays); run('UPDATE batches SET plants=?, trays=?, bench=? WHERE n=?', plants, trays, bench.id, b.n); log(b.n, `Potted on ${plants} into ${bench.name}`, user) })
  const ready = (n, user) => tx(() => { const b = batch(n); must(b.stage === 'potted on', 'Pot them on first', 409); run("UPDATE batches SET stage='ready' WHERE n=?", b.n); log(b.n, 'Ready to sell', user) })
  const remove = (n, body, user, kind) => tx(() => { const b = batch(n); must(b.plants != null && b.stage !== 'finished', 'Count germination first', 409); if (kind === 'sell') must(b.stage === 'ready', 'Not ready yet', 409); const count = int(body.count, 'How many', 1, b.plants - b.sold); if (kind === 'sell') run('UPDATE batches SET sold=sold+? WHERE n=?', count, b.n); else run('UPDATE batches SET plants=plants-? WHERE n=?', count, b.n); const after = batch(n); if (after.plants - after.sold === 0) run("UPDATE batches SET stage='finished', trays=0 WHERE n=?", b.n); log(b.n, kind === 'sell' ? `Sold ${count}` : `Lost ${count}: ${str(body.why, 'Why', 200)}`, user) })

  route('GET', '/api/glasshouse', 'staff', overview)
  route('GET', '/api/batches/:n', 'staff', ({ params }) => ({ ...shape(batch(params.n)), events: all('SELECT * FROM events WHERE batch=? ORDER BY rowid', Number(params.n)) }))
  route('GET', '/api/plan', 'staff', ({ query }) => { const c = crop(query.crop), readyBy = day(query.ready); const p = plan(c, readyBy, int(Number(query.wanted), 'Plants wanted', 1, 1e6)); return { ...p, tooLate: p.sow < today() } })
  route('POST', '/api/batches', 'staff', ({ body, user }) => sow(body, user))
  route('POST', '/api/batches/:n/germinate', 'staff', ({ params, body, user }) => germinate(params.n, body.up, user))
  route('POST', '/api/batches/:n/pot', 'staff', ({ params, body, user }) => potOn(params.n, body, user))
  route('POST', '/api/batches/:n/ready', 'staff', ({ params, user }) => ready(params.n, user))
  route('POST', '/api/batches/:n/loss', 'staff', ({ params, body, user }) => remove(params.n, body, user, 'loss'))
  route('POST', '/api/batches/:n/sell', 'staff', ({ params, body, user }) => remove(params.n, body, user, 'sell'))
  route('POST', '/api/crops', 'owner', ({ body }) => { const name = str(body.name, 'Crop', 60); must(!get('SELECT 1 FROM crops WHERE name=?', name), 'That crop exists', 409); const germ = int(body.germ, 'Days to germinate', 1, 365), pot = int(body.pot, 'Days to pot on', germ + 1, 700), rdy = int(body.ready, 'Days to ready', pot + 1, 1000); run('INSERT INTO crops VALUES(?,?,?,?,?,?,?)', id(), name, germ, pot, rdy, int(body.rate, 'Expected germination %', 1, 100), int(body.cells, 'Cells a tray', 1, 1000)) })
  route('POST', '/api/benches', 'owner', ({ body }) => { const name = str(body.name, 'Bench', 60); must(!get('SELECT 1 FROM benches WHERE name=?', name), 'That bench exists', 409); run('INSERT INTO benches VALUES(?,?,?)', id(), name, int(body.trays, 'Trays', 1, 10000)) })
  route('GET', '/api/public/available', 'anyone', () => ({ nursery: setting('nursery'), plants: all("SELECT c.name, SUM(b.plants-b.sold) n FROM batches b JOIN crops c ON c.id=b.crop WHERE b.stage='ready' GROUP BY c.name HAVING n>0 ORDER BY c.name") }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'jobs_due', description: 'Sowings with a task due today or late', inputSchema: object({}), run: () => batches().filter((b) => b.due && b.due <= today()).map((b) => ({ sowing: b.n, crop: b.crop, task: b.task, due: b.due })) },
    { name: 'sowings', description: 'Live sowings with germination and availability', inputSchema: object({}), run: () => batches() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Greenhouse Log is running: http://localhost:${await build().listen()}`)
