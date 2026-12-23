// Bikeyard: tuned second-hand bikes. A frame number is checked against the
// stolen list before a bike is bought in, it moves through a stand checklist,
// test rides are booked, and each sale carries a free first service.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS bikes(id TEXT PRIMARY KEY, frame TEXT UNIQUE NOT NULL, make TEXT NOT NULL, kind TEXT NOT NULL, size TEXT NOT NULL, colour TEXT NOT NULL, fits TEXT NOT NULL, seller TEXT NOT NULL, seller_id TEXT NOT NULL, cost INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'on stand', done TEXT NOT NULL DEFAULT '', in_date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stolen(frame TEXT PRIMARY KEY, note TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rides(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, bike TEXT NOT NULL, date TEXT NOT NULL, hour INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, bike TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, price INTEGER NOT NULL, at TEXT NOT NULL, service_by TEXT NOT NULL, serviced TEXT);
`
export const STAND = ['Brakes', 'Gears', 'Wheels true', 'Tyres', 'Bearings', 'Test ridden']
const norm = (f) => String(f ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'bikeyard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3144), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Bikeyard', currency: 'USD', serviceDays: '90', hours: '10, 11, 12, 14, 15, 16' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'serviceDays', 'hours'] })
  const today = () => isoDay(now())
  const hours = () => setting('hours').split(',').map(Number).filter((n) => n >= 0 && n < 24)

  const bike = (b) => { const x = get('SELECT * FROM bikes WHERE id=?', String(b)); must(x, 'Bike not found', 404); return x }
  const stage = (b) => (b.state === 'on stand' ? 'on stand' : b.state)
  const bikes = () => all("SELECT * FROM bikes ORDER BY state='sold', price").map((b) => ({ ...b, stage: stage(b), done: b.done ? b.done.split('|') : [] }))

  const buyIn = (b, user) => { const frame = norm(b.frame); must(frame.length >= 4, 'Frame number, at least four characters'); const hit = get('SELECT * FROM stolen WHERE frame=?', frame); if (hit) { audit(user.name, `stolen list hit ${frame}`); emit('stolen.hit', { frame }); must(false, `This frame is on the stolen list: ${hit.note}. Do not buy it.`, 409) } must(!get('SELECT 1 FROM bikes WHERE frame=?', frame), 'That frame is already recorded', 409); run('INSERT INTO bikes(id,frame,make,kind,size,colour,fits,seller,seller_id,cost,price,in_date) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), frame, str(b.make, 'Make and model', 60), str(b.kind, 'Type', 30), str(b.size, 'Frame size', 10), str(b.colour, 'Colour', 30), str(b.fits, 'Fits riders', 30), str(b.seller, 'Seller name', 60), str(b.seller_id, 'ID you saw', 60), int(b.cost, 'Paid', 0, 1e7), int(b.price, 'Price', 1, 1e7), today()) }
  const tick = (bid, b) => tx(() => { const x = bike(bid); must(x.state === 'on stand', 'Not on the stand', 409); const done = [...new Set((Array.isArray(b.done) ? b.done : []).filter((d) => STAND.includes(d)))]; run('UPDATE bikes SET done=?, state=? WHERE id=?', done.join('|'), done.length === STAND.length ? 'ready' : 'on stand', x.id) })
  const ride = (b) => tx(() => { const x = bike(b.bike); must(x.state === 'ready', 'That bike is not available', 409); const date = String(b.date), hour = Number(b.hour); must(/^\d{4}-\d\d-\d\d$/.test(date) && date >= today() && date <= addDays(today(), 14), 'Ride within two weeks'); must(hours().includes(hour) && (date > today() || hour > now().getHours()), 'That time has gone', 409); must(!get("SELECT 1 FROM rides WHERE bike=? AND date=? AND hour=? AND state='booked'", x.id, date, hour), 'Someone is riding it then', 409); const to = email(b.email); must(!get("SELECT 1 FROM rides WHERE email=? AND state='booked' AND date>=?", to, today()), 'One test ride booked at a time', 409); const token = id() + id(); run('INSERT INTO rides(id,token,bike,date,hour,name,email) VALUES(?,?,?,?,?,?,?)', id(), token, x.id, date, hour, str(b.name, 'Name', 60), to); notify(to, `Test ride: ${x.make}, ${date} ${hour}:00`, `Bring photo ID. /?mine=${token}`); emit('ride.booked', {}); return { token } })
  const sell = (bid, b, user) => tx(() => { const x = bike(bid); must(x.state === 'ready', 'Finish the stand checks first', 409); must(!get('SELECT 1 FROM stolen WHERE frame=?', x.frame), 'This frame is now on the stolen list', 409); const token = id() + id(), to = email(b.email), by = addDays(today(), Number(setting('serviceDays'))); run('INSERT INTO sales(id,token,bike,name,email,price,at,service_by) VALUES(?,?,?,?,?,?,?,?)', id(), token, x.id, str(b.name, 'Name', 60), to, x.price, today(), by); run("UPDATE bikes SET state='sold' WHERE id=?", x.id); run("UPDATE rides SET state='off' WHERE bike=? AND state='booked' AND date>=?", x.id, today()); notify(to, `Your ${x.make}: receipt and free service`, `Frame ${x.frame}. Free service until ${by}. /?mine=${token}`); audit(user.name, `sold ${x.frame}`) })

  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), stand: STAND, bikes: bikes(), rides: all("SELECT r.id, r.date, r.hour, r.name, r.email, r.state, b.make, b.frame FROM rides r JOIN bikes b ON b.id=r.bike WHERE r.date>=? AND r.state='booked' ORDER BY r.date, r.hour", today()), sales: all('SELECT s.id, s.name, s.email, s.price, s.at, s.service_by, s.serviced, b.make, b.frame, b.cost FROM sales s JOIN bikes b ON b.id=s.bike ORDER BY s.at DESC LIMIT 40'), stolen: all('SELECT * FROM stolen ORDER BY at DESC') }))
  route('POST', '/api/bikes', 'staff', ({ body, user }) => buyIn(body, user))
  route('POST', '/api/bikes/:id/stand', 'staff', ({ params, body }) => tick(params.id, body))
  route('POST', '/api/bikes/:id/sell', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/stolen', 'staff', ({ body, user }) => tx(() => { const frame = norm(body.frame); must(frame.length >= 4, 'Frame number'); run('INSERT INTO stolen VALUES(?,?,?) ON CONFLICT(frame) DO UPDATE SET note=excluded.note', frame, str(body.note, 'Where this came from', 200), today()); const have = get('SELECT * FROM bikes WHERE frame=?', frame); if (have && have.state !== 'sold') run("UPDATE bikes SET state='held for police' WHERE id=?", have.id); audit(user.name, `listed stolen ${frame}`); return { inStock: !!have && have.state !== 'sold', sold: have?.state === 'sold' } }))
  route('POST', '/api/sales/:id/serviced', 'staff', ({ params, user }) => { const r = run('UPDATE sales SET serviced=? WHERE id=? AND serviced IS NULL', today(), params.id); must(r.changes, 'Already done', 409); audit(user.name, 'free service done') })

  const publicBikes = () => bikes().filter((b) => ['on stand', 'ready', 'sold'].includes(b.state)).map(({ id: bid, make, kind, size, colour, fits, price, stage: s, done }) => ({ id: bid, make, kind, size, colour, fits, price, stage: s, checks: done.length }))
  route('GET', '/api/public/bikes', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), today: today(), hours: hours(), checks: STAND.length, bikes: publicBikes() }))
  route('POST', '/api/public/ride', 'anyone', ({ body, req }) => { limit('ride:' + req.socket.remoteAddress, 8); return ride(body) })
  const mine = (t) => { const r = get('SELECT r.*, b.make, b.colour FROM rides r JOIN bikes b ON b.id=r.bike WHERE r.token=?', t); if (r) return { kind: 'ride', shop: setting('shop'), make: r.make, colour: r.colour, date: r.date, hour: r.hour, state: r.state }; const s = get('SELECT s.*, b.make, b.colour, b.frame, b.done FROM sales s JOIN bikes b ON b.id=s.bike WHERE s.token=?', t); must(s, 'That link does not work', 404); return { kind: 'sale', shop: setting('shop'), currency: setting('currency'), make: s.make, colour: s.colour, frame: s.frame, checks: s.done.split('|'), price: s.price, at: s.at, service_by: s.service_by, serviced: s.serviced } }
  route('GET', '/api/public/mine/:token', 'anyone', ({ params }) => mine(params.token))
  route('POST', '/api/public/mine/:token/cancel', 'anyone', ({ params }) => { const r = run("UPDATE rides SET state='cancelled' WHERE token=? AND state='booked'", params.token); must(r.changes, 'Nothing to cancel', 409); return mine(params.token) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'bikes_for_sale', description: 'Bikes ready to ride, sizes and prices', inputSchema: object({}), run: () => publicBikes().filter((b) => b.stage === 'ready').map(({ id: _, ...b }) => b) },
    { name: 'workshop', description: 'Bikes on the stand and free services still owed', inputSchema: object({}), run: () => ({ on_stand: bikes().filter((b) => b.state === 'on stand').map((b) => ({ frame: b.frame, make: b.make, left: STAND.filter((s) => !b.done.includes(s)) })), services_owed: all('SELECT b.make, s.service_by FROM sales s JOIN bikes b ON b.id=s.bike WHERE s.serviced IS NULL') }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Bikeyard is running: http://localhost:${await build().listen()}`)
