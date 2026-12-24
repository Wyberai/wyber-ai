// Museum Hours: timed entry and late nights. Visits are booked into hourly
// entry slots; how full the building is comes from people actually through the
// door and out again, concessions and members are priced, and a slot can never
// be oversold.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS hours(weekday INTEGER PRIMARY KEY, opens INTEGER NOT NULL, closes INTEGER NOT NULL, late_from INTEGER);
CREATE TABLE IF NOT EXISTS closures(date TEXT PRIMARY KEY, why TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, late_price INTEGER, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS members(number TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, until TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, date TEXT NOT NULL, hour INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, lines TEXT NOT NULL, people INTEGER NOT NULL, total INTEGER NOT NULL, access TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'booked', arrived INTEGER NOT NULL DEFAULT 0, left_ INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS doors(id TEXT PRIMARY KEY, day TEXT NOT NULL, at TEXT NOT NULL, change INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'museum-hours', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3160), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { museum: 'Museum Hours', currency: 'USD', slotPeople: '40', building: '150' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM tickets').length) {
        for (const [n, p, l, note] of [['Adult', 1400, 1800, ''], ['Concession', 900, 1300, 'Over 65, students, claimants'], ['Child', 0, null, 'Under 16, with an adult'], ['Member', 0, 0, 'Member number needed']]) run('INSERT INTO tickets VALUES(?,?,?,?,?)', id(), n, p, l, note)
        for (let w = 0; w < 7; w++) if (w !== 1) run('INSERT INTO hours VALUES(?,?,?,?)', w, 10, w === 4 ? 21 : 17, w === 4 ? 18 : null)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['museum', 'currency', 'slotPeople', 'building'] })
  const today = () => isoDay(now())
  const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay()
  const openOn = (d) => (get('SELECT 1 FROM closures WHERE date=?', d) ? null : get('SELECT * FROM hours WHERE weekday=?', weekday(d)))
  const booked = (date, hour) => get("SELECT COALESCE(SUM(people),0) n FROM visits WHERE date=? AND hour=? AND state<>'cancelled'", date, hour).n
  const slots = (date) => { const o = openOn(date); if (!o) return []; const cap = Number(setting('slotPeople')); const out = []; for (let h = o.opens; h < o.closes; h++) { if (date === today() && h < now().getHours()) continue; const taken = booked(date, h); out.push({ hour: h, late: o.late_from !== null && h >= o.late_from, left: Math.max(0, cap - taken), stage: taken >= cap ? 'full' : taken >= cap * 0.75 ? 'busy' : 'open' }) } return out }
  const inside = () => Math.max(0, get('SELECT COALESCE(SUM(change),0) n FROM doors WHERE day=?', today()).n)

  const book = (b) => tx(() => { const date = day(b.date); must(date >= today() && date <= addDays(today(), 60), 'Book up to 60 days ahead'); const slot = slots(date).find((s) => s.hour === Number(b.hour)); must(slot, 'We are not open then', 409); const want = Object.entries(b.tickets ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose a ticket'); const lines = []; let people = 0, total = 0; for (const [tid, q] of want) { const t = get('SELECT * FROM tickets WHERE id=?', tid); must(t, 'Ticket not found', 404); const qty = int(q, t.name, 1, 20); const price = slot.late && t.late_price !== null ? t.late_price : t.price; if (t.name === 'Member') { const m = get('SELECT * FROM members WHERE number=?', String(b.member ?? '').trim().toUpperCase()); must(m && m.until >= date, 'That membership number is not current', 409); must(qty <= 2, 'A membership admits two') } lines.push({ name: t.name, qty, price }); people += qty; total += qty * price } must(!lines.some((l) => l.name === 'Child') || lines.some((l) => l.name !== 'Child'), 'Children need an adult with them'); must(people <= slot.left, slot.left ? `Only ${slot.left} places at ${slot.hour}:00` : `${slot.hour}:00 is full`, 409); const token = id() + id(), ref = 'MH' + String(get('SELECT COUNT(*) n FROM visits').n + 1001), to = email(b.email); run('INSERT INTO visits(id,token,ref,date,hour,name,email,lines,people,total,access) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, date, slot.hour, str(b.name, 'Name', 60), to, JSON.stringify(lines), people, total, text(b.access, 200)); notify(to, `${ref}: ${date} at ${slot.hour}:00`, `/?visit=${token}`); emit('visit.booked', { ref, people }); return { token, ref, total } })
  const one = (vid) => { const v = get('SELECT * FROM visits WHERE id=?', String(vid)); must(v, 'Booking not found', 404); return v }
  const count = (change) => run('INSERT INTO doors VALUES(?,?,?,?)', id(), today(), now().toISOString(), change)
  // Coming in can be part of a party; nobody is let in past the building limit.
  const arrive = (vid, b, user) => tx(() => { const v = one(vid); must(v.state !== 'cancelled' && v.date === today(), 'Not for today', 409); const n = int(b.people ?? v.people - v.arrived, 'People', 1, 20); must(v.arrived + n <= v.people, `Only ${v.people - v.arrived} of this booking still to come`, 409); must(inside() + n <= Number(setting('building')), 'The building is full: ask them to wait', 409); run("UPDATE visits SET arrived=arrived+?, state='arrived' WHERE id=?", n, v.id); count(n); audit(user.name, `${v.ref} in ${n}`) })
  const door = (b) => tx(() => { const change = int(b.change, 'Change', -50, 50); must(change !== 0, 'How many?'); must(inside() + change >= 0, 'Nobody left to count out', 409); must(change < 0 || inside() + change <= Number(setting('building')), 'The building is full', 409); count(change) })
  const cancel = (v) => { must(v.state === 'booked' && v.date >= today(), 'It cannot be cancelled now', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id) }

  const live = () => { const n = inside(), cap = Number(setting('building')); return { inside: n, capacity: cap, stage: n >= cap ? 'full' : n >= cap * 0.75 ? 'busy' : 'open' } }
  route('GET', '/api/desk', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), live: live(), slots: slots(date), visits: all("SELECT * FROM visits WHERE date=? AND state<>'cancelled' ORDER BY hour, name", date).map(({ token, lines, ...v }) => ({ ...v, lines: JSON.parse(lines) })), tickets: all('SELECT * FROM tickets ORDER BY price DESC'), hours: all('SELECT * FROM hours ORDER BY weekday'), closures: all('SELECT * FROM closures WHERE date>=? ORDER BY date', today()), members: all('SELECT * FROM members ORDER BY name LIMIT 500'), byHour: all("SELECT hour, SUM(arrived) n FROM visits WHERE date=? GROUP BY hour ORDER BY hour", date) } })
  route('POST', '/api/visits/:id/arrive', 'staff', ({ params, body, user }) => arrive(params.id, body, user))
  route('POST', '/api/door', 'staff', ({ body }) => door(body))
  route('POST', '/api/members', 'staff', ({ body }) => { const mail = email(body.email); const number = get('SELECT number FROM members WHERE email=?', mail)?.number ?? 'M' + id().replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase(); run('INSERT INTO members VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name, until=excluded.until', number, str(body.name, 'Name', 60), mail, day(body.until, 'Valid until')); notify(mail, `Your ${setting('museum')} membership`, `Number ${number}, valid to ${body.until}.`); return { number } })
  route('POST', '/api/closures', 'owner', ({ body }) => tx(() => { const date = day(body.date); must(date >= today(), 'That day has passed'); if (body.open) { run('DELETE FROM closures WHERE date=?', date); return { told: 0 } } const why = str(body.why, 'Why', 200); run('INSERT OR REPLACE INTO closures VALUES(?,?)', date, why); const hit = all("SELECT * FROM visits WHERE date=? AND state='booked'", date); for (const v of hit) { run("UPDATE visits SET state='cancelled' WHERE id=?", v.id); notify(v.email, `We are closed on ${date}`, `${why}. Your booking ${v.ref} is cancelled; please choose another day.`) } return { told: hit.length } }))
  route('POST', '/api/hours', 'owner', ({ body }) => { const w = int(body.weekday, 'Day', 0, 6); if (body.shut) { run('DELETE FROM hours WHERE weekday=?', w); return } const opens = int(body.opens, 'Opens', 0, 23), closes = int(body.closes, 'Closes', 1, 24); must(opens < closes, 'Opens before it closes'); const late = body.late_from === '' || body.late_from === undefined || body.late_from === null ? null : int(body.late_from, 'Late from', opens, closes - 1); run('INSERT INTO hours VALUES(?,?,?,?) ON CONFLICT(weekday) DO UPDATE SET opens=excluded.opens, closes=excluded.closes, late_from=excluded.late_from', w, opens, closes, late) })
  route('POST', '/api/tickets', 'owner', ({ body }) => { run('INSERT INTO tickets VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, late_price=excluded.late_price, note=excluded.note', id(), str(body.name, 'Ticket', 40), int(body.price, 'Price', 0, 1e6), body.late_price === '' || body.late_price === undefined || body.late_price === null ? null : int(body.late_price, 'Late price', 0, 1e6), text(body.note, 120)) })

  route('GET', '/api/public/visit', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : today(); return { museum: setting('museum'), currency: setting('currency'), today: today(), date, live: live().stage, closed: get('SELECT why FROM closures WHERE date=?', date)?.why ?? null, slots: slots(date).map((s) => ({ hour: s.hour, late: s.late, stage: s.stage, left: Math.min(s.left, 10) })), tickets: all('SELECT id, name, price, late_price, note FROM tickets ORDER BY price DESC') } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('museum:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const v = get('SELECT * FROM visits WHERE token=?', t); must(v, 'Booking not found', 404); return v }
  const view = (v) => ({ museum: setting('museum'), currency: setting('currency'), ref: v.ref, date: v.date, hour: v.hour, lines: JSON.parse(v.lines), total: v.total, state: v.state, canCancel: v.state === 'booked' && v.date >= today() })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'how_busy', description: 'People in the building now', inputSchema: object({}), run: () => live() },
    { name: 'slots', description: 'Entry times with places left on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => slots(day(a.date)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Museum Hours is running: http://localhost:${await build().listen()}`)
