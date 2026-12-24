// Saddlestone Leather: bags that improve with scuffs. One maker, hides tracked by
// area so nothing is promised that cannot be cut, a place in the queue, a serial
// number stamped in each piece, and lifetime restitching claimed against it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS goods(name TEXT PRIMARY KEY, price INTEGER NOT NULL, area INTEGER NOT NULL, hours REAL NOT NULL);
CREATE TABLE IF NOT EXISTS hides(colour TEXT PRIMARY KEY, area INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, serial TEXT UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, item TEXT NOT NULL REFERENCES goods(name), colour TEXT NOT NULL, initials TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued', paid TEXT, sent TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS repairs(id TEXT PRIMARY KEY, orderid TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, problem TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', asked TEXT NOT NULL, back TEXT);
`
export const COLOURS = ['Tan', 'Chestnut', 'Black']
const GOODS = [['Card wallet', 3500, 3, 1.5], ['Belt', 5500, 4, 2], ['Satchel', 24000, 34, 14], ['Tote', 19500, 30, 9], ['Camera strap', 4800, 3, 2], ['Dog lead', 3800, 3, 1.5], ['Tool roll', 8500, 14, 5], ['Weekend holdall', 42000, 60, 24]]
const HOURS_DAY = 6
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'saddlestone-leather', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3368), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { shop: 'Saddlestone Leather', currency: 'GBP', sequence: '100' }); if (!get('SELECT 1 FROM goods LIMIT 1')) { for (const g of GOODS) run('INSERT INTO goods VALUES(?,?,?,?)', ...g); for (const c of COLOURS) run('INSERT INTO hides VALUES(?,?)', c, 120) } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency'] })
  const today = () => isoDay(now())
  // Working days for the bench to clear everything up to and including an order.
  const due = (hours) => { let days = Math.max(1, Math.ceil(hours / HOURS_DAY)), d = today(); while (days) { d = addDays(d, 1); if (![0, 6].includes(new Date(d + 'T12:00:00').getDay())) days-- } return d }
  const queued = () => all("SELECT o.id, g.hours FROM orders o JOIN goods g ON g.name=o.item WHERE o.state IN ('queued','cutting') ORDER BY CASE o.state WHEN 'cutting' THEN 0 ELSE 1 END, o.at, o.rowid")
  const eta = (oid) => { let hours = 0; for (const x of queued()) { hours += x.hours; if (x.id === oid) return due(hours) } return null }
  const hide = (colour) => get('SELECT area FROM hides WHERE colour=?', colour).area
  // Leather already promised to queued orders is not free to sell again.
  const promised = (colour) => get("SELECT COALESCE(SUM(g.area),0) n FROM orders o JOIN goods g ON g.name=o.item WHERE o.colour=? AND o.state='queued'", colour).n
  const spare = (colour) => hide(colour) - promised(colour)
  const order = (b) => tx(() => { const g = get('SELECT * FROM goods WHERE name=?', String(b.item)); must(g, 'Choose a piece', 404); must(COLOURS.includes(b.colour), 'Tan, chestnut or black'); must(spare(b.colour) >= g.area, `Not enough ${b.colour.toLowerCase()} leather until the next hide arrives`, 409); const initials = text(b.initials, 4).toUpperCase(); must(/^[A-Z .&]*$/.test(initials), 'Initials are letters only'); const token = id() + id(), mail = email(b.email), oid = id(); run('INSERT INTO orders(id,token,name,email,address,item,colour,initials,price,at) VALUES(?,?,?,?,?,?,?,?,?,?)', oid, token, str(b.name, 'Your name', 80), mail, str(b.address, 'Address', 300), g.name, b.colour, initials, g.price + (initials ? 800 : 0), now().getTime()); notify(mail, `${g.name} in ${b.colour.toLowerCase()}`, `Pay to keep your place. /?order=${token}`); emit('order.placed', { item: g.name }); return { token } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Not found', 404); return o }
  const move = (oid, b, user) => tx(() => {
    const o = one(oid)
    if (b.what === 'paid') { must(!o.paid && o.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id) }
    else if (b.what === 'cut') { must(o.state === 'queued', 'Already cut', 409); must(o.paid, 'Paid orders are cut', 409); const g = get('SELECT area FROM goods WHERE name=?', o.item); must(hide(o.colour) >= g.area, 'Not enough leather', 409); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); run('UPDATE hides SET area=area-? WHERE colour=?', g.area, o.colour); run("UPDATE orders SET state='cutting', serial=? WHERE id=?", `SL-${seq}`, o.id); notify(o.email, 'Your leather is cut', 'No changes from here.') }
    else if (b.what === 'sent') { must(o.state === 'cutting', 'Cut it first', 409); run("UPDATE orders SET state='sent', sent=? WHERE id=?", today(), o.id); notify(o.email, `On its way, ${o.serial}`, 'Keep the number for lifetime restitching.') }
    else { must(b.what === 'cancel' && o.state === 'queued', 'Already cut', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); if (o.paid) notify(o.email, 'Cancelled', 'Your money is on its way back.') }
    audit(user.name, `${b.what} ${o.item} ${o.name}`)
  })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => ({ shop: setting('shop'), currency: setting('currency'), item: o.item, colour: o.colour, initials: o.initials, price: o.price, state: o.state, serial: o.serial, paid: !!o.paid, eta: eta(o.id), sent: o.sent, repairs: all('SELECT problem, state, asked, back FROM repairs WHERE orderid=? ORDER BY rowid', o.id) })
  const claim = (b) => tx(() => { const o = get("SELECT * FROM orders WHERE serial=? AND state='sent'", String(b.serial).trim().toUpperCase()); must(o, 'We cannot find that number. Ring us.', 404); must(!get("SELECT 1 FROM repairs WHERE orderid=? AND state<>'returned'", o.id), 'We already have a repair open for it', 409); run('INSERT INTO repairs(id,orderid,problem,asked) VALUES(?,?,?,?)', id(), o.id, str(b.problem, 'What has come undone', 600), today()); notify(o.email, `Restitching ${o.serial}`, 'Send it to us. Stitching is free for life.'); emit('repair.asked', { serial: o.serial }); return { ok: true } })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), colours: COLOURS, goods: all('SELECT * FROM goods ORDER BY price').map((g) => ({ ...g, colours: COLOURS.filter((c) => spare(c) >= g.area) })) }))
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return order(body) })
  route('POST', '/api/public/repair', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 20); return claim(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', () => ({ currency: setting('currency'), hides: COLOURS.map((c) => ({ colour: c, area: hide(c), spare: spare(c) })), orders: all("SELECT * FROM orders WHERE state<>'cancelled' ORDER BY CASE state WHEN 'cutting' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END, at").map(({ token, ...o }) => ({ ...o, eta: eta(o.id) })), repairs: all("SELECT r.id, r.problem, r.state, r.asked, o.serial, o.item, o.name FROM repairs r JOIN orders o ON o.id=r.orderid WHERE r.state<>'returned' ORDER BY r.rowid") }))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/repairs/:id', 'staff', ({ params }) => tx(() => { const r = get('SELECT * FROM repairs WHERE id=?', params.id); must(r && r.state !== 'returned', 'Not open', 409); run('UPDATE repairs SET state=?, back=? WHERE id=?', r.state === 'asked' ? 'on the bench' : 'returned', r.state === 'asked' ? null : today(), r.id) }))
  route('POST', '/api/hides', 'staff', ({ body, user }) => { must(COLOURS.includes(body.colour), 'Which colour?'); run('UPDATE hides SET area=area+? WHERE colour=?', int(body.area, 'Square feet', 1, 5000), body.colour); audit(user.name, `hide ${body.colour} ${body.area}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'what_can_be_made', description: 'Pieces, prices in pence and colours with leather in stock', inputSchema: object({}), run: () => all('SELECT * FROM goods ORDER BY price').map((g) => ({ item: g.name, price_pence: g.price, colours: COLOURS.filter((c) => spare(c) >= g.area) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Saddlestone Leather is running: http://localhost:${await build().listen()}`)
