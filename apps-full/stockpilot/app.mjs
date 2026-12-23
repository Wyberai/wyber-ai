// Stockpilot: inventory. Quantities are never edited: every change is a movement,
// and stock is the sum of movements. Cost is a weighted average in cents.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS locations(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS suppliers(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', lead_days INTEGER NOT NULL DEFAULT 7);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, sku TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT 'each', price INTEGER NOT NULL DEFAULT 0, cost INTEGER NOT NULL DEFAULT 0,
  reorder_at INTEGER NOT NULL DEFAULT 0, reorder_qty INTEGER NOT NULL DEFAULT 0, supplier_id TEXT, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS moves(n INTEGER PRIMARY KEY AUTOINCREMENT, product_id TEXT NOT NULL REFERENCES products(id), location_id TEXT NOT NULL REFERENCES locations(id), qty INTEGER NOT NULL, kind TEXT NOT NULL, unit_cost INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS moves_product ON moves(product_id, location_id);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, number INTEGER NOT NULL, supplier_id TEXT NOT NULL REFERENCES suppliers(id), status TEXT NOT NULL DEFAULT 'draft', created INTEGER NOT NULL, sent INTEGER);
CREATE TABLE IF NOT EXISTS order_lines(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, product_id TEXT NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, received INTEGER NOT NULL DEFAULT 0, unit_cost INTEGER NOT NULL);
`
const MAX = 1_000_000

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stockpilot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3005), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { business: 'Copperline Supply', currency: 'USD' })
      run("INSERT OR IGNORE INTO locations VALUES('main','Main store'),('van','Delivery van')")
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO suppliers VALUES('s1','Halden Packaging','orders@halden.example.test',5),('s2','Brightwire Ltd','sales@brightwire.example.test',12)")
      const items = [['p1', 'BOX-S', 'Mailer box, small', 'Packaging', 120, 45, 50, 200, 's1', 140], ['p2', 'BOX-L', 'Mailer box, large', 'Packaging', 220, 90, 40, 150, 's1', 25], ['p3', 'TAPE-48', 'Packing tape 48 mm', 'Packaging', 350, 140, 30, 96, 's1', 0], ['p4', 'CAB-USB', 'USB cable 1 m', 'Electrical', 900, 310, 20, 60, 's2', 64]]
      for (const [pid, sku, name, category, price, cost, at, qty, supplier, stock] of items) {
        run('INSERT OR IGNORE INTO products(id,sku,name,category,price,cost,reorder_at,reorder_qty,supplier_id) VALUES(?,?,?,?,?,?,?,?,?)', pid, sku, name, category, price, cost, at, qty, supplier)
        if (stock) run("INSERT INTO moves(product_id,location_id,qty,kind,unit_cost,who,at) VALUES(?,'main',?,'opening',?,'setup',?)", pid, stock, cost, Date.now())
      }
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['business', 'currency'] })

  const product = (pid) => { const p = get('SELECT * FROM products WHERE id=? OR sku=?', String(pid), String(pid)); must(p && !p.archived, 'Product not found', 404); return p }
  const place = (lid) => { must(get('SELECT 1 FROM locations WHERE id=?', String(lid)), 'Choose a location'); return String(lid) }
  const onHand = (pid, lid) => get(`SELECT COALESCE(SUM(qty),0) n FROM moves WHERE product_id=? ${lid ? 'AND location_id=?' : ''}`, ...(lid ? [pid, lid] : [pid])).n

  const PRODUCTS = `SELECT p.id, p.sku, p.name, p.category, p.unit, p.price, p.cost, p.reorder_at reorderAt, p.reorder_qty reorderQty, p.supplier_id supplierId, s.name supplier,
    COALESCE((SELECT SUM(qty) FROM moves m WHERE m.product_id=p.id),0) stock,
    COALESCE((SELECT SUM(l.qty-l.received) FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE l.product_id=p.id AND o.status IN ('ordered','part')),0) incoming
    FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.archived=0`
  const products = () => all(PRODUCTS + ' ORDER BY p.name')

  // The single door through which stock changes. Call inside a transaction.
  function move(pid, lid, qty, kind, who, { cost, note = '' } = {}) {
    const p = product(pid)
    must(Number.isInteger(qty) && qty !== 0 && Math.abs(qty) <= MAX, 'Quantity must be a whole number')
    must(onHand(p.id, place(lid)) + qty >= 0, `Not enough ${p.name} there`, 409)
    let unit = p.cost
    if (kind === 'receive' && cost !== undefined) {
      unit = int(cost, 'Unit cost', 0, 100_000_000)
      const held = Math.max(0, onHand(p.id))
      run('UPDATE products SET cost=? WHERE id=?', Math.round((held * p.cost + qty * unit) / (held + qty)), p.id)
    }
    const before = onHand(p.id)
    run('INSERT INTO moves(product_id,location_id,qty,kind,unit_cost,note,who,at) VALUES(?,?,?,?,?,?,?,?)', p.id, lid, qty, kind, unit, text(note, 200), who, now().getTime())
    if (before > p.reorder_at && before + qty <= p.reorder_at) emit('stock.low', { sku: p.sku, name: p.name, stock: before + qty })
  }

  function movement(body, who) {
    const qty = int(body.qty, 'Quantity', body.kind === 'count' ? 0 : 1, MAX)
    tx(() => {
      const pid = product(body.productId).id
      const note = body.note
      if (body.kind === 'receive') move(pid, body.locationId, qty, 'receive', who, { cost: body.cost, note })
      else if (body.kind === 'issue') move(pid, body.locationId, -qty, 'issue', who, { note })
      else if (body.kind === 'transfer') { must(body.toId !== body.locationId, 'Choose two different locations'); move(pid, body.locationId, -qty, 'transfer', who, { note }); move(pid, body.toId, qty, 'transfer', who, { note }) }
      else if (body.kind === 'count') { const diff = qty - onHand(pid, place(body.locationId)); if (diff) move(pid, body.locationId, diff, 'count', who, { note: note || 'Stock count' }) }
      else must(false, 'Unknown kind of movement')
    })
    audit(who, `${body.kind} ${qty} of ${product(body.productId).sku}`)
  }

  const order = (oid) => {
    const o = get('SELECT o.id, o.number, o.status, o.created, o.sent, o.supplier_id supplierId, s.name supplier FROM orders o JOIN suppliers s ON s.id=o.supplier_id WHERE o.id=?', oid)
    must(o, 'Order not found', 404)
    const lines = all('SELECT l.id, l.product_id productId, p.sku, p.name, l.qty, l.received, l.unit_cost unitCost FROM order_lines l JOIN products p ON p.id=l.product_id WHERE l.order_id=?', oid)
    return { ...o, lines, total: lines.reduce((n, l) => n + l.qty * l.unitCost, 0) }
  }
  function createOrder(supplierId, lines) {
    must(get('SELECT 1 FROM suppliers WHERE id=?', String(supplierId)), 'Choose a supplier')
    must(Array.isArray(lines) && lines.length, 'Add at least one line')
    const oid = id()
    run('INSERT INTO orders(id,number,supplier_id,created) VALUES(?,?,?,?)', oid, (get('SELECT MAX(number) n FROM orders').n ?? 100) + 1, supplierId, now().getTime())
    for (const l of lines) { const p = product(l.productId); run('INSERT INTO order_lines(id,order_id,product_id,qty,unit_cost) VALUES(?,?,?,?,?)', id(), oid, p.id, int(l.qty, 'Quantity', 1, MAX), int(l.unitCost ?? p.cost, 'Unit cost', 0, 100_000_000)) }
    return oid
  }
  // One draft per supplier, covering everything at or below its reorder level.
  function reorder() {
    return tx(() => {
      const due = products().filter((p) => p.supplierId && p.reorderQty > 0 && p.stock + p.incoming <= p.reorderAt && !get("SELECT 1 FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE l.product_id=? AND o.status='draft'", p.id))
      const bySupplier = Object.groupBy(due, (p) => p.supplierId)
      return Object.entries(bySupplier).map(([sid, list]) => createOrder(sid, list.map((p) => ({ productId: p.id, qty: p.reorderQty })))).length
    })
  }

  route('GET', '/api/products', 'staff', products)
  const fields = (b) => [str(b.sku, 'SKU', 40).toUpperCase(), str(b.name, 'Name', 160), text(b.category, 60), text(b.unit, 20) || 'each', int(b.price ?? 0, 'Price', 0, 100_000_000), int(b.reorderAt ?? 0, 'Reorder level', 0, MAX), int(b.reorderQty ?? 0, 'Reorder quantity', 0, MAX), b.supplierId || null]
  const unique = (sku, except = '') => must(!get('SELECT 1 FROM products WHERE sku=? AND id<>?', sku, except), 'That SKU is already used', 409)
  route('POST', '/api/products', 'staff', ({ body }) => { const f = fields(body); unique(f[0]); const pid = id(); run('INSERT INTO products(id,sku,name,category,unit,price,reorder_at,reorder_qty,supplier_id,cost) VALUES(?,?,?,?,?,?,?,?,?,?)', pid, ...f, int(body.cost ?? 0, 'Cost', 0, 100_000_000)); return { id: pid } })
  route('PATCH', '/api/products/:id', 'staff', ({ params, body }) => { product(params.id); const f = fields(body); unique(f[0], params.id); run('UPDATE products SET sku=?,name=?,category=?,unit=?,price=?,reorder_at=?,reorder_qty=?,supplier_id=? WHERE id=?', ...f, params.id) })
  route('DELETE', '/api/products/:id', 'owner', ({ params }) => { must(onHand(params.id) === 0, 'Count it down to zero before archiving', 409); run('UPDATE products SET archived=1 WHERE id=?', params.id) })
  route('GET', '/api/products/:id/history', 'staff', ({ params }) => ({
    moves: all('SELECT m.qty, m.kind, m.unit_cost unitCost, m.note, m.who, m.at, l.name location FROM moves m JOIN locations l ON l.id=m.location_id WHERE m.product_id=? ORDER BY m.n DESC LIMIT 200', params.id),
    byLocation: all('SELECT l.id, l.name, COALESCE(SUM(m.qty),0) stock FROM locations l LEFT JOIN moves m ON m.location_id=l.id AND m.product_id=? GROUP BY l.id ORDER BY l.name', params.id),
  }))
  route('POST', '/api/moves', 'staff', ({ body, user }) => movement(body, user.name))
  route('GET', '/api/locations', 'staff', () => all('SELECT * FROM locations ORDER BY name'))
  route('POST', '/api/locations', 'owner', ({ body }) => { run('INSERT INTO locations VALUES(?,?)', id(), str(body.name, 'Name', 80)) })
  route('GET', '/api/suppliers', 'staff', () => all('SELECT id, name, email, lead_days leadDays FROM suppliers ORDER BY name'))
  route('POST', '/api/suppliers', 'staff', ({ body }) => { run('INSERT INTO suppliers VALUES(?,?,?,?)', id(), str(body.name, 'Name', 120), text(body.email, 200), int(body.leadDays ?? 7, 'Lead time', 0, 365)) })

  route('GET', '/api/orders', 'staff', () => all('SELECT id FROM orders ORDER BY number DESC LIMIT 300').map((o) => order(o.id)))
  route('POST', '/api/orders', 'staff', ({ body }) => ({ id: tx(() => createOrder(body.supplierId, body.lines)) }))
  route('POST', '/api/reorder', 'staff', () => ({ drafted: reorder() }))
  route('POST', '/api/orders/:id/send', 'staff', ({ params, user }) => {
    const o = order(params.id)
    must(o.status === 'draft', 'Only a draft can be sent', 409)
    run("UPDATE orders SET status='ordered', sent=? WHERE id=?", now().getTime(), o.id)
    const s = get('SELECT * FROM suppliers WHERE id=?', o.supplierId)
    notify(s.email || s.name, `Purchase order ${o.number} from ${setting('business')}`, o.lines.map((l) => `${l.qty} × ${l.sku} ${l.name}`).join('; '))
    audit(user.name, `sent order ${o.number}`)
    emit('order.sent', { number: o.number, supplier: s.name })
  })
  route('POST', '/api/orders/:id/receive', 'staff', ({ params, body, user }) => tx(() => {
    const o = order(params.id)
    must(['ordered', 'part'].includes(o.status), 'This order is not expecting goods', 409)
    let any = false
    for (const l of o.lines) {
      const qty = int(body.lines?.[l.id] ?? 0, 'Quantity', 0, MAX)
      if (!qty) continue
      must(qty <= l.qty - l.received, `That is more ${l.name} than is still due`)
      move(l.productId, body.locationId, qty, 'receive', user.name, { cost: l.unitCost, note: `Order ${o.number}` })
      run('UPDATE order_lines SET received=received+? WHERE id=?', qty, l.id)
      any = true
    }
    must(any, 'Enter what arrived')
    const due = get('SELECT SUM(qty-received) n FROM order_lines WHERE order_id=?', o.id).n
    run('UPDATE orders SET status=? WHERE id=?', due ? 'part' : 'received', o.id)
  }))
  route('DELETE', '/api/orders/:id', 'staff', ({ params }) => { must(order(params.id).status === 'draft', 'Only drafts can be deleted', 409); run('DELETE FROM orders WHERE id=?', params.id) })

  function report() {
    const list = products()
    const since = now().getTime() - 30 * 864e5
    return {
      stockValue: list.reduce((n, p) => n + p.stock * p.cost, 0), retailValue: list.reduce((n, p) => n + p.stock * p.price, 0),
      low: list.filter((p) => p.stock <= p.reorderAt).length, out: list.filter((p) => p.stock === 0).length,
      byCategory: Object.entries(Object.groupBy(list, (p) => p.category || 'None')).map(([name, l]) => ({ name, value: l.reduce((n, p) => n + p.stock * p.cost, 0) })).sort((a, b) => b.value - a.value),
      fastest: all("SELECT p.name, -SUM(m.qty) value FROM moves m JOIN products p ON p.id=m.product_id WHERE m.kind='issue' AND m.at>? GROUP BY p.id ORDER BY value DESC LIMIT 8", since),
    }
  }
  route('GET', '/api/report', 'staff', report)

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, n = { type: 'integer' }
  tools.push(
    { name: 'stock_levels', description: 'Every product with stock and incoming quantity', inputSchema: object({}), run: () => products() },
    { name: 'record_movement', description: 'kind: receive, issue, transfer (needs toId) or count. productId may be the SKU', inputSchema: object({ kind: s, productId: s, locationId: s, toId: s, qty: n, note: s }, ['kind', 'productId', 'locationId', 'qty']), run: (a, _, user) => { movement(a, user.name); return { ok: true, stock: onHand(product(a.productId).id) } } },
    { name: 'draft_reorders', description: 'Draft purchase orders for low items', inputSchema: object({}), run: () => ({ drafted: reorder() }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = await build().listen()
  console.log(`Stockpilot is running: http://localhost:${port}`)
}
