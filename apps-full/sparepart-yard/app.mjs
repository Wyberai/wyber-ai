// Sparepart Yard: the exact part, checked in stock. Parts are matched to
// vehicles, stock sits in named bins, counts are corrected with a reason,
// trade and counter orders reserve stock, and low parts raise a reorder list.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS parts(id TEXT PRIMARY KEY, sku TEXT UNIQUE NOT NULL, name TEXT NOT NULL, bin TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, low INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'stocked', replaces TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS fits(part TEXT NOT NULL REFERENCES parts(id), make TEXT NOT NULL, model TEXT NOT NULL, from_year INTEGER NOT NULL, to_year INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS moves(id TEXT PRIMARY KEY, part TEXT NOT NULL, qty INTEGER NOT NULL, why TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL, total INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(orderid TEXT NOT NULL, part TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sparepart-yard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3132), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { yard: 'Sparepart Yard', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['yard', 'currency'] })
  const today = () => isoDay(now())

  const part = (p) => { const x = get('SELECT * FROM parts WHERE id=?', String(p)); must(x, 'Part not found', 404); return x }
  const move = (p, qty, why, who) => { must(p.stock + qty >= 0, `Only ${p.stock} of ${p.sku} in the bin`, 409); run('UPDATE parts SET stock=stock+? WHERE id=?', qty, p.id); run('INSERT INTO moves VALUES(?,?,?,?,?,?)', id(), p.id, qty, why, who, now().toISOString()); p.stock += qty }
  const stage = (p) => (p.state === 'discontinued' && p.stock === 0 ? 'discontinued' : p.stock > 0 ? 'in stock' : 'order in')
  const shape = (p) => ({ ...p, stage: stage(p), fits: all('SELECT make, model, from_year, to_year FROM fits WHERE part=?', p.id) })
  // Search by vehicle, part number or words. Old part numbers still find the new one.
  const search = ({ make, model, year, q }) => { const words = String(q ?? '').trim().toLowerCase(); let list = all('SELECT * FROM parts ORDER BY name').map(shape); if (words) list = list.filter((p) => `${p.sku} ${p.replaces} ${p.name}`.toLowerCase().includes(words)); if (make) list = list.filter((p) => p.fits.some((f) => f.make === make && (!model || f.model === model) && (!year || (Number(year) >= f.from_year && Number(year) <= f.to_year)))); return list }
  const vehicles = () => { const out = {}; for (const f of all('SELECT DISTINCT make, model FROM fits ORDER BY make, model')) (out[f.make] ??= []).push(f.model); return out }

  const order = (b, state) => tx(() => { const oid = id(), token = id() + id(), ref = 'SY' + String(get('SELECT COUNT(*) n FROM orders').n + 1001), to = email(b.email), name = str(b.name, 'Name', 60); const items = Array.isArray(b.lines) ? b.lines : []; must(items.length && items.length <= 30, 'Nothing to order'); let total = 0; for (const l of items) { const p = part(l.part), qty = int(l.qty, 'Quantity', 1, 100); move(p, -qty, ref, name); total += p.price * qty; run('INSERT INTO lines VALUES(?,?,?,?)', oid, p.id, qty, p.price) } run('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)', oid, token, ref, name, to, state, total, today()); if (state === 'held') notify(to, `${ref} is set aside`, `Collect within a week. /?order=${token}`); emit('order.placed', { ref }); return { ref, token, total } })
  const linesOf = (oid) => all('SELECT l.qty, l.price, l.part, p.sku, p.name, p.bin FROM lines l JOIN parts p ON p.id=l.part WHERE l.orderid=?', oid)
  const close = (oid, to, who) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state === 'held', 'Not waiting', 409); if (to === 'cancelled') for (const l of linesOf(o.id)) move(part(l.part), l.qty, `${o.ref} cancelled`, who); run('UPDATE orders SET state=? WHERE id=?', to, o.id) })
  const reorder = () => all("SELECT sku, name, bin, stock, low FROM parts WHERE state='stocked' AND stock<=low ORDER BY stock-low, sku")

  route('GET', '/api/yard', 'staff', ({ query }) => ({ currency: setting('currency'), parts: search({ q: query.q }), vehicles: vehicles(), reorder: reorder(), orders: all("SELECT * FROM orders WHERE state='held' OR at=? ORDER BY state<>'held', ref DESC", today()).map(({ token, ...o }) => ({ ...o, lines: linesOf(o.id) })), moves: all('SELECT m.qty, m.why, m.who, m.at, p.sku FROM moves m JOIN parts p ON p.id=m.part ORDER BY m.rowid DESC LIMIT 25') }))
  route('POST', '/api/parts', 'owner', ({ body }) => { const sku = str(body.sku, 'Part number', 30).toUpperCase(); must(['stocked', 'discontinued'].includes(body.state ?? 'stocked'), 'stocked or discontinued'); run('INSERT INTO parts(id,sku,name,bin,price,stock,low,state,replaces) VALUES(?,?,?,?,?,0,?,?,?) ON CONFLICT(sku) DO UPDATE SET name=excluded.name, bin=excluded.bin, price=excluded.price, low=excluded.low, state=excluded.state, replaces=excluded.replaces', id(), sku, str(body.name, 'Name', 100), str(body.bin, 'Bin', 20), int(body.price, 'Price', 0, 1e8), int(body.low, 'Reorder at', 0, 10000), body.state ?? 'stocked', text(body.replaces, 120)) })
  route('POST', '/api/parts/:id/fits', 'staff', ({ params, body }) => { const p = part(params.id); const a = int(body.from_year, 'From year', 1950, 2100), b = int(body.to_year, 'To year', 1950, 2100); must(a <= b, 'Years are the wrong way round'); run('INSERT INTO fits VALUES(?,?,?,?,?)', p.id, str(body.make, 'Make', 40), str(body.model, 'Model', 40), a, b) })
  route('POST', '/api/parts/:id/stock', 'staff', ({ params, body, user }) => tx(() => { const p = part(params.id); const qty = int(body.qty, 'Change', -10000, 10000); must(qty !== 0, 'Nothing to change'); move(p, qty, str(body.why, 'Why', 80), user.name); audit(user.name, `${p.sku} ${qty > 0 ? '+' : ''}${qty}`) }))
  route('POST', '/api/counter', 'staff', ({ body }) => order(body, 'collected'))
  route('POST', '/api/orders/:id/close', 'staff', ({ params, body, user }) => { must(['collected', 'cancelled'].includes(body.state), 'collected or cancelled'); close(params.id, body.state, user.name) })

  const publicPart = ({ low, bin, stock, state, ...p }) => ({ ...p, left: stock > 5 ? '5+' : String(stock) })
  route('GET', '/api/public/search', 'anyone', ({ query, req }) => { limit('find:' + req.socket.remoteAddress, 60); return { yard: setting('yard'), currency: setting('currency'), vehicles: vehicles(), parts: query.make || query.q ? search(query).slice(0, 40).map(publicPart) : [] } })
  route('POST', '/api/public/hold', 'anyone', ({ body, req }) => { limit('hold:' + req.socket.remoteAddress, 10); return order({ ...body, lines: [{ part: body.part, qty: int(body.qty, 'Quantity', 1, 4) }] }, 'held') })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { const o = get('SELECT * FROM orders WHERE token=?', params.token); must(o, 'Order not found', 404); return { yard: setting('yard'), currency: setting('currency'), ref: o.ref, state: o.state, total: o.total, lines: linesOf(o.id).map(({ sku, name, qty, price }) => ({ sku, name, qty, price })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'find_part', description: 'Find parts by vehicle or part number, with stock', inputSchema: object({ make: { type: 'string' }, model: { type: 'string' }, year: { type: 'integer' }, q: { type: 'string' } }), run: (a) => search(a).map((p) => ({ sku: p.sku, name: p.name, stock: p.stock, bin: p.bin, status: p.stage })) },
    { name: 'reorder_list', description: 'Parts at or below their reorder level', inputSchema: object({}), run: () => reorder() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sparepart Yard is running: http://localhost:${await build().listen()}`)
