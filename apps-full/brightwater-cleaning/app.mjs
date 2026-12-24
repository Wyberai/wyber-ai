// Brightwater Cleaning: the flat you forgot you had. A fixed price from the room
// count, one named cleaner with a day that has room, visits laid out ahead,
// skips with notice, and a checklist the cleaner finishes at the door.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, base INTEGER NOT NULL, per_room INTEGER NOT NULL, per_bath INTEGER NOT NULL, hours REAL NOT NULL, every INTEGER NOT NULL, list TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cleaners(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, days TEXT NOT NULL, hours REAL NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, service TEXT NOT NULL REFERENCES services(id), cleaner TEXT REFERENCES cleaners(id), name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, rooms INTEGER NOT NULL, baths INTEGER NOT NULL, price INTEGER NOT NULL, hours REAL NOT NULL, access TEXT NOT NULL, weekday INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, home TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, date TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'due', done TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0, UNIQUE(home, date));
`
const WEEKLY = 'Kitchen surfaces and sink\nBathroom\nFloors\nDusting\nBins out'
const DEEP = `${WEEKLY}\nInside cupboards\nSkirting and door frames\nLimescale`
const SERVICES = [['Weekly clean', 'Regular', 3000, 900, 700, 2, 7, WEEKLY], ['Fortnightly clean', 'Regular', 3600, 1000, 800, 2.5, 14, WEEKLY], ['Deep clean', 'Deep', 9000, 2500, 2000, 5, 0, DEEP], ['End of tenancy', 'Move out', 14000, 3500, 2500, 7, 0, DEEP], ['After builders', 'Deep', 15000, 4000, 2500, 8, 0, DEEP], ['Oven clean', 'Deep', 5500, 0, 0, 2, 0, 'Oven, trays and door glass'], ['Window round', 'Regular', 1800, 400, 0, 1, 28, 'Outside glass\nFrames and sills'], ['Office evenings', 'Regular', 4500, 800, 900, 2, 7, 'Desks\nKitchen\nToilets\nFloors\nBins']]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'brightwater-cleaning', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3310), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { firm: 'Brightwater Cleaning', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of SERVICES) run('INSERT INTO services VALUES(?,?,?,?,?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const weekday = (d) => new Date(d + 'T12:00:00').getDay()
  const price = (b) => { const s = get('SELECT * FROM services WHERE id=?', String(b.service)); must(s, 'Choose a service', 404); const rooms = int(b.rooms, 'Rooms', 0, 20), baths = int(b.baths, 'Bathrooms', 0, 10); return { s, rooms, baths, price: s.base + s.per_room * rooms + s.per_bath * baths, hours: Math.round((s.hours + rooms * 0.25 + baths * 0.5) * 2) / 2 } }
  // Hours already promised to a cleaner on a weekday.
  const load = (cid, wd, except = '') => get("SELECT COALESCE(SUM(hours),0) n FROM homes WHERE cleaner=? AND weekday=? AND state='on' AND id<>?", cid, wd, except).n
  const home = (hid) => { const x = get('SELECT * FROM homes WHERE id=?', String(hid)); must(x, 'Not found', 404); return x }
  // Keep six weeks of visits laid out for every live home.
  const plan = () => { for (const x of all("SELECT h.*, s.every FROM homes h JOIN services s ON s.id=h.service WHERE h.state='on' AND s.every>0")) { let last = get('SELECT MAX(date) d FROM calls WHERE home=?', x.id).d; while (last && addDays(last, x.every) <= addDays(today(), 42)) { last = addDays(last, x.every); run('INSERT OR IGNORE INTO calls(id,home,date) VALUES(?,?,?)', id(), x.id, last) } } }
  const ask = (b) => tx(() => {
    const q = price(b), wd = int(b.weekday, 'Day', 1, 5), token = id() + id(), mail = email(b.email)
    run('INSERT INTO homes(id,token,service,name,email,address,rooms,baths,price,hours,access,weekday,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, q.s.id, str(b.name, 'Your name', 80), mail, str(b.address, 'Address', 200), q.rooms, q.baths, q.price, q.hours, text(b.access, 300), wd, now().getTime())
    notify(mail, 'Your fixed price', 'We will confirm your cleaner and first date.')
    emit('quote.asked', { service: q.s.name })
    return { token }
  })
  const assign = (hid, b, user) => tx(() => {
    const x = home(hid); must(x.state !== 'ended', 'Ended', 409)
    const c = get('SELECT * FROM cleaners WHERE id=? AND active=1', String(b.cleaner)); must(c, 'Choose a cleaner', 404)
    const start = day(b.start); must(start > today(), 'Start after today')
    const wd = weekday(start)
    must(c.days.split(',').includes(String(wd)), `${c.name} does not work that day`, 409)
    must(load(c.id, wd, x.id) + x.hours <= c.hours, `${c.name} has no room that day`, 409)
    run("UPDATE homes SET cleaner=?, weekday=?, state='on' WHERE id=?", c.id, wd, x.id)
    run("DELETE FROM calls WHERE home=? AND state='due' AND date>?", x.id, today())
    run('INSERT OR IGNORE INTO calls(id,home,date) VALUES(?,?,?)', id(), x.id, start)
    plan()
    notify(x.email, `${c.name} will clean for you`, `First visit ${start}.`)
    audit(user.name, `assigned ${c.name} to ${x.address}`)
  })
  const visit = (cid) => get('SELECT c.*, h.address, h.access, h.price, h.hours, h.token, h.email, s.list, s.name service, k.name cleaner FROM calls c JOIN homes h ON h.id=c.home JOIN services s ON s.id=h.service JOIN cleaners k ON k.id=h.cleaner WHERE c.id=?', String(cid))
  const own = (token) => { const x = get('SELECT h.*, s.name service, k.name cleaner_name FROM homes h JOIN services s ON s.id=h.service LEFT JOIN cleaners k ON k.id=h.cleaner WHERE h.token=?', token); must(x, 'Not found', 404); return x }
  const theirs = (x) => { plan(); return { firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), today: today(), service: x.service, address: x.address, rooms: x.rooms, baths: x.baths, price: x.price, state: x.state, cleaner: x.cleaner_name, visits: all('SELECT id, date, state, done, paid FROM calls WHERE home=? AND date>=? ORDER BY date', x.id, addDays(today(), -60)).map((v) => ({ ...v, done: v.done ? v.done.split('\n') : [], can_skip: v.state === 'due' && v.date > addDays(today(), 2) })) } }

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), currency: setting('currency'), phone: setting('phone'), services: all('SELECT id, name, kind, base, per_room, every, list FROM services ORDER BY rowid') }))
  route('GET', '/api/public/price', 'anyone', ({ query, req }) => { limit('p:' + req.socket.remoteAddress, 200); const q = price(query); return { price: q.price, hours: q.hours } })
  route('POST', '/api/public/homes', 'anyone', ({ body, req }) => { limit('h:' + req.socket.remoteAddress, 8); return ask(body) })
  route('GET', '/api/public/home/:token', 'anyone', ({ params, req }) => { limit('o:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/home/:token', 'anyone', ({ params, body, req }) => { limit('ow:' + req.socket.remoteAddress, 20); const x = own(params.token); const v = get('SELECT * FROM calls WHERE id=? AND home=?', String(body.visit), x.id); must(v && v.state === 'due' && v.date > addDays(today(), 2), 'We need two clear days’ notice', 409); run("UPDATE calls SET state='skipped' WHERE id=?", v.id); emit('visit.skipped', { date: v.date }); return theirs(x) })
  route('GET', '/api/rota', 'staff', () => { plan(); return { today: today(), currency: setting('currency'), cleaners: all('SELECT * FROM cleaners WHERE active=1 ORDER BY name').map((c) => ({ ...c, load: [1, 2, 3, 4, 5].map((wd) => load(c.id, wd)) })), homes: all("SELECT h.id, h.name, h.email, h.address, h.price, h.hours, h.weekday, h.state, h.cleaner, s.name service FROM homes h JOIN services s ON s.id=h.service WHERE h.state<>'ended' ORDER BY h.created"), visits: all("SELECT id FROM calls WHERE (date BETWEEN ? AND ?) AND state<>'skipped' ORDER BY date", today(), addDays(today(), 6)).map((v) => { const { token, email, ...x } = visit(v.id); return { ...x, list: x.list.split('\n'), done: x.done ? x.done.split('\n') : [] } }), unpaid: all("SELECT c.id, c.date, h.address, h.price FROM calls c JOIN homes h ON h.id=c.home WHERE c.state='done' AND c.paid=0 ORDER BY c.date") } })
  route('POST', '/api/cleaners', 'owner', ({ body }) => { const days = (Array.isArray(body.days) ? body.days : String(body.days).split(',')).map(Number).filter((d) => d >= 1 && d <= 5); must(days.length, 'Days as 1 to 5, Monday is 1'); const hours = Number(body.hours); must(hours > 0 && hours <= 10, 'Hours a day'); const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM cleaners WHERE name=?', name), 'Already added', 409); run('INSERT INTO cleaners(id,name,days,hours) VALUES(?,?,?,?)', id(), name, days.join(','), hours) })
  route('POST', '/api/homes/:id/assign', 'owner', ({ params, body, user }) => assign(params.id, body, user))
  route('POST', '/api/homes/:id/end', 'owner', ({ params }) => { const x = home(params.id); run("UPDATE homes SET state='ended' WHERE id=?", x.id); run("DELETE FROM calls WHERE home=? AND state='due'", x.id) })
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => tx(() => { const v = visit(params.id); must(v, 'Not found', 404); if (body.paid) { must(v.state === 'done', 'Not done yet', 409); run('UPDATE calls SET paid=1 WHERE id=?', v.id); return } must(v.state === 'due' && v.date <= today(), 'Not due yet', 409); const list = v.list.split('\n'), done = list.filter((t) => Array.isArray(body.done) && body.done.includes(t)); must(done.length, 'Tick what was done'); run("UPDATE calls SET state='done', done=? WHERE id=?", done.join('\n'), v.id); if (done.length < list.length) notify(v.email, 'Something was missed', list.filter((t) => !done.includes(t)).join(', ')); audit(user.name, `cleaned ${v.address}`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'cleaning_week', description: 'Visits in the next seven days and homes still without a cleaner', inputSchema: object({}), run: () => { plan(); return { visits: all("SELECT c.date, c.state, h.address, k.name cleaner FROM calls c JOIN homes h ON h.id=c.home JOIN cleaners k ON k.id=h.cleaner WHERE c.date BETWEEN ? AND ? ORDER BY c.date", today(), addDays(today(), 6)), waiting: all("SELECT address FROM homes WHERE state='asked'").map((x) => x.address) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Brightwater Cleaning is running: http://localhost:${await build().listen()}`)
