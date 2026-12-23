// Greenroom Tickets: community theatre, best seats first. A real seat map with
// rows priced by band, best-available picked together, a short hold while
// buying, concessions, door check-in by code, and exchanges between nights.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS shows(id TEXT PRIMARY KEY, title TEXT NOT NULL, about TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, rows_ INTEGER NOT NULL, per_row INTEGER NOT NULL, front INTEGER NOT NULL, rear INTEGER NOT NULL, front_rows INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, UNIQUE(date, time));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, show TEXT NOT NULL REFERENCES shows(id), name TEXT NOT NULL, email TEXT NOT NULL, total INTEGER NOT NULL, paid TEXT, state TEXT NOT NULL DEFAULT 'reserved', expires TEXT, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS seats(show TEXT NOT NULL, seat TEXT NOT NULL, ord TEXT NOT NULL, concession INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL, admitted TEXT, PRIMARY KEY(show, seat));
`
const ROWS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'greenroom-tickets', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3181), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { theatre: 'Greenroom Tickets', currency: 'USD', concession: '30', payHours: '48' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM shows').length) { const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); for (const [n, t] of [[9, '19:30'], [10, '19:30'], [11, '14:30']]) run('INSERT INTO shows(id,title,about,date,time,rows_,per_row,front,rear,front_rows) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), 'The Lantern Makers', 'A new play by our writers’ group', d(n), t, 8, 12, 1800, 1200, 3) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['theatre', 'currency', 'concession', 'payHours'] })
  const today = () => isoDay(now())
  // Unpaid reservations that have timed out give their seats back.
  const sweep = () => { for (const o of all("SELECT * FROM orders WHERE state='reserved' AND expires<?", now().toISOString())) { run('DELETE FROM seats WHERE ord=?', o.id); run("UPDATE orders SET state='released' WHERE id=?", o.id); notify(o.email, `${o.ref}: your seats have been released`, 'They were not paid for in time.') } }
  const show = (sid) => { const s = get('SELECT * FROM shows WHERE id=?', String(sid)); must(s, 'Performance not found', 404); return s }
  const sold = (sid) => new Set(all('SELECT seat FROM seats WHERE show=?', sid).map((x) => x.seat))
  const priceOf = (s, row) => (row < s.front_rows ? s.front : s.rear)
  const rowOf = (seat) => ROWS.indexOf(seat[0])
  const stage = (s) => { const left = s.rows_ * s.per_row - sold(s.id).size; return left <= 0 ? 'sold out' : left <= s.rows_ * s.per_row * 0.15 ? 'last seats' : 'on sale' }
  // Best available: the front-most row with that many together, as central as possible.
  const best = (s, n) => { const taken = sold(s.id); for (let r = 0; r < s.rows_; r++) { let pick = null, dist = Infinity; for (let start = 1; start + n - 1 <= s.per_row; start++) { const block = Array.from({ length: n }, (_, i) => ROWS[r] + (start + i)); if (block.some((x) => taken.has(x))) continue; const d = Math.abs(start + (n - 1) / 2 - (s.per_row + 1) / 2); if (d < dist) { dist = d; pick = block } } if (pick) return pick } return null }
  const seatPrice = (s, seat, conc) => { const p = priceOf(s, rowOf(seat)); return conc ? Math.round((p * (100 - Number(setting('concession')))) / 100) : p }
  const valid = (s, seat) => { const m = /^([A-Z])(\d+)$/.exec(seat); return !!m && ROWS.indexOf(m[1]) >= 0 && ROWS.indexOf(m[1]) < s.rows_ && Number(m[2]) >= 1 && Number(m[2]) <= s.per_row }

  const reserve = (b) => tx(() => { sweep(); const s = show(b.show); must(!s.off && s.date >= today(), 'That performance is closed', 409); const chosen = Array.isArray(b.seats) && b.seats.length ? [...new Set(b.seats.map((x) => String(x).toUpperCase()))] : best(s, int(b.count, 'Tickets', 1, 8)); must(chosen, 'There are not that many seats together', 409); must(chosen.length <= 8, 'Eight seats at most'); must(chosen.every((x) => valid(s, x)), 'No such seat'); const taken = sold(s.id); must(!chosen.some((x) => taken.has(x)), 'One of those seats has just gone', 409); const conc = int(b.concessions || 0, 'Concessions', 0, chosen.length); const oid = id(), token = id() + id(), seq = get('SELECT COALESCE(MAX(seq),0)+1 n FROM orders').n, ref = 'GR' + (1000 + seq), to = email(b.email); const prices = chosen.map((x, i) => seatPrice(s, x, i < conc)); const total = prices.reduce((a, c) => a + c, 0); const expires = new Date(now().getTime() + Number(setting('payHours')) * 36e5).toISOString(); run('INSERT INTO orders(id,token,ref,show,name,email,total,expires,seq) VALUES(?,?,?,?,?,?,?,?,?)', oid, token, ref, s.id, str(b.name, 'Name', 60), to, total, expires, seq); chosen.forEach((x, i) => run('INSERT INTO seats(show,seat,ord,concession,price) VALUES(?,?,?,?,?)', s.id, x, oid, i < conc ? 1 : 0, prices[i])); notify(to, `${ref}: ${chosen.join(', ')} for ${s.title}`, `Your tickets: /?order=${token}`); emit('seats.reserved', { ref, seats: chosen.length }); return { token, ref, seats: chosen, total } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Booking not found', 404); return o }
  const seatsOf = (oid) => all('SELECT seat, concession, price, admitted FROM seats WHERE ord=? ORDER BY seat', oid)
  const pay = (oid, user) => tx(() => { sweep(); const o = one(oid); must(o.state === 'reserved', `It is ${o.state}`, 409); run("UPDATE orders SET state='paid', paid=?, expires=NULL WHERE id=?", today(), o.id); audit(user.name, `${o.ref} paid ${o.total}`) })
  const release = (o, who) => tx(() => { must(o.state === 'reserved', 'Paid tickets can be exchanged, not cancelled', 409); run('DELETE FROM seats WHERE ord=?', o.id); run("UPDATE orders SET state='released' WHERE id=?", o.id); audit(who, `${o.ref} released`) })
  // Swap to another night in the same seats or the best available; prices must match or be settled at the door.
  const exchange = (o, b) => tx(() => { sweep(); const from = show(o.show), to = show(b.show); must(['reserved', 'paid'].includes(o.state) && from.date > today(), 'Too late to exchange', 409); must(to.id !== from.id && !to.off && to.date > today() && to.title === from.title, 'Choose another night of the same show', 409); const mine = seatsOf(o.id); must(!mine.some((x) => x.admitted), 'Already used', 409); const chosen = best(to, mine.length); must(chosen, 'Not enough seats together that night', 409); const prices = chosen.map((x, i) => seatPrice(to, x, mine[i].concession)); const total = prices.reduce((a, c) => a + c, 0); must(o.state !== 'paid' || total <= o.total, 'Those seats cost more: ring the box office', 409); run('DELETE FROM seats WHERE ord=?', o.id); chosen.forEach((x, i) => run('INSERT INTO seats(show,seat,ord,concession,price) VALUES(?,?,?,?,?)', to.id, x, o.id, mine[i].concession, prices[i])); run('UPDATE orders SET show=?, total=? WHERE id=?', to.id, o.state === 'paid' ? o.total : total, o.id); notify(o.email, `${o.ref} moved to ${to.date}`, `New seats ${chosen.join(', ')}. /?order=${o.token}`) })
  const admit = (b, user) => tx(() => { const ref = str(b.ref, 'Booking reference', 10).toUpperCase(); const o = get('SELECT * FROM orders WHERE ref=?', ref); must(o && o.state !== 'released', 'No such booking', 404); const s = show(o.show); must(s.date === today(), `That booking is for ${s.date}`, 409); must(o.state === 'paid', 'Take payment first', 409); const r = run('UPDATE seats SET admitted=? WHERE ord=? AND admitted IS NULL', now().toISOString(), o.id); must(r.changes, 'Already admitted', 409); audit(user.name, `${ref} admitted`); return { admitted: r.changes, seats: seatsOf(o.id).map((x) => x.seat) } })

  const card = (s) => ({ id: s.id, title: s.title, about: s.about, date: s.date, time: s.time, front: s.front, rear: s.rear, stage: stage(s), left: s.rows_ * s.per_row - sold(s.id).size })
  const upcoming = () => { sweep(); return all('SELECT * FROM shows WHERE off=0 AND date>=? ORDER BY date, time', today()).map(card) }
  route('GET', '/api/box', 'staff', ({ query }) => { sweep(); const shows = all('SELECT * FROM shows WHERE date>=? ORDER BY date, time', today()); const s = query.show ? show(query.show) : shows[0]; return { today: today(), currency: setting('currency'), shows: shows.map((x) => ({ ...card(x), off: !!x.off })), current: s ? { ...card(s), rows: s.rows_, per_row: s.per_row, taken: all('SELECT x.seat, x.admitted, o.ref, o.name, o.state FROM seats x JOIN orders o ON o.id=x.ord WHERE x.show=?', s.id), orders: all("SELECT * FROM orders WHERE show=? AND state<>'released' ORDER BY seq", s.id).map(({ token, ...o }) => ({ ...o, seats: seatsOf(o.id) })), takings: get("SELECT COALESCE(SUM(total),0) n FROM orders WHERE show=? AND state='paid'", s.id).n } : null } })
  route('POST', '/api/orders/:id/pay', 'staff', ({ params, user }) => pay(params.id, user))
  route('POST', '/api/orders/:id/release', 'staff', ({ params, user }) => release(one(params.id), user.name))
  route('POST', '/api/admit', 'staff', ({ body, user }) => admit(body, user))
  route('POST', '/api/shows', 'owner', ({ body }) => { const date = day(body.date), time = str(body.time, 'Time', 5); must(date >= today() && /^\d\d:\d\d$/.test(time), 'A day and a time'); must(!get('SELECT 1 FROM shows WHERE date=? AND time=?', date, time), 'The stage is in use then', 409); const rows = int(body.rows, 'Rows', 1, 24); run('INSERT INTO shows(id,title,about,date,time,rows_,per_row,front,rear,front_rows) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), str(body.title, 'Title', 100), str(body.about, 'About', 200), date, time, rows, int(body.per_row, 'Seats a row', 1, 40), int(body.front, 'Front price', 0, 1e6), int(body.rear, 'Rear price', 0, 1e6), int(body.front_rows, 'Front rows', 0, rows)) })

  route('GET', '/api/public/shows', 'anyone', () => ({ theatre: setting('theatre'), currency: setting('currency'), concession: Number(setting('concession')), payHours: Number(setting('payHours')), shows: upcoming() }))
  route('GET', '/api/public/map/:show', 'anyone', ({ params }) => { sweep(); const s = show(params.show); return { rows: s.rows_, per_row: s.per_row, front_rows: s.front_rows, front: s.front, rear: s.rear, taken: [...sold(s.id)] } })
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('seat:' + req.socket.remoteAddress, 10); return reserve(body) })
  const byToken = (t) => { sweep(); const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Booking not found', 404); return o }
  const view = (o) => { const s = show(o.show); return { theatre: setting('theatre'), currency: setting('currency'), ref: o.ref, state: o.state, title: s.title, date: s.date, time: s.time, total: o.total, expires: o.expires, seats: seatsOf(o.id).map((x) => ({ seat: x.seat, concession: !!x.concession })), others: ['reserved', 'paid'].includes(o.state) && s.date > today() ? all('SELECT * FROM shows WHERE off=0 AND title=? AND date>? AND id<>? ORDER BY date', s.title, today(), s.id).map(card) : [] } }
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('seat2:' + req.socket.remoteAddress, 20); const o = byToken(params.token); if (body.action === 'exchange') exchange(o, body); else { must(body.action === 'release', 'Unknown action'); release(o, 'customer') } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'performances', description: 'Upcoming performances with seats left', inputSchema: object({}), run: () => upcoming().map(({ id: _, ...s }) => s) },
    { name: 'house_count', description: 'Sold, paid and admitted seats for each upcoming night', inputSchema: object({}), run: () => all('SELECT * FROM shows WHERE date>=? ORDER BY date', today()).map((s) => ({ date: s.date, time: s.time, sold: sold(s.id).size, admitted: get('SELECT COUNT(*) n FROM seats WHERE show=? AND admitted IS NOT NULL', s.id).n })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Greenroom Tickets is running: http://localhost:${await build().listen()}`)
