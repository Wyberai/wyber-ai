// Velvet Chair Salon: cuts that still work in three weeks. Appointments that
// include time for the talk first, priced by who does it, no chair double
// booked, a patch test before colour, and aftercare written for each visit.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, colour INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stylists(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, grade TEXT NOT NULL, off INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clients(email TEXT PRIMARY KEY, name TEXT NOT NULL, patch TEXT, formula TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, email TEXT NOT NULL REFERENCES clients(email), service TEXT NOT NULL REFERENCES services(id), stylist TEXT NOT NULL REFERENCES stylists(id), date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', care TEXT NOT NULL DEFAULT '');
`
const SERVICES = [['Cut and finish', 4200, 45, 0], ['Colour', 6800, 105, 1], ['Highlights', 9500, 135, 1], ['Curly cut', 5200, 60, 0], ['Blow dry', 2800, 30, 0], ['Bridal hair', 11000, 90, 0], ['Barber cut', 2400, 30, 0], ['Treatment', 3200, 30, 0]]
export const GRADES = { Senior: 1.25, Stylist: 1, Junior: 0.75 }
const TALK = 10
const OPEN = 540, CLOSE = 1080
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const priceFor = (price, grade) => Math.round(price * GRADES[grade] / 100) * 100
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'velvet-chair-salon', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3342), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { salon: 'Velvet Chair Salon', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of SERVICES) run('INSERT INTO services VALUES(?,?,?,?,?)', id(), ...s) ; if (!get('SELECT 1 FROM stylists LIMIT 1')) for (const s of [['Stylist A', 'Senior', 1], ['Stylist B', 'Stylist', 0], ['Stylist C', 'Junior', 0]]) run('INSERT INTO stylists VALUES(?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['salon', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const service = (sid) => { const s = get('SELECT * FROM services WHERE id=?', String(sid)); must(s, 'Choose a service', 404); return s }
  const stylist = (sid) => { const s = get('SELECT * FROM stylists WHERE id=?', String(sid)); must(s, 'Choose who', 404); return s }
  const slots = (b) => { const s = service(b.service), who = stylist(b.stylist), date = day(b.date); must(date >= today() && date <= addDays(today(), 60), 'Up to 60 days ahead'); if (new Date(date + 'T12:00:00').getDay() === who.off) return []; const need = s.minutes + TALK; const taken = all("SELECT start, minutes FROM bookings WHERE stylist=? AND date=? AND state IN ('booked','done')", who.id, date); const out = []; for (let t = OPEN; t + need <= CLOSE; t += 15) { if (date === today() && t <= now().getHours() * 60 + now().getMinutes()) continue; if (!taken.some((x) => t < x.start + x.minutes && x.start < t + need)) out.push(clock(t)) } return out }
  const book = (b) => tx(() => {
    const s = service(b.service), who = stylist(b.stylist), mail = email(b.email), date = day(b.date)
    must(slots(b).includes(b.time), 'That time has gone', 409)
    const known = get('SELECT * FROM clients WHERE email=?', mail)
    // A colour needs a patch test at least two days before, renewed every six months.
    if (s.colour) must(known?.patch && known.patch <= addDays(date, -2) && known.patch >= addDays(date, -183), 'Colour needs a patch test at least 48 hours before. Ring us to pop in for one.', 409)
    if (!known) run('INSERT INTO clients(email,name) VALUES(?,?)', mail, str(b.name, 'Your name', 80))
    const [hh, mm] = b.time.split(':').map(Number), token = id() + id()
    run('INSERT INTO bookings(id,token,email,service,stylist,date,start,minutes,price) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, mail, s.id, who.id, date, hh * 60 + mm, s.minutes + TALK, priceFor(s.price, who.grade))
    notify(mail, `${s.name} on ${date} at ${b.time}`, `With ${who.name}. The first ${TALK} minutes are for talking.`)
    emit('chair.booked', { date })
    return { token }
  })
  const own = (token) => { const b = get('SELECT * FROM bookings WHERE token=?', token); must(b, 'Not found', 404); return b }
  const theirs = (b) => ({ salon: setting('salon'), phone: setting('phone'), currency: setting('currency'), service: service(b.service).name, stylist: stylist(b.stylist).name, date: b.date, time: clock(b.start), price: b.price, state: b.state, care: b.care })

  route('GET', '/api/public/salon', 'anyone', () => ({ salon: setting('salon'), phone: setting('phone'), currency: setting('currency'), today: today(), services: all('SELECT * FROM services ORDER BY rowid'), stylists: all('SELECT * FROM stylists ORDER BY rowid'), grades: GRADES }))
  route('GET', '/api/public/slots', 'anyone', ({ query, req }) => { limit('s:' + req.socket.remoteAddress, 120); return slots(query) })
  route('POST', '/api/public/bookings', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/booking/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const b = own(params.token); must(body.what === 'cancel' && b.state === 'booked', 'Nothing to cancel', 409); must(b.date > addDays(today(), 0), 'On the day, please ring us', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); return theirs(own(params.token)) })
  const rows = (where, ...args) => all(`SELECT b.id, b.date, b.start, b.minutes, b.price, b.state, b.care, c.name, c.email, c.patch, c.formula, s.name service, s.colour, w.name stylist FROM bookings b JOIN clients c ON c.email=b.email JOIN services s ON s.id=b.service JOIN stylists w ON w.id=b.stylist WHERE ${where} ORDER BY b.date, b.start`, ...args).map((r) => ({ ...r, time: clock(r.start) }))
  route('GET', '/api/book', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { date, today: today(), currency: setting('currency'), bookings: rows("b.date=? AND b.state<>'cancelled'", date), clients: all('SELECT * FROM clients ORDER BY name'), takings: get("SELECT COALESCE(SUM(price),0) n FROM bookings WHERE date=? AND state='done'", date).n } })
  route('POST', '/api/bookings/:id', 'staff', ({ params, body, user }) => tx(() => { const b = get('SELECT * FROM bookings WHERE id=?', params.id); must(b && b.state === 'booked', 'Not an open booking', 409); if (body.what === 'done') { must(b.date <= today(), 'Not yet', 409); run("UPDATE bookings SET state='done', care=? WHERE id=?", str(body.care, 'Aftercare', 800), b.id); if (body.formula) run('UPDATE clients SET formula=? WHERE email=?', str(body.formula, 'Formula', 300), b.email); notify(b.email, 'Your aftercare', body.care) } else if (body.what === 'noshow') { must(b.date <= today(), 'Not yet', 409); run("UPDATE bookings SET state='noshow' WHERE id=?", b.id) } else { must(body.what === 'cancel', 'Unknown action'); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); notify(b.email, 'Your appointment is cancelled', `Please ring ${setting('phone')}.`) } audit(user.name, `${body.what} booking`) }))
  route('POST', '/api/patch', 'staff', ({ body, user }) => { const mail = email(body.email); run('INSERT INTO clients(email,name,patch) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET patch=excluded.patch', mail, str(body.name, 'Name', 80), today()); audit(user.name, 'patch test recorded') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_times', description: 'Free appointment times for a service, stylist and date', inputSchema: object({ service: { type: 'string', description: 'Service name' }, date: { type: 'string' } }, ['service', 'date']), run: (a) => { const s = get('SELECT id FROM services WHERE name=?', String(a.service)); must(s, 'Unknown service', 404); return all('SELECT * FROM stylists ORDER BY rowid').map((w) => ({ stylist: w.name, grade: w.grade, times: slots({ service: s.id, stylist: w.id, date: a.date }) })) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Velvet Chair Salon is running: http://localhost:${await build().listen()}`)
