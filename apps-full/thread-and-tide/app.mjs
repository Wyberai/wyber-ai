// Thread and Tide: small-run clothing. Sized stock, pre-orders that decide a
// production run, final runs, returns inside the window, and a picking list.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS garments(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, fabric TEXT NOT NULL, care TEXT NOT NULL, price INTEGER NOT NULL, colour TEXT NOT NULL, mode TEXT NOT NULL, minimum INTEGER NOT NULL DEFAULT 0, closes TEXT);
CREATE TABLE IF NOT EXISTS stock(garment TEXT NOT NULL REFERENCES garments(id), size TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY(garment, size));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, garment TEXT NOT NULL REFERENCES garments(id), size TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL, ordered TEXT NOT NULL, sent TEXT, returned TEXT, reason TEXT NOT NULL DEFAULT '');
`
export const SIZES = ['XS', 'S', 'M', 'L', 'XL']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'thread-and-tide', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3117), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { label: 'Thread & Tide', currency: 'USD', returnDays: '14' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM garments').length) return
      for (const [n, f, c, p, col, mode, q] of [['Harbour overshirt', 'Washed linen', 'Cool wash, dry flat', 9800, '#3d5a73', 'stock', [2, 5, 6, 4, 1]], ['Dune trousers', 'Organic cotton twill', 'Warm wash', 8600, '#b8976a', 'stock', [0, 3, 4, 3, 2]], ['Salt jumper', 'Undyed wool', 'Hand wash', 12400, '#d8d2c4', 'final', [1, 2, 2, 1, 0]], ['Kelp dress', 'Hemp and silk', 'Cool wash', 14500, '#3f6650', 'preorder', [0, 0, 0, 0, 0]]]) { const g = id(); run('INSERT INTO garments VALUES(?,?,?,?,?,?,?,?,?)', g, n, f, c, p, col, mode, mode === 'preorder' ? 20 : 0, mode === 'preorder' ? isoDay(new Date(Date.now() + 21 * 864e5)) : null); SIZES.forEach((s, i) => run('INSERT INTO stock VALUES(?,?,?)', g, s, q[i])) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['label', 'currency', 'returnDays'] })
  const today = () => isoDay(now())

  const garment = (g) => { const x = get('SELECT * FROM garments WHERE id=?', String(g)); must(x, 'Garment not found', 404); return x }
  const sizes = (gid) => SIZES.map((s) => ({ size: s, qty: get('SELECT qty FROM stock WHERE garment=? AND size=?', gid, s)?.qty ?? 0 }))
  const preCount = (gid) => get("SELECT COUNT(*) n FROM orders WHERE garment=? AND state='preorder'", gid).n
  const shape = (g) => { const s = sizes(g.id), total = s.reduce((a, x) => a + x.qty, 0); const open = g.mode === 'preorder' && g.closes >= today(); const stage = g.mode === 'preorder' ? (open ? 'pre-order' : 'closed') : total === 0 ? 'sold out' : g.mode === 'final' ? 'final run' : 'in stock'; return { ...g, sizes: s, total, stage, pre: g.mode === 'preorder' ? preCount(g.id) : 0 } }
  const catalogue = () => all('SELECT * FROM garments ORDER BY rowid').map(shape)

  const order = (b) => tx(() => { const g = shape(garment(b.garment)), size = String(b.size); must(SIZES.includes(size), 'Choose a size'); must(['in stock', 'final run', 'pre-order'].includes(g.stage), 'Not on sale', 409); const state = g.mode === 'preorder' ? 'preorder' : 'to send'; if (state === 'to send') must(run('UPDATE stock SET qty=qty-1 WHERE garment=? AND size=? AND qty>0', g.id, size).changes, `Size ${size} has sold out`, 409); const oid = id(), token = id() + id(), ref = 'TT' + String(get('SELECT COUNT(*) n FROM orders').n + 1001), to = email(b.email); run('INSERT INTO orders(id,token,ref,garment,size,name,email,address,price,state,ordered) VALUES(?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, g.id, size, str(b.name, 'Name', 60), to, str(b.address, 'Address', 300), g.price, state, today()); notify(to, `${ref}: ${g.name}, ${size}`, `/?order=${token}`); emit('order.placed', { ref, garment: g.name, size }); return { token, ref } })
  // A pre-order run goes ahead only if it reaches its minimum; otherwise everyone is told and nothing is charged.
  const decide = (gid, go, user) => tx(() => { const g = garment(gid); must(g.mode === 'preorder', 'Not a pre-order', 409); const list = all("SELECT * FROM orders WHERE garment=? AND state='preorder'", g.id); must(!go || list.length >= g.minimum, `Only ${list.length} of ${g.minimum}: cancel it, or lower the minimum`, 409); for (const o of list) { run('UPDATE orders SET state=? WHERE id=?', go ? 'making' : 'cancelled', o.id); notify(o.email, go ? `${g.name} is being made` : `${g.name} will not be made`, go ? 'We will write when it ships.' : 'Nothing has been charged.') } run("UPDATE garments SET mode=?, closes=NULL WHERE id=?", go ? 'stock' : 'final', g.id); audit(user.name, `${go ? 'started' : 'cancelled'} run of ${g.name}: ${list.length}`); return { orders: list.length } })
  const made = (gid, b, user) => tx(() => { const g = garment(gid); for (const s of SIZES) { const n = int(b[s] ?? 0, s, 0, 1000); run('INSERT INTO stock VALUES(?,?,?) ON CONFLICT(garment,size) DO UPDATE SET qty=qty+excluded.qty', g.id, s, n) } // waiting pre-orders are filled first, oldest first
    for (const o of all("SELECT * FROM orders WHERE garment=? AND state='making' ORDER BY rowid", g.id)) if (run('UPDATE stock SET qty=qty-1 WHERE garment=? AND size=? AND qty>0', g.id, o.size).changes) run("UPDATE orders SET state='to send' WHERE id=?", o.id); audit(user.name, `received ${g.name}`) })
  const send = (oid, user) => { const r = run("UPDATE orders SET state='sent', sent=? WHERE id=? AND state='to send'", today(), oid); must(r.changes, 'Not ready to send', 409); const o = get('SELECT * FROM orders WHERE id=?', oid); notify(o.email, `${o.ref} has been sent`, `/?order=${o.token}`); audit(user.name, `sent ${o.ref}`) }
  const returnable = (o) => o.state === 'sent' && garment(o.garment).mode !== 'final' && addDays(o.sent, Number(setting('returnDays'))) >= today()
  const askReturn = (o, reason) => { must(returnable(o), 'This cannot be returned', 409); run("UPDATE orders SET state='return asked', reason=? WHERE id=?", str(reason, 'Why', 200), o.id); notify(o.email, `Return for ${o.ref}`, 'Send it back with the reference inside.') }
  const received = (oid, b, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state === 'return asked', 'No return open', 409); if (b.restock) run('UPDATE stock SET qty=qty+1 WHERE garment=? AND size=?', o.garment, o.size); run("UPDATE orders SET state='returned', returned=? WHERE id=?", today(), o.id); notify(o.email, `We have your return for ${o.ref}`, 'Your refund follows.'); audit(user.name, `return received ${o.ref}`) })
  const orders = () => all("SELECT o.*, g.name garment_name FROM orders o JOIN garments g ON g.id=o.garment WHERE o.state IN ('preorder','making','to send','return asked') OR o.ordered>=? ORDER BY o.rowid DESC", addDays(today(), -30)).map(({ token, ...o }) => o)
  const fit = () => all("SELECT g.name, o.size, COUNT(*) sold, SUM(o.state IN ('returned','return asked')) back FROM orders o JOIN garments g ON g.id=o.garment WHERE o.state<>'cancelled' GROUP BY g.name, o.size ORDER BY g.name, o.size")

  route('GET', '/api/studio', 'staff', () => ({ today: today(), currency: setting('currency'), garments: catalogue(), orders: orders(), fit: fit() }))
  route('POST', '/api/garments', 'owner', ({ body }) => tx(() => { must(['stock', 'final', 'preorder'].includes(body.mode), 'How is it sold?'); const colour = /^#[0-9a-f]{6}$/i.test(body.colour) ? body.colour : '#667788'; const pre = body.mode === 'preorder'; const closes = pre ? day(body.closes) : null; must(!pre || closes >= today(), 'Pre-orders close in the future'); const name = str(body.name, 'Name', 60); run('INSERT INTO garments VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET fabric=excluded.fabric, care=excluded.care, price=excluded.price, colour=excluded.colour, mode=excluded.mode, minimum=excluded.minimum, closes=excluded.closes', id(), name, str(body.fabric, 'Fabric', 80), str(body.care, 'Care', 80), int(body.price, 'Price', 0, 1e8), colour, body.mode, pre ? int(body.minimum, 'Minimum', 1, 10000) : 0, closes) }))
  route('POST', '/api/garments/:id/made', 'staff', ({ params, body, user }) => made(params.id, body, user))
  route('POST', '/api/garments/:id/decide', 'owner', ({ params, body, user }) => decide(params.id, !!body.go, user))
  route('POST', '/api/orders/:id/send', 'staff', ({ params, user }) => send(params.id, user))
  route('POST', '/api/orders/:id/received', 'staff', ({ params, body, user }) => received(params.id, body, user))

  route('GET', '/api/public/shop', 'anyone', () => ({ label: setting('label'), currency: setting('currency'), returnDays: Number(setting('returnDays')), garments: catalogue().filter((g) => g.stage !== 'closed').map(({ sizes: s, total, pre, minimum, ...g }) => ({ ...g, minimum, pre, sizes: s.map((x) => ({ size: x.size, available: g.mode === 'preorder' || x.qty > 0, last: g.mode !== 'preorder' && x.qty === 1 })) })) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('order:' + req.socket.remoteAddress, 15); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ label: setting('label'), currency: setting('currency'), ref: o.ref, garment: garment(o.garment).name, size: o.size, price: o.price, state: o.state, sent: o.sent, canReturn: returnable(o), canCancel: o.state === 'preorder' })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 15); const o = byToken(params.token); if (body.action === 'cancel') { must(o.state === 'preorder', 'Only a pre-order can be cancelled here', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) } else askReturn(o, body.reason); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'stock_and_runs', description: 'Stock by size and pre-order progress', inputSchema: object({}), run: () => catalogue().map((g) => ({ name: g.name, status: g.stage, sizes: Object.fromEntries(g.sizes.map((s) => [s.size, s.qty])), preorders: g.pre, minimum: g.minimum, closes: g.closes })) },
    { name: 'returns_by_size', description: 'Sold and returned per garment and size', inputSchema: object({}), run: () => fit() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Thread and Tide is running: http://localhost:${await build().listen()}`)
