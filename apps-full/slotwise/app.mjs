// Slotwise: appointment booking for a salon or studio.
// All times are the business's local time: a date plus minutes from midnight.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email, Fail } from '../_kit/server.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const STEP = 15
const LIVE = "('booked','confirmed','arrived','done')"
const NEXT = { booked: ['confirmed', 'arrived', 'cancelled', 'no_show'], confirmed: ['arrived', 'cancelled', 'no_show'], arrived: ['done', 'cancelled'], done: [], cancelled: [], no_show: [] }

const schema = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT NOT NULL, minutes INTEGER NOT NULL, buffer INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS staff(id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, user_id TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS staff_services(staff_id TEXT NOT NULL, service_id TEXT NOT NULL, PRIMARY KEY(staff_id, service_id));
CREATE TABLE IF NOT EXISTS hours(staff_id TEXT NOT NULL, weekday INTEGER NOT NULL, start INTEGER NOT NULL, stop INTEGER NOT NULL, PRIMARY KEY(staff_id, weekday));
CREATE TABLE IF NOT EXISTS time_off(id TEXT PRIMARY KEY, staff_id TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, stop INTEGER NOT NULL, reason TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, client_id TEXT NOT NULL REFERENCES clients(id), staff_id TEXT NOT NULL REFERENCES staff(id), service_id TEXT NOT NULL REFERENCES services(id),
  date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, buffer INTEGER NOT NULL, price INTEGER NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', reminded INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS bookings_day ON bookings(date, staff_id);
CREATE TABLE IF NOT EXISTS outbox(n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL);
`

const pad = (n) => String(n).padStart(2, '0')
export const clock = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const weekday = (date) => new Date(date + 'T12:00:00').getDay()
const addDays = (date, n) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d) }

function seed({ run, now }) {
  const settings = { business: 'Willow & Comb', currency: 'USD', cancel_hours: '12', days_ahead: '60' }
  for (const [k, v] of Object.entries(settings)) run('INSERT OR IGNORE INTO settings VALUES(?,?)', k, v)
  if (process.env.SAMPLE === 'off') return
  const services = [['cut', 'Cut and finish', 45, 10, 4200], ['colour', 'Full colour', 105, 15, 9800], ['blow', 'Blow-dry', 30, 5, 2800], ['treat', 'Repair treatment', 40, 5, 3500]]
  for (const s of services) run('INSERT OR IGNORE INTO services(id,name,minutes,buffer,price) VALUES(?,?,?,?,?)', ...s)
  const team = [['maya', 'Maya Okafor', '#c2416b', [1, 2, 3, 4, 5], 540, 1050], ['diego', 'Diego Ruiz', '#0f7c8c', [2, 3, 4, 5, 6], 600, 1140], ['priya', 'Priya Nair', '#7a5ac8', [1, 3, 4, 5, 6], 540, 1020]]
  for (const [sid, name, color, days, start, stop] of team) {
    run('INSERT OR IGNORE INTO staff(id,name,color) VALUES(?,?,?)', sid, name, color)
    for (const s of services) run('INSERT OR IGNORE INTO staff_services VALUES(?,?)', sid, s[0])
    for (const d of days) run('INSERT OR IGNORE INTO hours VALUES(?,?,?,?)', sid, d, start, stop)
  }
}

export function build(options = {}) {
  const app = createApp({ name: 'slotwise', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, seed, port: options.port ?? Number(process.env.PORT || 3000), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools: tools() })
  const { route, all, get, run, tx, audit, emit, now, limit, addUser } = app

  function tools() {
    const object = (properties, required = []) => ({ type: 'object', properties, required })
    const s = { type: 'string' }
    return [
      { name: 'list_services', description: 'Services with length and price in cents', inputSchema: object({}), run: (_, c) => c.all('SELECT id,name,minutes,price FROM services WHERE active=1') },
      { name: 'day_schedule', description: 'Bookings for one date', inputSchema: object({ date: s }, ['date']), run: (a, c) => bookingsBetween(c, day(a.date), a.date) },
      { name: 'free_slots', description: 'Free start times for a service on a date', inputSchema: object({ serviceId: s, date: s, staffId: s }, ['serviceId', 'date']), run: (a) => slots(a).map((x) => ({ time: clock(x.start), staff: x.staff })) },
      { name: 'book', description: 'Book a client. start is minutes from midnight', inputSchema: object({ serviceId: s, staffId: s, date: s, start: { type: 'integer' }, name: s, email: s }, ['serviceId', 'date', 'start', 'name', 'email']), run: (a) => book(a, 'assistant') },
    ]
  }

  const setting = (key) => get('SELECT value FROM settings WHERE key=?', key)?.value
  const money = (cents) => new Intl.NumberFormat('en-US', { style: 'currency', currency: setting('currency') }).format(cents / 100)
  const minutesNow = () => now().getHours() * 60 + now().getMinutes()
  const isPast = (date, start) => date < isoDay(now()) || (date === isoDay(now()) && start <= minutesNow())

  function bookingsBetween(c, from, to) {
    return c.all(`SELECT b.id, b.date, b.start, b.minutes, b.buffer, b.price, b.status, b.note, b.staff_id staffId, b.service_id serviceId, b.client_id clientId,
      c.name client, c.email, c.phone, s.name service FROM bookings b JOIN clients c ON c.id=b.client_id JOIN services s ON s.id=b.service_id
      WHERE b.date BETWEEN ? AND ? ORDER BY b.date, b.start`, from, to)
  }

  // A person is free when the whole visit, plus tidy-up time, fits inside their
  // hours and overlaps no other live booking or time off.
  function isFree(staffId, date, start, minutes, buffer, ignore = '') {
    const hours = get('SELECT start, stop FROM hours WHERE staff_id=? AND weekday=?', staffId, weekday(date))
    if (!hours || start < hours.start || start + minutes > hours.stop) return false
    const end = start + minutes + buffer
    if (get('SELECT 1 FROM time_off WHERE staff_id=? AND date=? AND start<? AND stop>?', staffId, date, end, start)) return false
    return !get(`SELECT 1 FROM bookings WHERE staff_id=? AND date=? AND id<>? AND status IN ${LIVE} AND start<? AND start+minutes+buffer>?`, staffId, date, ignore, end, start)
  }

  const whoCan = (serviceId, staffId) => all(`SELECT st.id, st.name FROM staff st JOIN staff_services ss ON ss.staff_id=st.id
    WHERE st.active=1 AND ss.service_id=? ${staffId ? 'AND st.id=?' : ''} ORDER BY st.name`, ...(staffId ? [serviceId, staffId] : [serviceId]))

  function slots({ serviceId, date, staffId, ignore }) {
    day(date)
    const service = get('SELECT * FROM services WHERE id=? AND active=1', String(serviceId ?? ''))
    must(service, 'That service is not available', 404)
    if (date > addDays(isoDay(now()), Number(setting('days_ahead')))) return []
    const people = whoCan(service.id, staffId)
    const out = []
    for (let start = 0; start + service.minutes <= 1440; start += STEP) {
      if (isPast(date, start)) continue
      const free = people.find((p) => isFree(p.id, date, start, service.minutes, service.buffer, ignore))
      if (free) out.push({ start, staffId: free.id, staff: free.name })
    }
    return out
  }

  const notify = (recipient, subject, body) => run('INSERT INTO outbox(at, recipient, subject, body) VALUES(?,?,?,?)', now().getTime(), recipient, subject, body)
  const describe = (b) => `${b.service} with ${b.staff} on ${b.date} at ${clock(b.start)} (${money(b.price)})`
  const detail = (where, value) => get(`SELECT b.*, c.name client, c.email, s.name service, st.name staff FROM bookings b
    JOIN clients c ON c.id=b.client_id JOIN services s ON s.id=b.service_id JOIN staff st ON st.id=b.staff_id WHERE b.${where}=?`, value)

  function findClient({ name, email: mail, phone }, trusted) {
    const address = email(mail)
    const old = get('SELECT * FROM clients WHERE email=?', address)
    // A public booking must not rewrite an existing client's details.
    if (old) {
      if (trusted) run('UPDATE clients SET name=?, phone=? WHERE id=?', str(name ?? old.name, 'Name'), text(phone ?? old.phone, 40), old.id)
      return old.id
    }
    const cid = id()
    run('INSERT INTO clients(id,name,email,phone) VALUES(?,?,?,?)', cid, str(name, 'Name'), address, text(phone, 40))
    return cid
  }

  // Checked and written in one transaction, so two people cannot take one slot.
  function book(input, by) {
    const trusted = by !== 'online'
    const date = day(input.date)
    const start = int(input.start, 'Start time', 0, 1439)
    const made = tx(() => {
      const service = get('SELECT * FROM services WHERE id=? AND active=1', String(input.serviceId ?? ''))
      must(service, 'That service is not available', 404)
      if (!trusted) {
        must(!isPast(date, start), 'That time has passed')
        must(start % STEP === 0 && date <= addDays(isoDay(now()), Number(setting('days_ahead'))), 'That time cannot be booked online')
      }
      const staff = whoCan(service.id, input.staffId || null).find((p) => isFree(p.id, date, start, service.minutes, service.buffer))
      must(staff, 'That time has just been taken. Pick another.', 409)
      const bid = id()
      const token = id() + id()
      run('INSERT INTO bookings(id,token,client_id,staff_id,service_id,date,start,minutes,buffer,price,status,note,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        bid, token, findClient(input, trusted), staff.id, service.id, date, start, service.minutes, service.buffer, service.price, 'booked', text(input.note, 500), now().getTime())
      return { id: bid, token }
    })
    const b = detail('id', made.id)
    notify(b.email, `Booked: ${b.date} ${clock(b.start)}`, `${b.client}, you are booked for ${describe(b)}. Change or cancel: /?manage=${made.token}`)
    audit(by, `booked ${b.client}: ${describe(b)}`)
    emit('booking.created', { id: b.id, date: b.date, start: b.start, service: b.service, client: b.client })
    return { id: b.id, token: made.token, date: b.date, start: b.start, staff: b.staff, service: b.service, price: b.price }
  }

  function move(bookingId, { date, start, staffId }, by) {
    tx(() => {
      const b = get('SELECT * FROM bookings WHERE id=?', bookingId)
      must(b, 'Booking not found', 404)
      must(['booked', 'confirmed'].includes(b.status), 'Only upcoming bookings can be moved', 409)
      const to = { date: day(date ?? b.date), start: int(start ?? b.start, 'Start time', 0, 1439), staff: staffId ?? b.staff_id }
      must(whoCan(b.service_id, to.staff).length, 'That person does not do this service', 409)
      must(isFree(to.staff, to.date, to.start, b.minutes, b.buffer, b.id), 'That time is not free', 409)
      run('UPDATE bookings SET date=?, start=?, staff_id=?, reminded=0 WHERE id=?', to.date, to.start, to.staff, b.id)
    })
    const b = detail('id', bookingId)
    notify(b.email, `Moved: ${b.date} ${clock(b.start)}`, `${b.client}, your visit is now ${describe(b)}.`)
    audit(by, `moved ${b.client} to ${b.date} ${clock(b.start)}`)
    emit('booking.moved', { id: b.id, date: b.date, start: b.start })
  }

  function setStatus(bookingId, status, by) {
    const b = detail('id', bookingId)
    must(b, 'Booking not found', 404)
    must(NEXT[b.status].includes(status), `A ${b.status} booking cannot become ${status}`, 409)
    run('UPDATE bookings SET status=? WHERE id=?', status, b.id)
    if (status === 'cancelled') notify(b.email, `Cancelled: ${b.date}`, `${b.client}, your ${describe(b)} is cancelled.`)
    audit(by, `${b.client}: ${b.status} to ${status}`)
    emit('booking.' + status, { id: b.id })
  }

  // ── Public booking page ────────────────────────────────────────────────
  const catalogue = () => ({
    business: setting('business'), currency: setting('currency'), today: isoDay(now()), daysAhead: Number(setting('days_ahead')), cancelHours: Number(setting('cancel_hours')),
    services: all('SELECT id,name,minutes,price FROM services WHERE active=1 ORDER BY price'),
    staff: all('SELECT id,name,color FROM staff WHERE active=1 ORDER BY name').map((s) => ({ ...s, services: all('SELECT service_id FROM staff_services WHERE staff_id=?', s.id).map((r) => r.service_id) })),
  })
  route('GET', '/api/public', 'anyone', catalogue)
  route('GET', '/api/public/slots', 'anyone', ({ query }) => slots({ serviceId: query.service, date: query.date, staffId: query.staff }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 10); return book(body, 'online') })

  // The manage link is the client's key to their own booking and nothing else.
  const byToken = (token) => {
    const b = detail('token', token)
    must(b, 'That link does not match a booking', 404)
    const hoursAway = (new Date(`${b.date}T${clock(b.start)}:00`) - now()) / 36e5
    return { b, changeable: ['booked', 'confirmed'].includes(b.status) && hoursAway >= Number(setting('cancel_hours')) }
  }
  route('GET', '/api/public/manage/:token', 'anyone', ({ params }) => {
    const { b, changeable } = byToken(params.token)
    return { service: b.service, serviceId: b.service_id, staff: b.staff, date: b.date, start: b.start, price: b.price, status: b.status, client: b.client, changeable }
  })
  route('POST', '/api/public/manage/:token', 'anyone', ({ params, body }) => {
    const { b, changeable } = byToken(params.token)
    must(changeable, `Online changes close ${setting('cancel_hours')} hours before the visit. Please call us.`, 409)
    if (body.cancel) return setStatus(b.id, 'cancelled', 'client')
    must(!isPast(day(body.date), int(body.start, 'Start time', 0, 1439)), 'That time has passed')
    const free = slots({ serviceId: b.service_id, date: body.date, ignore: b.id }).find((s) => s.start === Number(body.start))
    must(free, 'That time is not free', 409)
    move(b.id, { date: body.date, start: Number(body.start), staffId: free.staffId }, 'client')
  })

  // ── Staff desk ─────────────────────────────────────────────────────────
  route('GET', '/api/catalogue', 'staff', () => ({ ...catalogue(), services: all('SELECT * FROM services ORDER BY active DESC, name'), hours: all('SELECT staff_id staffId, weekday, start, stop FROM hours'), timeOff: all('SELECT id, staff_id staffId, date, start, stop, reason FROM time_off WHERE date>=? ORDER BY date', isoDay(now())) }))
  route('GET', '/api/bookings', 'staff', ({ query }) => bookingsBetween(app, day(query.from), day(query.to ?? query.from)))
  route('POST', '/api/bookings', 'staff', ({ body, user }) => book(body, user.name))
  route('PATCH', '/api/bookings/:id', 'staff', ({ params, body, user }) => {
    if (body.status) setStatus(params.id, body.status, user.name)
    if (body.date !== undefined || body.start !== undefined || body.staffId !== undefined) move(params.id, body, user.name)
    if (body.note !== undefined) run('UPDATE bookings SET note=? WHERE id=?', text(body.note, 500), params.id)
  })

  route('GET', '/api/clients', 'staff', ({ query }) => {
    const q = `%${String(query.q ?? '').replace(/[%_]/g, '')}%`
    return all(`SELECT c.*, COUNT(CASE WHEN b.status='done' THEN 1 END) visits, COALESCE(SUM(CASE WHEN b.status='done' THEN b.price END),0) spent,
      COUNT(CASE WHEN b.status='no_show' THEN 1 END) missed, MAX(b.date) last FROM clients c LEFT JOIN bookings b ON b.client_id=c.id
      WHERE c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? GROUP BY c.id ORDER BY c.name LIMIT 500`, q, q, q)
  })
  route('GET', '/api/clients/:id', 'staff', ({ params }) => {
    const client = get('SELECT * FROM clients WHERE id=?', params.id)
    must(client, 'Client not found', 404)
    return { ...client, history: all('SELECT b.date, b.start, b.status, b.price, s.name service FROM bookings b JOIN services s ON s.id=b.service_id WHERE b.client_id=? ORDER BY b.date DESC, b.start DESC', params.id) }
  })
  route('PATCH', '/api/clients/:id', 'staff', ({ params, body }) => {
    const c = get('SELECT * FROM clients WHERE id=?', params.id)
    must(c, 'Client not found', 404)
    run('UPDATE clients SET name=?, phone=?, notes=? WHERE id=?', str(body.name ?? c.name, 'Name'), text(body.phone ?? c.phone, 40), text(body.notes ?? c.notes), c.id)
  })

  // ── Owner setup ────────────────────────────────────────────────────────
  const serviceFields = (b) => [str(b.name, 'Name', 80), int(b.minutes, 'Length', 5, 600), int(b.buffer ?? 0, 'Tidy-up time', 0, 120), int(b.price, 'Price', 0, 10_000_000), b.active === false || b.active === 'false' ? 0 : 1]
  route('POST', '/api/services', 'owner', ({ body }) => {
    const sid = id()
    run('INSERT INTO services(id,name,minutes,buffer,price,active) VALUES(?,?,?,?,?,?)', sid, ...serviceFields(body))
    for (const s of all('SELECT id FROM staff WHERE active=1')) run('INSERT INTO staff_services VALUES(?,?)', s.id, sid)
    return { id: sid }
  })
  route('PATCH', '/api/services/:id', 'owner', ({ params, body }) => {
    must(get('SELECT 1 FROM services WHERE id=?', params.id), 'Service not found', 404)
    run('UPDATE services SET name=?, minutes=?, buffer=?, price=?, active=? WHERE id=?', ...serviceFields(body), params.id)
  })

  function saveStaff(sid, body) {
    const color = /^#[0-9a-f]{6}$/i.test(body.color ?? '') ? body.color : '#0f7c8c'
    run('INSERT INTO staff(id,name,color,active) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, color=excluded.color, active=excluded.active',
      sid, str(body.name, 'Name', 80), color, body.active === false ? 0 : 1)
    if (Array.isArray(body.services)) {
      run('DELETE FROM staff_services WHERE staff_id=?', sid)
      for (const s of body.services) if (get('SELECT 1 FROM services WHERE id=?', String(s))) run('INSERT INTO staff_services VALUES(?,?)', sid, String(s))
    }
    if (Array.isArray(body.hours)) {
      run('DELETE FROM hours WHERE staff_id=?', sid)
      for (const x of body.hours) {
        const start = int(x.start, 'Opening time', 0, 1439)
        run('INSERT INTO hours VALUES(?,?,?,?)', sid, int(x.weekday, 'Day', 0, 6), start, int(x.stop, 'Closing time', start + 15, 1440))
      }
    }
    return { id: sid }
  }
  route('POST', '/api/staff', 'owner', ({ body }) => tx(() => saveStaff(id(), body)))
  route('PATCH', '/api/staff/:id', 'owner', ({ params, body }) => tx(() => {
    must(get('SELECT 1 FROM staff WHERE id=?', params.id), 'Person not found', 404)
    saveStaff(params.id, body)
  }))
  // Removing someone also ends their sign-in. Their past visits stay on record.
  route('DELETE', '/api/staff/:id', 'owner', ({ params, user }) => tx(() => {
    const person = get('SELECT * FROM staff WHERE id=? AND active=1', params.id)
    must(person, 'Person not found', 404)
    must(!get("SELECT 1 FROM bookings WHERE staff_id=? AND date>=? AND status IN ('booked','confirmed','arrived')", person.id, isoDay(now())), 'Move or cancel their coming visits first', 409)
    run('UPDATE staff SET active=0 WHERE id=?', person.id)
    if (person.user_id) {
      run('UPDATE users SET active=0 WHERE id=?', person.user_id)
      run('DELETE FROM sessions WHERE user_id=?', person.user_id)
    }
    audit(user.name, `removed ${person.name}`)
  }))
  route('POST', '/api/staff/:id/login', 'owner', ({ params, body, user }) => {
    const person = get('SELECT * FROM staff WHERE id=?', params.id)
    must(person, 'Person not found', 404)
    must(!person.user_id, 'This person already has a sign-in', 409)
    run('UPDATE staff SET user_id=? WHERE id=?', addUser({ ...body, name: person.name, role: 'staff' }), person.id)
    audit(user.name, `gave ${person.name} a sign-in`)
  })
  route('POST', '/api/timeoff', 'staff', ({ body }) => {
    must(get('SELECT 1 FROM staff WHERE id=?', String(body.staffId)), 'Person not found', 404)
    const start = int(body.start, 'From', 0, 1439)
    run('INSERT INTO time_off VALUES(?,?,?,?,?,?)', id(), body.staffId, day(body.date), start, int(body.stop, 'Until', start + 1, 1440), text(body.reason, 120))
  })
  route('DELETE', '/api/timeoff/:id', 'staff', ({ params }) => { run('DELETE FROM time_off WHERE id=?', params.id) })

  route('GET', '/api/settings', 'owner', () => Object.fromEntries(all('SELECT * FROM settings').map((r) => [r.key, r.value])))
  route('PATCH', '/api/settings', 'owner', ({ body }) => {
    const clean = {}
    if (body.business !== undefined) clean.business = str(body.business, 'Business name', 80)
    if (body.currency !== undefined) { must(/^[A-Z]{3}$/.test(body.currency), 'Currency is a three-letter code'); clean.currency = body.currency }
    if (body.cancel_hours !== undefined) clean.cancel_hours = String(int(body.cancel_hours, 'Notice hours', 0, 168))
    if (body.days_ahead !== undefined) clean.days_ahead = String(int(body.days_ahead, 'Days ahead', 1, 365))
    for (const [k, v] of Object.entries(clean)) run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v)
  })

  route('GET', '/api/reports', 'owner', ({ query }) => {
    const from = day(query.from), to = day(query.to)
    must(from <= to && to <= addDays(from, 366), 'Pick a range of up to a year')
    const rows = bookingsBetween(app, from, to)
    const done = rows.filter((r) => r.status === 'done')
    const group = (list, key) => Object.entries(list.reduce((m, r) => { m[r[key]] ??= { count: 0, revenue: 0 }; m[r[key]].count++; m[r[key]].revenue += r.price; return m }, {}))
      .map(([name, v]) => ({ name, ...v })).sort((a, b) => b.revenue - a.revenue)
    const team = all('SELECT id, name FROM staff WHERE active=1').map((s) => {
      let open = 0
      for (let d = from; d <= to; d = addDays(d, 1)) { const x = get('SELECT start, stop FROM hours WHERE staff_id=? AND weekday=?', s.id, weekday(d)); if (x) open += x.stop - x.start }
      const busy = rows.filter((r) => r.staffId === s.id && !['cancelled', 'no_show'].includes(r.status)).reduce((n, r) => n + r.minutes, 0)
      return { name: s.name, booked: open ? Math.round((busy / open) * 1000) / 10 : 0 }
    })
    return {
      bookings: rows.length, completed: done.length, revenue: done.reduce((n, r) => n + r.price, 0),
      upcomingValue: rows.filter((r) => ['booked', 'confirmed', 'arrived'].includes(r.status)).reduce((n, r) => n + r.price, 0),
      cancelled: rows.filter((r) => r.status === 'cancelled').length, noShows: rows.filter((r) => r.status === 'no_show').length,
      byService: group(done, 'service'), team,
    }
  })

  // Messages are written here and not sent until you connect an email provider.
  route('GET', '/api/outbox', 'owner', () => all('SELECT at, recipient, subject, body FROM outbox ORDER BY n DESC LIMIT 200'))

  function remind() {
    const tomorrow = addDays(isoDay(now()), 1)
    const due = all("SELECT id FROM bookings WHERE date=? AND reminded=0 AND status IN ('booked','confirmed')", tomorrow)
    for (const { id: bid } of due) {
      const b = detail('id', bid)
      notify(b.email, `Tomorrow at ${clock(b.start)}`, `${b.client}, a reminder of ${describe(b)}.`)
      run('UPDATE bookings SET reminded=1 WHERE id=?', bid)
    }
    return due.length
  }
  route('POST', '/api/reminders', 'owner', () => ({ written: remind() }))

  return { ...app, remind, book, slots, Fail }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = build()
  const port = await app.listen()
  app.remind()
  setInterval(app.remind, 36e5).unref()
  console.log(`Slotwise is running. Booking page: http://localhost:${port}   Staff: http://localhost:${port}/?desk`)
}
