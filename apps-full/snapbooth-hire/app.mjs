// Snapbooth Hire: booths that make the party. Each booth is one physical unit,
// held by a deposit, with travel days blocked either side of far jobs, an
// attendant who cannot be in two places, extras counted, and balances chased.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS booths(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS extras(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crew(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, booth TEXT NOT NULL, date TEXT NOT NULL, from_day TEXT NOT NULL, to_day TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, venue TEXT NOT NULL, miles INTEGER NOT NULL, access TEXT NOT NULL, extras TEXT NOT NULL, total INTEGER NOT NULL, deposit INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'enquiry', attendant TEXT, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS money(id TEXT PRIMARY KEY, booking TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'snapbooth-hire', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3158), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Snapbooth Hire', currency: 'USD', freeMiles: '20', perMile: '150', farMiles: '100', deposit: '25', holdDays: '7', balanceDays: '14' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM booths').length) {
        for (const [n, a, p] of [['The Mirror', 'Full-length mirror booth with touch prompts', 42000], ['Retro Box', 'Curtained booth, film-style strips', 36000], ['360 Ring', 'Platform with a spinning camera', 52000]]) run('INSERT INTO booths(id,name,about,price) VALUES(?,?,?,?)', id(), n, a, p)
        for (const [n, p, s] of [['Guest book and pens', 4000, 3], ['Gold sequin backdrop', 3500, 2], ['Prop trunk', 2500, 4]]) run('INSERT INTO extras VALUES(?,?,?,?)', id(), n, p, s)
        for (const n of ['Alex', 'Priya']) run('INSERT INTO crew VALUES(?,?)', id(), n)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'freeMiles', 'perMile', 'farMiles', 'deposit', 'holdDays', 'balanceDays'] })
  const today = () => isoDay(now())
  const lapse = () => run("UPDATE bookings SET state='lapsed' WHERE state='enquiry' AND expires<?", today())
  const HOLDING = "state IN ('enquiry','booked','done')"
  // A far job takes the booth out the day before and the day after.
  const span = (date, miles) => (miles >= Number(setting('farMiles')) ? [addDays(date, -1), addDays(date, 1)] : [date, date])
  const boothFree = (bid, from, to, except) => !get(`SELECT 1 FROM bookings WHERE booth=? AND ${HOLDING} AND from_day<=? AND to_day>=? AND id<>?`, bid, to, from, except ?? '')
  const extraUsed = (xid, from, to) => all(`SELECT extras FROM bookings WHERE ${HOLDING} AND from_day<=? AND to_day>=?`, to, from).flatMap((b) => JSON.parse(b.extras)).filter((x) => x.id === xid).length
  const travel = (miles) => Math.max(0, miles - Number(setting('freeMiles'))) * Number(setting('perMile'))

  const quote = (b) => { const booth = get('SELECT * FROM booths WHERE id=? AND off=0', String(b.booth)); must(booth, 'Booth not found', 404); const date = day(b.date); must(date > today() && date <= addDays(today(), 540), 'Choose a future date within 18 months'); const miles = int(b.miles, 'Miles from us', 0, 400); const [from, to] = span(date, miles); const extras = (Array.isArray(b.extras) ? [...new Set(b.extras.map(String))] : []).map((x) => { const e = get('SELECT * FROM extras WHERE id=?', x); must(e, 'Extra not found', 404); must(extraUsed(e.id, from, to) < e.stock, `${e.name} is all out that day`, 409); return { id: e.id, name: e.name, price: e.price } }); const total = booth.price + travel(miles) + extras.reduce((s, x) => s + x.price, 0); return { booth, date, miles, from, to, extras, total, travel: travel(miles), deposit: Math.round((total * Number(setting('deposit'))) / 100) } }
  const enquire = (b) => tx(() => { lapse(); const q = quote(b); must(boothFree(q.booth.id, q.from, q.to), `${q.booth.name} is taken then`, 409); const token = id() + id(), ref = 'SB' + String(get('SELECT COUNT(*) n FROM bookings').n + 101), to = email(b.email); run('INSERT INTO bookings(id,token,ref,booth,date,from_day,to_day,name,email,phone,venue,miles,access,extras,total,deposit,expires) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, q.booth.id, q.date, q.from, q.to, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), str(b.venue, 'Venue', 200), q.miles, text(b.access, 300), JSON.stringify(q.extras), q.total, q.deposit, addDays(today(), Number(setting('holdDays')))); notify(to, `${ref}: ${q.booth.name} held for ${q.date}`, `Pay the deposit to keep it. /?booking=${token}`); emit('enquiry.received', { ref, date: q.date }); return { token, ref, total: q.total, deposit: q.deposit } })
  const one = (bid) => { lapse(); const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b, 'Booking not found', 404); return b }
  const paid = (bid) => get('SELECT COALESCE(SUM(amount),0) n FROM money WHERE booking=?', bid).n
  // The deposit is what turns an enquiry into a booking.
  const pay = (bid, b, user) => tx(() => { const x = one(bid); must(['enquiry', 'booked', 'done'].includes(x.state), `It is ${x.state}`, 409); const amount = int(b.amount, 'Amount', -1e8, 1e8); must(amount !== 0 && paid(x.id) + amount >= 0 && paid(x.id) + amount <= x.total, 'That is more than is owed, or less than nothing', 409); run('INSERT INTO money VALUES(?,?,?,?)', id(), x.id, amount, today()); if (x.state === 'enquiry' && paid(x.id) >= x.deposit) { run("UPDATE bookings SET state='booked' WHERE id=?", x.id); notify(x.email, `${x.ref} is booked`, `See you on ${x.date}. /?booking=${x.token}`); emit('booking.confirmed', { ref: x.ref, date: x.date }) } audit(user.name, `${x.ref} money ${amount}`) })
  const assign = (bid, b, user) => tx(() => { const x = one(bid); must(['enquiry', 'booked'].includes(x.state), `It is ${x.state}`, 409); const c = get('SELECT * FROM crew WHERE id=?', String(b.attendant)); must(c, 'Person not found', 404); const busy = get(`SELECT ref FROM bookings WHERE attendant=? AND ${HOLDING} AND id<>? AND from_day<=? AND to_day>=?`, c.id, x.id, x.to_day, x.from_day); must(!busy, `${c.name} is on ${busy?.ref} then`, 409); run('UPDATE bookings SET attendant=? WHERE id=?', c.id, x.id); audit(user.name, `${x.ref} to ${c.name}`) })
  const finish = (bid, user) => tx(() => { const x = one(bid); must(x.state === 'booked' && x.date <= today(), 'Not yet', 409); must(paid(x.id) >= x.total, 'The balance is still owed', 409); run("UPDATE bookings SET state='done' WHERE id=?", x.id); audit(user.name, `${x.ref} done`) })
  const cancel = (x, who) => tx(() => { must(['enquiry', 'booked'].includes(x.state), `It is ${x.state}`, 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", x.id); notify(x.email, `${x.ref} cancelled`, paid(x.id) ? 'We will be in touch about money paid.' : 'Nothing was taken.'); audit(who, `${x.ref} cancelled`) })
  const chase = () => { const due = all("SELECT * FROM bookings WHERE state='booked' AND date<=? AND date>=?", addDays(today(), Number(setting('balanceDays'))), today()).filter((x) => paid(x.id) < x.total); for (const x of due) notify(x.email, `${x.ref}: balance before your party`, `${x.total - paid(x.id)} still to pay. /?booking=${x.token}`); return { sent: due.length } }

  const full = (x) => { const { token, extras, ...rest } = x; return { ...rest, extras: JSON.parse(extras), paid: paid(x.id), booth_name: get('SELECT name FROM booths WHERE id=?', x.booth).name } }
  route('GET', '/api/office', 'staff', () => { lapse(); return { today: today(), currency: setting('currency'), booths: all('SELECT * FROM booths ORDER BY price'), extras: all('SELECT * FROM extras ORDER BY name'), crew: all('SELECT * FROM crew ORDER BY name'), bookings: all(`SELECT * FROM bookings WHERE state IN ('enquiry','booked') OR date>=? ORDER BY date`, addDays(today(), -30)).map(full) } })
  route('POST', '/api/bookings/:id/money', 'staff', ({ params, body, user }) => pay(params.id, body, user))
  route('POST', '/api/bookings/:id/attendant', 'staff', ({ params, body, user }) => assign(params.id, body, user))
  route('POST', '/api/bookings/:id/done', 'staff', ({ params, user }) => finish(params.id, user))
  route('POST', '/api/bookings/:id/cancel', 'staff', ({ params, user }) => cancel(one(params.id), user.name))
  route('POST', '/api/chase', 'staff', () => chase())
  route('POST', '/api/booths', 'owner', ({ body }) => { run('INSERT INTO booths(id,name,about,price,off) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, off=excluded.off', id(), str(body.name, 'Booth', 60), str(body.about, 'About', 200), int(body.price, 'Price', 0, 1e8), body.off ? 1 : 0) })
  route('POST', '/api/extras', 'owner', ({ body }) => { run('INSERT INTO extras VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, stock=excluded.stock', id(), str(body.name, 'Extra', 60), int(body.price, 'Price', 0, 1e7), int(body.stock, 'How many', 0, 100)) })
  route('POST', '/api/crew', 'owner', ({ body }) => { run('INSERT OR IGNORE INTO crew VALUES(?,?)', id(), str(body.name, 'Name', 40)) })

  const freeness = (bid) => { let n = 0; for (let i = 1; i <= 60; i++) { const d = addDays(today(), i); if ([5, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay()) && boothFree(bid, d, d)) n++ } return n }
  route('GET', '/api/public/booths', 'anyone', ({ query }) => { lapse(); const date = query.date ? day(query.date) : ''; return { company: setting('company'), currency: setting('currency'), today: today(), date, freeMiles: Number(setting('freeMiles')), perMile: Number(setting('perMile')), booths: all('SELECT * FROM booths WHERE off=0 ORDER BY price').map((b) => { const weekends = freeness(b.id); return { id: b.id, name: b.name, about: b.about, price: b.price, stage: weekends === 0 ? 'booked out' : weekends <= 4 ? 'few' : 'free dates', free: date ? boothFree(b.id, date, date) : null } }), extras: all('SELECT id, name, price FROM extras ORDER BY name') } })
  route('POST', '/api/public/quote', 'anyone', ({ body }) => { lapse(); const q = quote(body); return { total: q.total, deposit: q.deposit, travel: q.travel, free: boothFree(q.booth.id, q.from, q.to) } })
  route('POST', '/api/public/enquire', 'anyone', ({ body, req }) => { limit('booth:' + req.socket.remoteAddress, 8); return enquire(body) })
  const byToken = (t) => { lapse(); const x = get('SELECT * FROM bookings WHERE token=?', t); must(x, 'Booking not found', 404); return x }
  const view = (x) => ({ company: setting('company'), currency: setting('currency'), ref: x.ref, booth: get('SELECT name FROM booths WHERE id=?', x.booth).name, date: x.date, venue: x.venue, state: x.state, total: x.total, deposit: x.deposit, paid: paid(x.id), expires: x.expires, extras: JSON.parse(x.extras).map((e) => e.name), attendant: x.attendant ? get('SELECT name FROM crew WHERE id=?', x.attendant)?.name : null })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params }) => { const x = byToken(params.token); must(x.state === 'enquiry' && !paid(x.id), 'Money has been paid: please ring', 409); cancel(x, 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'booth_availability', description: 'Which booths are free on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => { lapse(); const d = day(a.date); return all('SELECT id, name, price FROM booths WHERE off=0').map((b) => ({ booth: b.name, price: b.price, free: boothFree(b.id, d, d) })) } },
    { name: 'balances_due', description: 'Booked events in the next two weeks with money still owed', inputSchema: object({}), run: () => all("SELECT * FROM bookings WHERE state='booked' AND date>=? AND date<=?", today(), addDays(today(), 14)).map((x) => ({ ref: x.ref, date: x.date, owed: x.total - paid(x.id) })).filter((x) => x.owed > 0) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Snapbooth Hire is running: http://localhost:${await build().listen()}`)
