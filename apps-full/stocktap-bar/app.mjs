// Stocktap Bar: count the bar before closing. Bottles with par levels, a nightly
// count by tenths walked shelf by shelf, deliveries, what was used since the
// last count, and the order to send each supplier.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, shelf TEXT NOT NULL, supplier TEXT NOT NULL, par INTEGER NOT NULL, cost INTEGER NOT NULL, have INTEGER NOT NULL DEFAULT 0, delivered INTEGER NOT NULL DEFAULT 0, counted TEXT, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS closes(id TEXT PRIMARY KEY, date TEXT UNIQUE NOT NULL, who TEXT NOT NULL, used_cost INTEGER NOT NULL, lines TEXT NOT NULL);
`
// Quantities are tenths of a bottle, so 2.5 bottles is 25.
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stocktap-bar', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3249), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { bar: 'Stocktap', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['bar', 'currency'] })
  // The bar's day runs until six in the morning.
  const tonight = () => isoDay(new Date(now().getTime() - 6 * 3600000))
  const item = (iid) => { const i = get('SELECT * FROM items WHERE id=? AND off=0', String(iid)); must(i, 'Not on the list', 404); return i }
  const view = (i) => { const done = i.counted === tonight(); const short = Math.max(0, i.par * 10 - i.have); return { ...i, done, order: done || i.counted ? Math.ceil(short / 10) : 0, stage: !done ? 'to count' : i.have < i.par * 5 ? 'low' : 'counted' } }
  const items = () => all('SELECT * FROM items WHERE off=0 ORDER BY shelf, name').map(view)
  const order = () => { const bySupplier = new Map(); for (const i of items().filter((x) => x.order)) { const list = bySupplier.get(i.supplier) ?? []; list.push({ name: i.name, bottles: i.order, cost: i.order * i.cost }); bySupplier.set(i.supplier, list) } return [...bySupplier].map(([supplier, lines]) => ({ supplier, lines, total: lines.reduce((s, l) => s + l.cost, 0) })) }
  const count = (iid, b) => { const i = item(iid); const have = int(b.tenths, 'Bottles', 0, 100000); run('UPDATE items SET have=?, counted=? WHERE id=?', have, tonight(), i.id) }
  // Closing the night works out what went since the last close, then rolls on.
  const close = (user) => tx(() => { const date = tonight(); must(!get('SELECT 1 FROM closes WHERE date=?', date), 'Tonight is already closed', 409); const list = items(); must(list.length, 'No bottles on the list', 409); const missing = list.filter((i) => !i.done); must(!missing.length, `${missing.length} still to count`, 409); const lines = []; let used = 0; for (const i of list) { const before = get('SELECT lines FROM closes ORDER BY date DESC LIMIT 1'); const last = before ? JSON.parse(before.lines).find((l) => l.id === i.id) : null; if (last) { const gone = last.have + i.delivered - i.have; lines.push({ id: i.id, name: i.name, have: i.have, used: gone }); used += Math.round((Math.max(0, gone) * i.cost) / 10) } else lines.push({ id: i.id, name: i.name, have: i.have, used: null }) } run('INSERT INTO closes VALUES(?,?,?,?,?)', id(), date, user.name, used, JSON.stringify(lines)); run('UPDATE items SET delivered=0'); audit(user.name, `closed ${date}`); emit('bar.closed', { date }) })
  const closes = () => all('SELECT * FROM closes ORDER BY date DESC LIMIT 14').map((c) => ({ ...c, lines: JSON.parse(c.lines) }))

  route('GET', '/api/bar', 'staff', () => ({ bar: setting('bar'), currency: setting('currency'), date: tonight(), items: items(), order: order(), closed: !!get('SELECT 1 FROM closes WHERE date=?', tonight()), closes: closes() }))
  route('POST', '/api/items', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM items WHERE name=?', name), 'Already on the list', 409); run('INSERT INTO items(id,name,shelf,supplier,par,cost) VALUES(?,?,?,?,?,?)', id(), name, str(body.shelf, 'Shelf', 40), text(body.supplier, 60) || 'Unassigned', int(body.par, 'Par', 0, 1000), int(body.cost || 0, 'Cost', 0, 1e7)) })
  route('POST', '/api/items/:id/count', 'staff', ({ params, body }) => count(params.id, body))
  route('POST', '/api/items/:id/delivery', 'staff', ({ params, body, user }) => { const i = item(params.id); const n = int(body.bottles, 'Bottles', 1, 1000) * 10; run('UPDATE items SET delivered=delivered+?, have=have+? WHERE id=?', n, n, i.id); audit(user.name, `took in ${n / 10} ${i.name}`) })
  route('DELETE', '/api/items/:id', 'owner', ({ params, user }) => { const i = item(params.id); run('UPDATE items SET off=1, name=name||? WHERE id=?', ` (removed ${i.id.slice(0, 4)})`, i.id); audit(user.name, `removed ${i.name}`) })
  route('POST', '/api/close', 'staff', ({ user }) => close(user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'order_list', description: 'Bottles to order, by supplier', inputSchema: object({}), run: () => order() },
    { name: 'recent_usage', description: 'Cost of stock used on each closed night', inputSchema: object({}), run: () => closes().map((c) => ({ date: c.date, used: c.used_cost / 100, closed_by: c.who })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stocktap Bar is running: http://localhost:${await build().listen()}`)
