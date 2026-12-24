// Sharpen Post: mail your knives, get them back keen. Orders are priced by
// blade, parcels are checked in blade by blade, extra work needs the customer's
// yes, the bench has a weekly limit, and nothing is posted back uncounted.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', booked TEXT NOT NULL, arrived TEXT, due TEXT, tracking TEXT NOT NULL DEFAULT '', paid TEXT);
CREATE TABLE IF NOT EXISTS blades(id TEXT PRIMARY KEY, orderid TEXT NOT NULL REFERENCES orders(id), what TEXT NOT NULL, service TEXT NOT NULL, price INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', extra TEXT NOT NULL DEFAULT '', extra_price INTEGER NOT NULL DEFAULT 0, answer TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sharpen-post', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3142), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Sharpen Post', currency: 'USD', weekly: '80', postage: '700', freeFrom: '5', address: 'Unit 4, The Forge Yard' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM services').length) for (const [n, p, d] of [['Kitchen knife', 900, 3], ['Serrated knife', 1100, 4], ['Scissors', 800, 3], ['Garden shears', 1400, 5], ['Chisel or plane iron', 700, 3]]) run('INSERT INTO services VALUES(?,?,?,?)', id(), n, p, d)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'weekly', 'postage', 'freeFrom', 'address'] })
  const today = () => isoDay(now())

  const inBench = () => get("SELECT COUNT(*) n FROM blades b JOIN orders o ON o.id=b.orderid WHERE o.state IN ('booked','on the bench')").n
  const status = () => { const n = inBench(), w = Number(setting('weekly')); return n >= w ? 'closed' : n >= w * 0.75 ? 'busy' : 'taking orders' }
  const services = () => all('SELECT * FROM services ORDER BY price')
  const order = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const blades = (oid) => all('SELECT * FROM blades WHERE orderid=? ORDER BY rowid', oid)
  const totals = (o) => { const list = blades(o.id); const work = list.reduce((s, b) => s + b.price + (b.answer === 'yes' ? b.extra_price : 0), 0); const post = list.length >= Number(setting('freeFrom')) ? 0 : Number(setting('postage')); return { work, post, total: work + post, waiting: list.filter((b) => b.extra && !b.answer).length } }

  const book = (b) => tx(() => { const items = Array.isArray(b.blades) ? b.blades : []; must(items.length && items.length <= 20, 'Send between 1 and 20 blades'); must(inBench() + items.length <= Number(setting('weekly')), 'The bench is full this week. Try again soon.', 409); const oid = id(), token = id() + id(), ref = 'SP' + String(get('SELECT COUNT(*) n FROM orders').n + 701), to = email(b.email); run('INSERT INTO orders(id,token,ref,name,email,address,booked) VALUES(?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Name', 60), to, str(b.address, 'Return address', 200), today()); for (const x of items) { const s = get('SELECT * FROM services WHERE id=?', String(x.service)); must(s, 'Unknown kind of blade'); run('INSERT INTO blades(id,orderid,what,service,price) VALUES(?,?,?,?,?)', id(), oid, str(x.what, 'Describe each blade', 80), s.name, s.price) } notify(to, `${ref}: how to post your blades`, `Wrap each one, write ${ref} inside, send to ${setting('address')}. /?order=${token}`); emit('order.booked', { ref }); return { ref, token } })
  // Opening the parcel: what is missing is removed and the customer told.
  const arrive = (oid, body, user) => tx(() => { const o = order(oid); must(o.state === 'booked', 'Already checked in', 409); const got = new Set(Array.isArray(body.blades) ? body.blades.map(String) : []); const list = blades(o.id), missing = list.filter((b) => !got.has(b.id)); must(missing.length < list.length, 'Tick the blades that are in the parcel'); for (const m of missing) run('DELETE FROM blades WHERE id=?', m.id); const days = Math.max(...list.filter((b) => got.has(b.id)).map((b) => get('SELECT days FROM services WHERE name=?', b.service)?.days ?? 5)); const due = addDays(today(), days); run("UPDATE orders SET state='on the bench', arrived=?, due=? WHERE id=?", today(), due, o.id); notify(o.email, `${o.ref} has arrived`, `${missing.length ? `Not in the parcel: ${missing.map((m) => m.what).join(', ')}. ` : ''}Due back to you by post from ${due}. /?order=${o.token}`); audit(user.name, `${o.ref} checked in`) })
  const extra = (bid, b, user) => { const x = get("SELECT b.*, o.email, o.token, o.ref FROM blades b JOIN orders o ON o.id=b.orderid WHERE b.id=? AND o.state='on the bench'", String(bid)); must(x, 'Not on the bench', 409); must(!x.answer, 'Already answered', 409); run('UPDATE blades SET extra=?, extra_price=? WHERE id=?', str(b.extra, 'What it needs', 200), int(b.price, 'Extra cost', 0, 1e6), x.id); notify(x.email, `${x.ref}: your ${x.what} needs more work`, `Say yes or no: /?order=${x.token}`); audit(user.name, `${x.ref} extra work asked`) }
  const finish = (bid) => { const x = get('SELECT * FROM blades WHERE id=?', String(bid)); must(x, 'Blade not found', 404); must(!x.extra || x.answer, 'Waiting for the customer to answer', 409); must(order(x.orderid).state === 'on the bench', 'Not on the bench', 409); run('UPDATE blades SET done=1 WHERE id=?', x.id) }
  const post = (oid, b, user) => tx(() => { const o = order(oid); must(o.state === 'on the bench', 'Not on the bench', 409); must(blades(o.id).every((x) => x.done), 'Some blades are not finished', 409); must(o.paid, 'Not paid yet', 409); must(int(b.counted, 'Count', 0, 100) === blades(o.id).length, `There should be ${blades(o.id).length} blades in the parcel`, 409); const tracking = str(b.tracking, 'Tracking number', 60); run("UPDATE orders SET state='posted back', tracking=? WHERE id=?", tracking, o.id); notify(o.email, `${o.ref} is in the post`, `Tracking ${tracking}. Unwrap with care: they are sharp.`); audit(user.name, `${o.ref} posted`); emit('order.posted', { ref: o.ref }) })

  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), status: status(), inBench: inBench(), weekly: Number(setting('weekly')), services: services(), orders: all("SELECT * FROM orders WHERE state<>'cancelled' ORDER BY state='posted back', due IS NULL, due, booked LIMIT 100").map(({ token, ...o }) => ({ ...o, blades: blades(o.id), ...totals(o), late: o.state === 'on the bench' && o.due < today() })) }))
  route('POST', '/api/orders/:id/arrive', 'staff', ({ params, body, user }) => arrive(params.id, body, user))
  route('POST', '/api/blades/:id/extra', 'staff', ({ params, body, user }) => extra(params.id, body, user))
  route('POST', '/api/blades/:id/done', 'staff', ({ params }) => finish(params.id))
  route('POST', '/api/orders/:id/paid', 'staff', ({ params, user }) => { const o = order(params.id); must(!o.paid && o.state === 'on the bench', 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id); audit(user.name, `${o.ref} paid`) })
  route('POST', '/api/orders/:id/post', 'staff', ({ params, body, user }) => post(params.id, body, user))
  route('POST', '/api/services', 'owner', ({ body }) => run('INSERT INTO services VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, days=excluded.days', id(), str(body.name, 'Kind', 60), int(body.price, 'Price', 0, 1e6), int(body.days, 'Days', 1, 60)))

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), status: status(), postage: Number(setting('postage')), freeFrom: Number(setting('freeFrom')), services: services() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('post:' + req.socket.remoteAddress, 8); return book(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), sendTo: setting('address'), ref: o.ref, state: o.state, due: o.due, tracking: o.tracking, paid: !!o.paid, blades: blades(o.id).map(({ orderid, ...b }) => b), ...totals(o) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('ans:' + req.socket.remoteAddress, 30); const o = byToken(params.token); if (body.action === 'cancel') { must(o.state === 'booked', 'It is already with us', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) } else { must(['yes', 'no'].includes(body.answer), 'yes or no'); const r = run("UPDATE blades SET answer=? WHERE id=? AND orderid=? AND extra<>'' AND answer=''", body.answer, String(body.blade), o.id); must(r.changes, 'Nothing to answer', 409) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'price_list', description: 'What we sharpen, prices and turnaround, and whether we are taking orders', inputSchema: object({}), run: () => ({ status: status(), services: services().map(({ id: _, ...s }) => s) }) },
    { name: 'bench_load', description: 'Orders on the bench, due dates and what is waiting on customers', inputSchema: object({}), run: () => all("SELECT * FROM orders WHERE state IN ('booked','on the bench')").map((o) => ({ ref: o.ref, state: o.state, due: o.due, blades: blades(o.id).length, waiting_on_customer: totals(o).waiting })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sharpen Post is running: http://localhost:${await build().listen()}`)
