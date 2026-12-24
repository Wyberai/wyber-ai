// Tallow and Wick: candles poured in small batches. Orders are poured to order:
// a pour list worked out from open orders against wax in stock, refills when a
// jar comes back, and posting promised within a week.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS scents(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, family TEXT NOT NULL, notes TEXT NOT NULL, oil INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new', due TEXT NOT NULL, paid TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(orderid TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, scent TEXT NOT NULL REFERENCES scents(id), size TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
`
export const SIZES = { Small: { price: 1200, wax: 90 }, Large: { price: 2600, wax: 220 }, Refill: { price: 1900, wax: 220 } }
const POSTAGE = 395, FREE = 4000
const OIL = 0.08
const SCENTS = [['Cedar Smoke', 'Woody', 'cedar, birch tar, amber', 900], ['Fig Leaf', 'Floral', 'green fig, violet leaf', 800], ['Sea Mist', 'Citrus', 'salt, sage, grapefruit', 700], ['Orange Grove', 'Citrus', 'bitter orange, neroli', 700], ['Rain on Stone', 'Woody', 'petrichor, moss', 500], ['Tomato Vine', 'Floral', 'tomato leaf, basil', 600], ['Winter Spice', 'Woody', 'clove, orange peel', 650]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tallow-and-wick', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3350), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { shop: 'Tallow and Wick', currency: 'GBP', wax: '8000' }); if (!get('SELECT 1 FROM scents LIMIT 1')) for (const s of SCENTS) run('INSERT INTO scents VALUES(?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency'] })
  const today = () => isoDay(now())
  const setWax = (n) => run("UPDATE settings SET value=? WHERE key='wax'", String(n))
  const linesOf = (oid) => all('SELECT l.size, l.qty, l.price, s.name scent, s.id sid FROM lines l JOIN scents s ON s.id=l.scent WHERE orderid=?', oid)
  const order = (b) => tx(() => {
    must(Array.isArray(b.basket) && b.basket.length >= 1 && b.basket.length <= 20, 'Your basket is empty')
    const items = b.basket.map((x) => { const s = get('SELECT * FROM scents WHERE id=?', String(x.scent)); must(s && SIZES[x.size], 'Choose a scent and size'); return { scent: s.id, size: x.size, qty: int(x.qty, 'Quantity', 1, 24) } })
    const goods = items.reduce((n, x) => n + SIZES[x.size].price * x.qty, 0), total = goods + (goods >= FREE ? 0 : POSTAGE)
    const oid = id(), token = id() + id(), ref = 'W' + id().slice(0, 6).toUpperCase(), mail = email(b.email), due = addDays(today(), 7)
    run('INSERT INTO orders(id,token,ref,name,email,address,total,due,at) VALUES(?,?,?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Your name', 80), mail, str(b.address, 'Address', 250), total, due, today())
    for (const x of items) run('INSERT INTO lines VALUES(?,?,?,?,?)', oid, x.scent, x.size, x.qty, SIZES[x.size].price)
    notify(mail, `Order ${ref}`, `Poured to order, posted by ${due}.${items.some((x) => x.size === 'Refill') ? ' Please send your empty jar back.' : ''}`)
    emit('order.placed', { ref })
    return { token }
  })
  // What needs pouring across every paid order, by scent and size.
  const pour = () => { const by = new Map(); for (const o of all("SELECT id FROM orders WHERE state='new' AND paid IS NOT NULL")) for (const l of linesOf(o.id)) { const k = `${l.scent}|${l.size}`; const x = by.get(k) ?? { scent: l.scent, sid: l.sid, size: l.size, qty: 0 }; x.qty += l.qty; by.set(k, x) } const list = [...by.values()].sort((a, b) => a.scent.localeCompare(b.scent)); const wax = list.reduce((n, x) => n + SIZES[x.size].wax * x.qty, 0); const oil = new Map(); for (const x of list) oil.set(x.sid, (oil.get(x.sid) ?? 0) + Math.ceil(SIZES[x.size].wax * x.qty * OIL)); const short = [...oil].flatMap(([sid, g]) => { const s = get('SELECT name, oil FROM scents WHERE id=?', sid); return g > s.oil ? [`${s.name} oil`] : [] }); if (wax > Number(setting('wax'))) short.unshift('wax'); return { list, wax, oil, short } }
  const poured = (user) => tx(() => { const p = pour(); must(p.list.length, 'Nothing to pour', 409); must(!p.short.length, `Not enough ${p.short.join(', ')}`, 409); setWax(Number(setting('wax')) - p.wax); for (const [sid, g] of p.oil) run('UPDATE scents SET oil=oil-? WHERE id=?', g, sid); run("UPDATE orders SET state='poured' WHERE state='new' AND paid IS NOT NULL"); audit(user.name, `poured ${p.wax}g`) })
  const move = (oid, b, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); if (b.what === 'paid') { must(!o.paid && o.state === 'new', 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id) } else if (b.what === 'posted') { must(o.state === 'poured', 'Not poured yet', 409); run("UPDATE orders SET state='posted' WHERE id=?", o.id); notify(o.email, `${o.ref} is on its way`, 'Trim the wick to 5 mm before each light.') } else { must(b.what === 'cancel', 'Unknown action'); must(o.state === 'new', 'Already poured', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) } audit(user.name, `${b.what} ${o.ref}`) })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, state: o.state, total: o.total, due: o.due, paid: !!o.paid, lines: linesOf(o.id).map(({ sid, ...l }) => l) })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), sizes: SIZES, postage: POSTAGE, free: FREE, scents: all('SELECT id, name, family, notes FROM scents ORDER BY rowid') }))
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return order(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/workshop', 'staff', () => { const p = pour(); return { today: today(), currency: setting('currency'), wax: Number(setting('wax')), pour: { list: p.list.map(({ sid, ...x }) => x), wax: p.wax, short: p.short }, scents: all('SELECT * FROM scents ORDER BY rowid'), orders: all("SELECT id, ref, name, email, address, total, state, due, paid FROM orders WHERE state IN ('new','poured') ORDER BY due, ref").map((o) => ({ ...o, lines: linesOf(o.id).map(({ sid, ...l }) => l), late: o.due < today() })) } })
  route('POST', '/api/pour', 'staff', ({ user }) => poured(user))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/stock', 'staff', ({ body, user }) => tx(() => { const grams = int(body.grams, 'Grams', 1, 100000); if (body.scent === 'wax') setWax(Number(setting('wax')) + grams); else must(run('UPDATE scents SET oil=oil+? WHERE id=?', grams, String(body.scent)).changes, 'Unknown scent', 404); audit(user.name, `stock +${grams}g`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'pour_list', description: 'What to pour next, wax needed and any shortages', inputSchema: object({}), run: () => { const p = pour(); return { candles: p.list.map((x) => ({ scent: x.scent, size: x.size, qty: x.qty })), wax_grams: p.wax, short: p.short } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tallow and Wick is running: http://localhost:${await build().listen()}`)
