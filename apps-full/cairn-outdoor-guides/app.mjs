// Cairn Outdoor Guides: the mountain, with someone who knows it. Guided days
// with a leader to client ratio, a kit list to tick, medical details only the
// leader sees, a forecast and a go or turn-back call, and an incident log.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS days_(id TEXT PRIMARY KEY, trip TEXT NOT NULL, date TEXT NOT NULL, leader TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', forecast TEXT NOT NULL DEFAULT '', wind INTEGER, call_ TEXT NOT NULL DEFAULT '', turned TEXT NOT NULL DEFAULT '', UNIQUE(date, leader));
CREATE TABLE IF NOT EXISTS walkers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, day_ TEXT NOT NULL REFERENCES days_(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, age INTEGER NOT NULL, contact TEXT NOT NULL, medical TEXT NOT NULL, kit TEXT NOT NULL DEFAULT '[]', paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'booked');
`
const BASE = ['Walking boots', 'Waterproof jacket', 'Waterproof trousers', 'Warm layer', 'Hat and gloves', 'Food and water', 'Head torch']
export const TRIPS = {
  'Summit walk': { price: 6500, ratio: 8, minAge: 14, kit: BASE },
  'Navigation course': { price: 9500, ratio: 6, minAge: 16, kit: [...BASE, 'Map and compass'] },
  'Grade one scramble': { price: 14000, ratio: 3, minAge: 16, kit: [...BASE, 'Helmet'] },
  'Winter skills': { price: 18000, ratio: 4, minAge: 18, kit: [...BASE, 'Crampons', 'Ice axe', 'Helmet', 'Goggles'] },
  'Family hill day': { price: 5500, ratio: 10, minAge: 7, kit: BASE },
  'Night navigation': { price: 7500, ratio: 6, minAge: 16, kit: [...BASE, 'Spare batteries', 'Map and compass'] },
  'Three peaks training': { price: 8500, ratio: 8, minAge: 16, kit: BASE },
  'Private day': { price: 34000, ratio: 6, minAge: 10, kit: BASE },
}
export const CALLS = ['Going', 'Going, lower route', 'Cancelled for weather']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cairn-outdoor-guides', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3388), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Cairn Outdoor Guides', currency: 'GBP', phone: '01234 000000', meet: 'Valley car park, 9am' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'phone', 'meet'] })
  const today = () => isoDay(now())
  const theDay = (did) => { const d = get('SELECT * FROM days_ WHERE id=?', String(did)); must(d, 'Day not found', 404); return d }
  const booked = (did) => get("SELECT COUNT(*) n FROM walkers WHERE day_=? AND state='booked'", did).n
  const open = () => all("SELECT * FROM days_ WHERE state='open' AND date>? ORDER BY date", today()).map((d) => ({ id: d.id, trip: d.trip, date: d.date, leader: d.leader, price: TRIPS[d.trip].price, minAge: TRIPS[d.trip].minAge, left: TRIPS[d.trip].ratio - booked(d.id) }))
  const book = (b) => tx(() => {
    const d = theDay(b.day); must(d.state === 'open' && d.date > today(), 'That day has closed', 409)
    const trip = TRIPS[d.trip]; must(booked(d.id) < trip.ratio, 'That group is full', 409)
    const age = int(b.age, 'Age', 1, 100); must(age >= trip.minAge, `${d.trip} is for ${trip.minAge} and over`, 409); must(age >= 18 || b.adult, 'Under 18s need a parent or guardian to book and come along')
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO walkers(id,token,day_,name,email,phone,age,contact,medical) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, d.id, str(b.name, 'Name', 80), mail, str(b.phone, 'Phone', 30), age, str(b.contact, 'Emergency contact and number', 160), str(b.medical, 'Medical details, or write none', 500))
    notify(mail, `${d.trip} on ${d.date}`, `Kit list and forecast: /?walk=${token}`); emit('walker.booked', { trip: d.trip, date: d.date }); return { token }
  })
  const own = (token) => { const w = get('SELECT * FROM walkers WHERE token=?', token); must(w, 'Not found', 404); return w }
  const theirs = (w) => { const d = theDay(w.day_); return { company: setting('company'), phone: setting('phone'), currency: setting('currency'), meet: setting('meet'), name: w.name, trip: d.trip, date: d.date, leader: d.leader, price: TRIPS[d.trip].price, paid: !!w.paid, state: w.state, dayState: d.state, forecast: d.forecast, wind: d.wind, call: d.call_, turned: d.turned, kit: TRIPS[d.trip].kit, have: JSON.parse(w.kit), canCancel: w.state === 'booked' && d.state === 'open' && d.date > addDays(today(), 3) } }
  const change = (w, b) => tx(() => { const d = theDay(w.day_); must(w.state === 'booked' && d.state === 'open', 'Closed', 409); if (b.what === 'kit') { run('UPDATE walkers SET kit=? WHERE id=?', JSON.stringify((Array.isArray(b.have) ? b.have : []).filter((k) => TRIPS[d.trip].kit.includes(k))), w.id) } else { must(b.what === 'cancel', 'Unknown action'); must(theirs(w).canCancel, `Within three days, please ring ${setting('phone')}`, 409); run("UPDATE walkers SET state='cancelled' WHERE id=?", w.id) } })
  const party = (d) => all("SELECT id,name,phone,age,contact,medical,kit,paid FROM walkers WHERE day_=? AND state='booked' ORDER BY rowid", d.id).map((w) => ({ ...w, missing: TRIPS[d.trip].kit.filter((k) => !JSON.parse(w.kit).includes(k)) }))

  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), trips: Object.entries(TRIPS).map(([name, t]) => ({ name, price: t.price, ratio: t.ratio, minAge: t.minAge })), days: open() }))
  route('POST', '/api/public/walkers', 'anyone', ({ body, req }) => { limit('w:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/walk/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/walk/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 60); change(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/hut', 'staff', ({ user }) => ({ me: user.name, today: today(), currency: setting('currency'), trips: Object.keys(TRIPS), calls: CALLS, leaders: all('SELECT name FROM users WHERE active=1 ORDER BY name').map((u) => u.name), days: all('SELECT * FROM days_ ORDER BY state<>\'open\', date').map((d) => ({ ...d, ratio: TRIPS[d.trip].ratio, party: d.state === 'open' ? party(d) : [] })) }))
  route('POST', '/api/days', 'staff', ({ body, user }) => tx(() => { must(Object.hasOwn(TRIPS, body.trip), 'Which trip?'); const date = day(body.date); must(date > today(), 'A date ahead'); const leader = get('SELECT name FROM users WHERE name=? AND active=1', String(body.leader)); must(leader, 'Choose a leader'); must(!get("SELECT 1 FROM days_ WHERE date=? AND leader=?", date, leader.name), 'That leader is already out', 409); run('INSERT INTO days_(id,trip,date,leader) VALUES(?,?,?,?)', id(), body.trip, date, leader.name); audit(user.name, `day ${body.trip} ${date}`) }))
  route('POST', '/api/days/:id', 'staff', ({ params, body, user }) => tx(() => {
    const d = theDay(params.id); must(d.state === 'open', 'Closed', 409)
    if (body.what === 'call') { must(CALLS.includes(body.call), 'Going or not?'); must(d.date <= addDays(today(), 2), 'Make the call within two days of the walk', 409); const forecast = str(body.forecast, 'Forecast', 600), wind = int(body.wind, 'Summit wind mph', 0, 150); must(wind <= 45 || body.call !== 'Going', 'Too windy for the summit: go lower or cancel', 409); run('UPDATE days_ SET call_=?, forecast=?, wind=? WHERE id=?', body.call, forecast, wind, d.id); if (body.call === 'Cancelled for weather') run("UPDATE days_ SET state='cancelled' WHERE id=?", d.id); for (const w of all("SELECT email FROM walkers WHERE day_=? AND state='booked'", d.id)) notify(w.email, `${d.trip}: ${body.call}`, forecast) }
    else { must(body.what === 'finish' && d.date <= today(), 'Not yet', 409); must(d.call_, 'Record the forecast call first', 409); run("UPDATE days_ SET state='done', turned=? WHERE id=?", text(body.turned, 500), d.id) }
    audit(user.name, `${body.what} ${d.trip} ${d.date}`)
  }))
  route('POST', '/api/walkers/:id/paid', 'staff', ({ params }) => { must(run("UPDATE walkers SET paid=1 WHERE id=? AND paid=0 AND state='booked'", params.id).changes, 'Nothing to take', 409) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'guided_days', description: 'Open guided days with places left', inputSchema: object({}), run: () => open().map(({ id: _i, ...d }) => d) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cairn Outdoor Guides is running: http://localhost:${await build().listen()}`)
