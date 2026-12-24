// Marketday Till: sales on the stall. A tap-to-add till with stock counts, a day
// opened with a float, cash counted at the end against what should be there,
// and the takings banked.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, stock INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS days(id TEXT PRIMARY KEY, date TEXT NOT NULL, market TEXT NOT NULL, float_ INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open', counted INTEGER, note TEXT NOT NULL DEFAULT '', opened INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, day TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE, total INTEGER NOT NULL, method TEXT NOT NULL, lines TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, void_ INTEGER NOT NULL DEFAULT 0, ref TEXT UNIQUE);
`
const METHODS = ['cash', 'card', 'transfer']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'marketday-till', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3283), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { stall: 'Marketday Till', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['stall', 'currency'] })
  const today = () => isoDay(now())
  const products = () => all('SELECT * FROM products WHERE active=1 ORDER BY name')
  const view = (d) => { const sales = all('SELECT * FROM sales WHERE day=? ORDER BY at DESC, rowid DESC', d.id).map((s) => ({ ...s, lines: JSON.parse(s.lines) })); const live = sales.filter((s) => !s.void_); const by = Object.fromEntries(METHODS.map((m) => [m, live.filter((s) => s.method === m).reduce((t, s) => t + s.total, 0)])); const sold = {}; for (const s of live) for (const l of s.lines) sold[l.name] = (sold[l.name] ?? 0) + l.qty; const expected = d.float_ + by.cash; return { ...d, stage: d.state, sales, by, total: live.reduce((t, s) => t + s.total, 0), expected, difference: d.counted === null ? null : d.counted - expected, sold: Object.entries(sold).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value) } }
  const openDay = () => get("SELECT * FROM days WHERE state='open' LIMIT 1")
  const day = (did) => { const d = get('SELECT * FROM days WHERE id=?', String(did)); must(d, 'Market day not found', 404); return d }
  // Prices come from the list, never from the phone. A sale queued offline and
  // sent twice is only recorded once, by its reference.
  const sell = (b, user) => tx(() => { const d = openDay(); must(d, 'Open the till first', 409); must(METHODS.includes(b.method), 'Cash, card or transfer?'); const ref = b.ref ? str(b.ref, 'Reference', 40) : null; if (ref && get('SELECT 1 FROM sales WHERE ref=?', ref)) return { again: true }; const items = Array.isArray(b.items) ? b.items : []; must(items.length >= 1 && items.length <= 50, 'Add something to the sale'); const lines = items.map((i) => { const p = get('SELECT * FROM products WHERE id=? AND active=1', String(i.id)); must(p, 'No longer on the list', 404); const qty = int(i.qty, 'Quantity', 1, 999); must(p.stock === null || p.stock >= qty, `Only ${p.stock} ${p.name} left`, 409); run('UPDATE products SET stock=stock-? WHERE id=? AND stock IS NOT NULL', qty, p.id); return { id: p.id, name: p.name, price: p.price, qty } }); const total = lines.reduce((t, l) => t + l.price * l.qty, 0); run('INSERT INTO sales(id,day,total,method,lines,who,at,ref) VALUES(?,?,?,?,?,?,?,?)', id(), d.id, total, b.method, JSON.stringify(lines), user.name, now().getTime(), ref); emit('sale.made', { total, method: b.method }); return { total } })
  const voidSale = (sid, user) => tx(() => { const s = get('SELECT s.*, d.state FROM sales s JOIN days d ON d.id=s.day WHERE s.id=?', String(sid)); must(s, 'Sale not found', 404); must(s.state === 'open' && !s.void_, 'That sale cannot be voided', 409); run('UPDATE sales SET void_=1 WHERE id=?', s.id); for (const l of JSON.parse(s.lines)) run('UPDATE products SET stock=stock+? WHERE id=? AND stock IS NOT NULL', l.qty, l.id); audit(user.name, 'voided a sale') })

  route('GET', '/api/till', 'staff', () => { const d = openDay(); return { today: today(), currency: setting('currency'), methods: METHODS, products: products(), day: d ? view(d) : null, past: all("SELECT * FROM days WHERE state<>'open' ORDER BY opened DESC LIMIT 20").map(view) } })
  route('POST', '/api/days', 'staff', ({ body }) => { must(!openDay(), 'The till is already open', 409); run('INSERT INTO days(id,date,market,float_,opened) VALUES(?,?,?,?,?)', id(), today(), str(body.market, 'Which market', 60), int(body.float || 0, 'Float', 0, 1e8), now().getTime()) })
  route('POST', '/api/sales', 'staff', ({ body, user }) => sell(body, user))
  route('POST', '/api/sales/:id/void', 'staff', ({ params, user }) => voidSale(params.id, user))
  route('POST', '/api/days/:id/count', 'staff', ({ params, body, user }) => { const d = day(params.id); must(d.state !== 'banked', 'Already banked', 409); run("UPDATE days SET state='counted', counted=?, note=? WHERE id=?", int(body.counted, 'Cash in the tin', 0, 1e9), text(body.note, 200), d.id); audit(user.name, 'counted the till') })
  route('POST', '/api/days/:id/bank', 'owner', ({ params, user }) => { const d = day(params.id); must(d.state === 'counted', 'Count it first', 409); run("UPDATE days SET state='banked' WHERE id=?", d.id); audit(user.name, 'marked takings banked') })
  route('POST', '/api/products', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); const price = int(body.price, 'Price', 1, 1e7); const stock = body.stock === '' || body.stock == null ? null : int(body.stock, 'Stock', 0, 1e6); run('INSERT INTO products(id,name,price,stock) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, stock=excluded.stock, active=1', id(), name, price, stock) })
  route('DELETE', '/api/products/:id', 'owner', ({ params }) => { must(run('UPDATE products SET active=0 WHERE id=?', params.id).changes, 'Not found', 404) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['date', 'market', 'item', 'qty', 'price', 'method', 'by', 'voided'], ...all('SELECT s.*, d.date, d.market FROM sales s JOIN days d ON d.id=s.day ORDER BY s.at').flatMap((s) => JSON.parse(s.lines).map((l) => [s.date, s.market, l.name, l.qty, (l.price / 100).toFixed(2), s.method, s.who, s.void_ ? 'yes' : '']))] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'stall_takings', description: 'Today’s takings by method and what sold, and stock running low', inputSchema: object({}), run: () => { const d = openDay(); const v = d ? view(d) : null; return { open: !!v, market: v?.market ?? null, total: v ? v.total / 100 : 0, cash: v ? v.by.cash / 100 : 0, best_sellers: v?.sold.slice(0, 5) ?? [], low_stock: products().filter((p) => p.stock !== null && p.stock <= 5).map((p) => ({ item: p.name, left: p.stock })) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Marketday Till is running: http://localhost:${await build().listen()}`)
