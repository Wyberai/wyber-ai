// Cellarman: bar stock. Lines with par levels, deliveries, counts that expose
// loss against the till, reorder by supplier and the value of what is on hand.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, area TEXT NOT NULL, supplier TEXT NOT NULL, unit TEXT NOT NULL, cost INTEGER NOT NULL, par INTEGER NOT NULL, pack INTEGER NOT NULL, on_hand INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, supplier TEXT NOT NULL, items TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'sent', date TEXT NOT NULL, received TEXT);
CREATE TABLE IF NOT EXISTS counts(id TEXT PRIMARY KEY, date TEXT NOT NULL, who TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS count_rows(count TEXT NOT NULL REFERENCES counts(id), line TEXT NOT NULL REFERENCES lines(id), expected INTEGER NOT NULL, counted INTEGER, sold INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(count, line));
`
// Quantities are tenths of a unit, so part bottles and kegs can be counted.
export const toTenths = (v, label) => { const n = Math.round(Number(v) * 10); must(Number.isFinite(n) && n >= 0 && n <= 1e7, `${label} must be 0 or more`); return n }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cellarman', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3077), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { bar: 'The Lamplighter', currency: 'USD' })
      if (process.env.SAMPLE !== 'off') for (const [lid, name, area, supplier, unit, cost, par, pack, on] of [['lager', 'House lager keg', 'Cellar', 'Northern Brewers', 'keg', 11000, 60, 10, 40], ['ale', 'Pale ale keg', 'Cellar', 'Northern Brewers', 'keg', 12500, 40, 10, 40], ['gin', 'Dry gin', 'Spirits', 'City Wines', 'bottle', 1800, 120, 60, 55], ['vodka', 'Vodka', 'Spirits', 'City Wines', 'bottle', 1500, 120, 60, 130], ['tonic', 'Tonic cans', 'Mixers', 'Fizz Co', 'case', 900, 80, 10, 20]]) run('INSERT OR IGNORE INTO lines VALUES(?,?,?,?,?,?,?,?,?)', lid, name, area, supplier, unit, cost, par, pack, on)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['bar', 'currency'] })
  const today = () => isoDay(now())

  const line = (l) => { const x = get('SELECT * FROM lines WHERE id=?', String(l)); must(x, 'Line not found', 404); return x }
  const onOrder = (lid) => all("SELECT items FROM orders WHERE stage='sent'").reduce((n, o) => n + (JSON.parse(o.items).find((i) => i.line === lid)?.qty ?? 0), 0)
  const value = (tenths, cost) => Math.round(tenths * cost / 10)
  const stock = () => all('SELECT * FROM lines ORDER BY area, name').map((l) => { const coming = onOrder(l.id); const short = l.par - l.on_hand - coming; const order = short > 0 ? Math.ceil(short / l.pack) * l.pack : 0; return { ...l, coming, order, status: order ? 'reorder' : coming ? 'on the way' : l.on_hand >= l.par ? 'full' : 'running', value: value(l.on_hand, l.cost) } })
  const openCount = () => get('SELECT * FROM counts WHERE closed=0')
  const countView = (c) => { const rows = all('SELECT r.*, l.name, l.area, l.unit, l.cost FROM count_rows r JOIN lines l ON l.id=r.line WHERE count=? ORDER BY l.area, l.name', c.id).map((r) => { const variance = r.counted == null ? null : r.counted - (r.expected - r.sold); return { ...r, variance, varianceValue: variance == null ? null : value(variance, r.cost) } }); return { ...c, rows, loss: rows.reduce((n, r) => n + Math.min(0, r.varianceValue ?? 0), 0) } }

  const startCount = (user) => tx(() => { must(!openCount(), 'A count is already open', 409); const cid = id(); run('INSERT INTO counts(id,date,who,at) VALUES(?,?,?,?)', cid, today(), user.name, now().getTime()); for (const l of all('SELECT * FROM lines')) run('INSERT INTO count_rows(count,line,expected) VALUES(?,?,?)', cid, l.id, l.on_hand); return { id: cid } })
  const enter = (b) => { const c = openCount(); must(c, 'No count is open', 409); const r = run('UPDATE count_rows SET counted=?, sold=? WHERE count=? AND line=?', toTenths(b.counted, 'Counted'), toTenths(b.sold || 0, 'Sold'), c.id, String(b.line)); must(r.changes, 'That line is not in this count', 404) }
  // Closing replaces the book figure with what is really on the shelf.
  const closeCount = (user) => tx(() => { const c = openCount(); must(c, 'No count is open', 409); const v = countView(c); const missing = v.rows.filter((r) => r.counted == null); must(!missing.length, `${missing.length} line(s) not counted yet`, 409); for (const r of v.rows) run('UPDATE lines SET on_hand=? WHERE id=?', r.counted, r.line); run('UPDATE counts SET closed=1 WHERE id=?', c.id); audit(user.name, 'closed a stock count'); emit('count.closed', { loss: v.loss }); return { loss: v.loss } })
  const order = (supplier, user) => tx(() => { const items = stock().filter((l) => l.supplier === supplier && l.order).map((l) => ({ line: l.id, name: l.name, unit: l.unit, qty: l.order, cost: l.cost })); must(items.length, 'Nothing to order from them', 409); run('INSERT INTO orders(id,supplier,items,date) VALUES(?,?,?,?)', id(), supplier, JSON.stringify(items), today()); audit(user.name, `ordered from ${supplier}`); emit('order.placed', { supplier }) })
  const receive = (oid, b, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); must(o.stage === 'sent', 'Already received', 409); must(!openCount(), 'Finish the open count first', 409); const items = JSON.parse(o.items).map((i) => ({ ...i, got: b.got?.[i.line] == null ? i.qty : toTenths(b.got[i.line], i.name) })); for (const i of items) run('UPDATE lines SET on_hand=on_hand+? WHERE id=?', i.got, i.line); run("UPDATE orders SET stage='received', received=?, items=? WHERE id=?", today(), JSON.stringify(items), o.id); audit(user.name, `received delivery from ${o.supplier}`) })
  const orders = () => all('SELECT * FROM orders ORDER BY stage DESC, rowid DESC LIMIT 30').map((o) => { const items = JSON.parse(o.items); return { ...o, items, total: items.reduce((n, i) => n + value(i.qty, i.cost), 0), short: items.some((i) => i.got != null && i.got < i.qty) } })

  route('GET', '/api/stock', 'staff', () => { const s = stock(); const c = openCount(); return { lines: s, total: s.reduce((n, l) => n + l.value, 0), count: c ? countView(c) : null, orders: orders() } })
  route('GET', '/api/counts', 'staff', () => all('SELECT * FROM counts WHERE closed=1 ORDER BY at DESC LIMIT 20').map(countView))
  route('POST', '/api/lines', 'owner', ({ body }) => { const name = str(body.name, 'Line', 80); must(!get('SELECT 1 FROM lines WHERE name=?', name), 'That line exists', 409); run('INSERT INTO lines(id,name,area,supplier,unit,cost,par,pack) VALUES(?,?,?,?,?,?,?,?)', id(), name, str(body.area, 'Area', 40), str(body.supplier, 'Supplier', 80), str(body.unit, 'Unit', 20), int(body.cost, 'Cost', 0, 1e9), toTenths(body.par, 'Par'), Math.max(1, toTenths(body.pack, 'Pack'))) })
  route('POST', '/api/count', 'staff', ({ user }) => startCount(user))
  route('POST', '/api/count/row', 'staff', ({ body }) => enter(body))
  route('POST', '/api/count/close', 'staff', ({ user }) => closeCount(user))
  route('POST', '/api/orders', 'owner', ({ body, user }) => order(str(body.supplier, 'Supplier', 80), user))
  route('POST', '/api/orders/:id/receive', 'staff', ({ params, body, user }) => receive(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'stock', description: 'Stock on hand (tenths of a unit) and what to reorder', inputSchema: object({}), run: () => stock().map((l) => ({ name: l.name, unit: l.unit, onHand: l.on_hand / 10, status: l.status, order: l.order / 10, supplier: l.supplier })) },
    { name: 'last_count', description: 'Variance from the most recent closed count', inputSchema: object({}), run: () => { const c = get('SELECT * FROM counts WHERE closed=1 ORDER BY at DESC'); return c ? countView(c).rows.map((r) => ({ name: r.name, variance: r.variance / 10, value: r.varianceValue })) : [] } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cellarman is running: http://localhost:${await build().listen()}`)
