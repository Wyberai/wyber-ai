// Ticketbarn: local gigs without the fees shock. The price shown is the price
// paid, each ticket has its own code scanned once at the door, refunds go back
// on sale, and the artist's settlement is worked out.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS gigs(id TEXT PRIMARY KEY, title TEXT NOT NULL, act TEXT NOT NULL, date TEXT NOT NULL, doors TEXT NOT NULL, capacity INTEGER NOT NULL, price INTEGER NOT NULL, fee INTEGER NOT NULL, costs INTEGER NOT NULL, split INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'on');
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, gig TEXT NOT NULL REFERENCES gigs(id), name TEXT NOT NULL, email TEXT NOT NULL, at TEXT NOT NULL, via TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(code TEXT PRIMARY KEY, orderid TEXT NOT NULL REFERENCES orders(id), gig TEXT NOT NULL, paid INTEGER NOT NULL, fee INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'valid', used_at TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ticketbarn', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3125), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { barn: 'Ticketbarn', currency: 'USD', refundDays: '3' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['barn', 'currency', 'refundDays'] })
  const today = () => isoDay(now())

  const gig = (g) => { const x = get('SELECT * FROM gigs WHERE id=?', String(g)); must(x, 'Gig not found', 404); return x }
  const sold = (gid) => get("SELECT COUNT(*) n FROM tickets WHERE gig=? AND state<>'refunded'", gid).n
  const shape = (g) => { const n = sold(g.id), left = g.capacity - n; return { ...g, sold: n, left, total: g.price + g.fee, stage: g.state === 'cancelled' ? 'cancelled' : left <= 0 ? 'sold out' : left <= Math.max(5, g.capacity * 0.1) ? 'low' : 'on sale' } }
  const upcoming = () => all('SELECT * FROM gigs WHERE date>=? ORDER BY date, doors', today()).map(shape)
  const code = () => id().replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()

  const buy = (b, via) => tx(() => { const g = shape(gig(b.gig)); must(g.state === 'on' && g.date >= today(), 'Not on sale', 409); const qty = int(b.qty, 'Tickets', 1, via === 'door' ? 20 : 6); must(qty <= g.left, g.left > 0 ? `Only ${g.left} left` : 'Sold out', 409); const to = email(b.email); if (via === 'online') must(get("SELECT COUNT(*) n FROM tickets t JOIN orders o ON o.id=t.orderid WHERE o.email=? AND t.gig=? AND t.state<>'refunded'", to, g.id).n + qty <= 6, 'Six tickets per person for a gig', 409); const oid = id(), token = id() + id(); run('INSERT INTO orders VALUES(?,?,?,?,?,?,?)', oid, token, g.id, str(b.name, 'Name', 60), to, today(), via); const codes = []; for (let i = 0; i < qty; i++) { const c = code(); codes.push(c); run('INSERT INTO tickets(code,orderid,gig,paid,fee) VALUES(?,?,?,?,?)', c, oid, g.id, g.total, g.fee) } notify(to, `${qty} ticket(s): ${g.title}, ${g.date}`, `/?order=${token}`); emit('tickets.sold', { title: g.title, qty, via }); return { token, codes, total: g.total * qty } })
  // A code gets one person through the door, once.
  const scan = (gid, raw, user) => tx(() => { const g = gig(gid); const t = get('SELECT t.*, o.name FROM tickets t JOIN orders o ON o.id=t.orderid WHERE t.code=?', String(raw ?? '').trim().toUpperCase()); if (!t || t.gig !== g.id) return { admit: false, why: t ? 'Ticket is for another gig' : 'No such ticket' }; if (t.state === 'refunded') return { admit: false, why: 'Refunded' }; if (t.used_at) return { admit: false, why: `Already used at ${t.used_at}` }; const at = `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`; run('UPDATE tickets SET used_at=? WHERE code=?', at, t.code); return { admit: true, why: t.name } })
  const refund = (t, why) => { must(t.state === 'valid' && !t.used_at, 'That ticket cannot be refunded', 409); run("UPDATE tickets SET state='refunded' WHERE code=?", t.code) }
  const cancelGig = (gid, user) => tx(() => { const g = gig(gid); must(g.state === 'on', 'Already cancelled', 409); run("UPDATE gigs SET state='cancelled' WHERE id=?", g.id); for (const o of all('SELECT DISTINCT o.email, o.id FROM orders o JOIN tickets t ON t.orderid=o.id WHERE o.gig=?', g.id)) { const amount = get("SELECT COALESCE(SUM(paid),0) n FROM tickets WHERE orderid=? AND state='valid'", o.id).n; run("UPDATE tickets SET state='refunded' WHERE orderid=? AND state='valid'", o.id); notify(o.email, `Cancelled: ${g.title}`, `Refund due: ${(amount / 100).toFixed(2)}`) } audit(user.name, `cancelled ${g.title}`) })
  // Booking fees are the barn's; the rest, less costs, is shared with the act.
  const settlement = (g) => { const r = get("SELECT COUNT(*) n, COALESCE(SUM(paid-fee),0) face, COALESCE(SUM(fee),0) fees, SUM(used_at IS NOT NULL) came FROM tickets WHERE gig=? AND state='valid'", g.id); const net = Math.max(0, r.face - g.costs); const act = Math.round((net * g.split) / 100); return { title: g.title, act: g.act, date: g.date, sold: r.n, came: r.came ?? 0, face: r.face, fees: r.fees, costs: g.costs, actShare: act, barn: r.face - act + r.fees - g.costs } }

  route('GET', '/api/box', 'staff', () => ({ today: today(), currency: setting('currency'), gigs: upcoming().map((g) => ({ ...g, came: get('SELECT COUNT(*) n FROM tickets WHERE gig=? AND used_at IS NOT NULL', g.id).n })), orders: all("SELECT o.name, o.email, o.at, o.via, g.title, GROUP_CONCAT(t.code, ' ') codes FROM orders o JOIN gigs g ON g.id=o.gig JOIN tickets t ON t.orderid=o.id WHERE g.date>=? GROUP BY o.id ORDER BY o.rowid DESC LIMIT 60", today()) }))
  route('GET', '/api/settlements', 'owner', () => all("SELECT * FROM gigs WHERE state='on' AND date>=? ORDER BY date", addDays(today(), -60)).map(settlement))
  route('POST', '/api/gigs', 'owner', ({ body }) => { const date = day(body.date); must(date >= today(), 'Pick a date ahead'); const doors = str(body.doors, 'Doors', 5); must(/^\d\d:\d\d$/.test(doors), 'Time like 19:30'); run('INSERT INTO gigs(id,title,act,date,doors,capacity,price,fee,costs,split) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), str(body.title, 'Title', 80), str(body.act, 'Act', 80), date, doors, int(body.capacity, 'Capacity', 1, 100000), int(body.price, 'Price', 0, 1e7), int(body.fee, 'Booking fee', 0, 1e6), int(body.costs, 'Costs', 0, 1e9), int(body.split, "Act's share, percent", 0, 100)) })
  route('POST', '/api/gigs/:id/door', 'staff', ({ params, body }) => buy({ ...body, gig: params.id }, 'door'))
  route('POST', '/api/gigs/:id/scan', 'staff', ({ params, body, user }) => scan(params.id, body.code, user))
  route('POST', '/api/gigs/:id/cancel', 'owner', ({ params, user }) => cancelGig(params.id, user))
  route('POST', '/api/tickets/:code/refund', 'staff', ({ params, user }) => { const t = get('SELECT * FROM tickets WHERE code=?', params.code.toUpperCase()); must(t, 'No such ticket', 404); refund(t); audit(user.name, 'refunded a ticket') })

  route('GET', '/api/public/gigs', 'anyone', () => ({ barn: setting('barn'), currency: setting('currency'), gigs: upcoming().map(({ costs, split, capacity, sold: _, fee, price, state, ...g }) => ({ ...g, fee, price })) }))
  route('POST', '/api/public/buy', 'anyone', ({ body, req }) => { limit('buy:' + req.socket.remoteAddress, 12); return buy(body, 'online') })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => { const g = gig(o.gig); const open = g.state === 'on' && addDays(today(), Number(setting('refundDays'))) <= g.date; return { barn: setting('barn'), currency: setting('currency'), title: g.title, act: g.act, date: g.date, doors: g.doors, cancelled: g.state === 'cancelled', tickets: all('SELECT code, paid, state, used_at FROM tickets WHERE orderid=?', o.id).map((t) => ({ ...t, canRefund: open && t.state === 'valid' && !t.used_at })) } }
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('order:' + req.socket.remoteAddress, 20); const o = byToken(params.token); tx(() => { const t = get('SELECT * FROM tickets WHERE code=? AND orderid=?', String(body.code), o.id); must(t, 'Not your ticket', 404); const g = gig(o.gig); must(g.state === 'on' && addDays(today(), Number(setting('refundDays'))) <= g.date, 'Too late to refund', 409); refund(t); notify(o.email, `Refund for ${g.title}`, `${(t.paid / 100).toFixed(2)}`) }); return view(o) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'gig_sales', description: 'Upcoming gigs with tickets sold and left', inputSchema: object({}), run: () => upcoming().map((g) => ({ title: g.title, date: g.date, sold: g.sold, left: g.left, status: g.stage })) },
    { name: 'settlements', description: 'Money split per gig, in cents', inputSchema: object({}), run: () => all("SELECT * FROM gigs WHERE state='on'").map(settlement) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ticketbarn is running: http://localhost:${await build().listen()}`)
