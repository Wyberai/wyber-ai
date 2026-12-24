// Homecook Classes: cook beside someone who knows. Small classes with a seat
// limit and a minimum to run, allergies gathered for the cook, a waiting list
// that is offered seats in order, gift vouchers, and a fair cancellation rule.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, title TEXT NOT NULL, cook TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, seats INTEGER NOT NULL, minimum INTEGER NOT NULL, price INTEGER NOT NULL, menu TEXT NOT NULL, allergens TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, class TEXT NOT NULL REFERENCES classes(id), name TEXT NOT NULL, email TEXT NOT NULL, seats INTEGER NOT NULL, allergies TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, voucher TEXT, voucher_used INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, offered_until TEXT, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS vouchers(code TEXT PRIMARY KEY, value INTEGER NOT NULL, left_ INTEGER NOT NULL, to_name TEXT NOT NULL, expires TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'homecook-classes', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3178), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { school: 'Homecook Classes', currency: 'USD', freeDays: '5', offerHours: '24', runBy: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM classes').length) { const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); for (const [t, c, n, tm, s, m, p, menu, a] of [['Hand-rolled pasta', 'Nonna Pia', 8, '18:30', 8, 3, 6500, 'Tagliatelle, ravioli, sage butter', 'gluten, egg, milk'], ['South Indian breakfast', 'Lakshmi', 12, '10:00', 10, 4, 5500, 'Dosa, idli, two chutneys', 'mustard'], ['Bread from scratch', 'Owen', 20, '09:30', 6, 3, 7000, 'Sourdough and focaccia', 'gluten']]) run('INSERT INTO classes(id,title,cook,date,time,seats,minimum,price,menu,allergens) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), t, c, d(n), tm, s, m, p, menu, a) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'freeDays', 'offerHours', 'runBy'] })
  const today = () => isoDay(now())
  const klass = (cid) => { const c = get('SELECT * FROM classes WHERE id=?', String(cid)); must(c, 'Class not found', 404); return c }
  const held = (cid) => get("SELECT COALESCE(SUM(seats),0) n FROM places WHERE class=? AND state IN ('booked','offered')", cid).n
  const booked = (cid) => get("SELECT COALESCE(SUM(seats),0) n FROM places WHERE class=? AND state='booked'", cid).n
  const left = (c) => Math.max(0, c.seats - held(c.id))
  const stage = (c) => (left(c) === 0 ? 'full' : booked(c.id) >= c.minimum ? 'filling' : 'open')
  // Offers that have timed out go to the next in the queue that fits.
  const offer = (cid) => { const c = klass(cid); if (c.state !== 'open' || c.date <= today()) return; run("UPDATE places SET state='missed' WHERE class=? AND state='offered' AND offered_until<?", cid, now().toISOString()); for (const p of all("SELECT * FROM places WHERE class=? AND state='waiting' ORDER BY seq", cid)) { if (p.seats > left(c)) continue; const until = new Date(now().getTime() + Number(setting('offerHours')) * 36e5).toISOString(); run("UPDATE places SET state='offered', offered_until=? WHERE id=?", until, p.id); notify(p.email, `A seat is free for ${c.title}`, `Take it within ${setting('offerHours')} hours: /?place=${p.token}`) } }
  const card = (c) => ({ id: c.id, title: c.title, cook: c.cook, date: c.date, time: c.time, price: c.price, menu: c.menu, allergens: c.allergens, left: left(c), minimum: c.minimum, stage: stage(c) })
  const upcoming = () => all("SELECT * FROM classes WHERE state='open' AND date>? ORDER BY date, time", today()).map((c) => { offer(c.id); return card(c) })

  const voucher = (code) => { const v = get('SELECT * FROM vouchers WHERE code=?', String(code).trim().toUpperCase()); must(v && v.expires >= today() && v.left_ > 0, 'That voucher cannot be used'); return v }
  const pay = (pid) => { const p = get('SELECT * FROM places WHERE id=?', pid); if (!p.voucher) return; const v = get('SELECT * FROM vouchers WHERE code=?', p.voucher); const used = Math.min(v.left_, p.price - p.voucher_used); run('UPDATE vouchers SET left_=left_-? WHERE code=?', used, v.code); run('UPDATE places SET voucher_used=voucher_used+?, paid=paid+? WHERE id=?', used, used, p.id) }
  const book = (b) => tx(() => { const c = klass(b.class); offer(c.id); must(c.state === 'open' && c.date > today(), 'That class is not taking bookings', 409); const seats = int(b.seats, 'Seats', 1, 4), to = email(b.email); must(!get("SELECT 1 FROM places WHERE class=? AND email=? AND state IN ('booked','offered','waiting')", c.id, to), 'You already have a place or are waiting', 409); must(seats <= c.seats, 'That is more than the class takes', 409); const v = b.voucher ? voucher(b.voucher) : null; const state = seats <= left(c) ? 'booked' : 'waiting'; const pid = id(), token = id() + id(), seq = get('SELECT COALESCE(MAX(seq),0)+1 n FROM places').n, ref = 'HC' + (100 + seq); run('INSERT INTO places(id,token,ref,class,name,email,seats,allergies,price,voucher,state,seq) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', pid, token, ref, c.id, str(b.name, 'Name', 60), to, seats, text(b.allergies, 300), c.price * seats, v?.code ?? null, state, seq); if (state === 'booked') pay(pid); notify(to, state === 'booked' ? `${ref}: see you on ${c.date}` : `${ref}: you are on the waiting list`, `/?place=${token}`); emit('class.booked', { ref, state }); return { token, ref, state } })
  // Money comes back to the voucher first, the rest is a refund to send.
  const release = (p, full) => { if (p.voucher_used && full) run('UPDATE vouchers SET left_=left_+? WHERE code=?', p.voucher_used, p.voucher); return full ? p.paid - p.voucher_used : 0 }
  const cancel = (p, who) => tx(() => { const c = klass(p.class); must(['booked', 'offered', 'waiting'].includes(p.state) && c.date > today(), 'Nothing to cancel', 409); const inTime = c.date >= addDays(today(), Number(setting('freeDays'))); const refund = release(p, inTime); run('UPDATE places SET state=?, paid=? WHERE id=?', refund > 0 ? 'refund due' : 'cancelled', refund > 0 ? refund : inTime ? 0 : p.paid, p.id); audit(who, `${p.ref} cancelled`); offer(c.id) })
  const callOff = (cid, b, user) => tx(() => { const c = klass(cid); must(c.state === 'open' && c.date >= today(), 'Not open', 409); const why = str(b.why, 'Why', 200); run("UPDATE classes SET state='called off' WHERE id=?", c.id); const hit = all("SELECT * FROM places WHERE class=? AND state IN ('booked','offered','waiting')", c.id); for (const p of hit) { const refund = release(p, true); run('UPDATE places SET state=?, paid=? WHERE id=?', refund > 0 ? 'refund due' : 'cancelled', Math.max(0, refund), p.id); notify(p.email, `${c.title} on ${c.date} is off`, `${why}. Everything paid comes back.`) } audit(user.name, `${c.title} called off`); emit('class.called_off', { title: c.title }); return { told: hit.length } })
  const sweep = () => { for (const c of all("SELECT id FROM classes WHERE state='open' AND date>?", today())) offer(c.id) }

  route('GET', '/api/kitchen', 'staff', () => { sweep(); return { today: today(), currency: setting('currency'), runBy: Number(setting('runBy')), classes: all("SELECT * FROM classes WHERE date>=? ORDER BY date, time", today()).map((c) => ({ ...c, booked: booked(c.id), stage: c.state === 'open' ? stage(c) : c.state, short: c.state === 'open' && booked(c.id) < c.minimum && c.date <= addDays(today(), Number(setting('runBy'))), places: all("SELECT id, ref, name, email, seats, allergies, price, paid, state, voucher FROM places WHERE class=? AND state IN ('booked','offered','waiting') ORDER BY seq", c.id) })), refunds: all("SELECT id, ref, name, email, paid FROM places WHERE state='refund due'"), vouchers: all('SELECT * FROM vouchers ORDER BY expires DESC LIMIT 100') } })
  route('POST', '/api/places/:id/paid', 'staff', ({ params, user }) => { const p = get('SELECT * FROM places WHERE id=?', params.id); must(p && p.state === 'booked' && p.paid < p.price, 'Nothing to take', 409); run('UPDATE places SET paid=price WHERE id=?', p.id); audit(user.name, `${p.ref} paid`) })
  route('POST', '/api/places/:id/refunded', 'staff', ({ params, user }) => { must(run("UPDATE places SET state='cancelled', paid=0 WHERE id=? AND state='refund due'", params.id).changes, 'Nothing to refund', 409); audit(user.name, 'refund sent') })
  route('POST', '/api/classes/:id/calloff', 'staff', ({ params, body, user }) => callOff(params.id, body, user))
  route('POST', '/api/classes', 'owner', ({ body }) => { const date = day(body.date), time = str(body.time, 'Time', 5); must(date > today() && /^\d\d:\d\d$/.test(time), 'A day after today and a time'); const seats = int(body.seats, 'Seats', 1, 60); run('INSERT INTO classes(id,title,cook,date,time,seats,minimum,price,menu,allergens) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), str(body.title, 'Class', 80), str(body.cook, 'Cook', 60), date, time, seats, int(body.minimum, 'Minimum', 1, seats), int(body.price, 'Price', 0, 1e7), str(body.menu, 'Menu', 300), text(body.allergens, 200)) })
  route('POST', '/api/vouchers', 'staff', ({ body, user }) => { const value = int(body.value, 'Value', 100, 1e7); const code = id().replace(/[-_]/g, 'X').slice(0, 8).toUpperCase(); run('INSERT INTO vouchers VALUES(?,?,?,?,?)', code, value, value, str(body.to_name, 'For', 60), addDays(today(), 365)); audit(user.name, `voucher ${value}`); return { code } })

  route('GET', '/api/public/classes', 'anyone', () => ({ school: setting('school'), currency: setting('currency'), freeDays: Number(setting('freeDays')), classes: upcoming() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('cook:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const p = get('SELECT * FROM places WHERE token=?', t); must(p, 'Booking not found', 404); offer(p.class); return get('SELECT * FROM places WHERE token=?', t) }
  const view = (p) => { const c = klass(p.class); return { school: setting('school'), currency: setting('currency'), ref: p.ref, state: p.state, title: c.title, date: c.date, time: c.time, cook: c.cook, menu: c.menu, allergens: c.allergens, seats: p.seats, allergies: p.allergies, price: p.price, paid: p.paid, offered_until: p.offered_until, freeDays: Number(setting('freeDays')), canCancel: ['booked', 'offered', 'waiting'].includes(p.state) && c.date > today() } }
  route('GET', '/api/public/place/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/place/:token', 'anyone', ({ params, body, req }) => { limit('cook2:' + req.socket.remoteAddress, 30); const p = byToken(params.token); if (body.action === 'accept') tx(() => { must(p.state === 'offered', 'That offer has ended', 409); run("UPDATE places SET state='booked', offered_until=NULL WHERE id=?", p.id); pay(p.id) }); else { must(body.action === 'cancel', 'Unknown action'); cancel(p, 'customer') } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'classes', description: 'Upcoming cooking classes with seats left and allergens', inputSchema: object({}), run: () => upcoming().map(({ id: _, ...c }) => c) },
    { name: 'at_risk', description: 'Classes soon that are under their minimum', inputSchema: object({}), run: () => all("SELECT * FROM classes WHERE state='open' AND date>=? AND date<=?", today(), addDays(today(), Number(setting('runBy')))).filter((c) => booked(c.id) < c.minimum).map((c) => ({ title: c.title, date: c.date, booked: booked(c.id), minimum: c.minimum })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Homecook Classes is running: http://localhost:${await build().listen()}`)
