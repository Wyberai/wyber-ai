// Coachline: coach charters. Priced quotes, customer acceptance, deposit, a
// vehicle big enough and free, drivers within their daily hours, day sheets.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS vehicles(id TEXT PRIMARY KEY, reg TEXT UNIQUE NOT NULL, seats INTEGER NOT NULL, rate INTEGER NOT NULL, hour INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drivers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS charters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, email TEXT NOT NULL, origin TEXT NOT NULL, destination TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, finish INTEGER NOT NULL, passengers INTEGER NOT NULL, km INTEGER NOT NULL, notes TEXT NOT NULL, vehicle TEXT NOT NULL REFERENCES vehicles(id), driver TEXT, price INTEGER NOT NULL, deposit INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'quoted', valid TEXT NOT NULL);
`
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const minutes = (s) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s)), 'Times look like 08:30'); const [h, m] = s.split(':').map(Number); return h * 60 + m }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'coachline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3085), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Kestrel Coaches', currency: 'USD', perKm: '180', deposit: '25', maxHours: '12' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'perKm', 'deposit', 'maxHours'] })
  const today = () => isoDay(now())

  const vehicle = (v) => { const x = get('SELECT * FROM vehicles WHERE id=?', String(v)); must(x, 'Choose a vehicle'); return x }
  const charter = (c) => { const x = get('SELECT * FROM charters WHERE id=?', String(c)); must(x, 'Charter not found', 404); return x }
  // A quote holds nothing; only accepted work blocks a coach or driver.
  const clash = (col, val, c) => get(`SELECT customer FROM charters WHERE ${col}=? AND date=? AND id<>? AND stage IN ('deposit','crewed','completed') AND start < ?+30 AND finish+30 > ?`, val, c.date, c.id, c.finish, c.start)
  const price = (v, start, finish, km) => v.rate + Math.ceil((finish - start) / 60) * v.hour + km * Number(setting('perKm'))
  const shape = (c) => ({ ...c, vehicleReg: vehicle(c.vehicle).reg, driverName: c.driver ? get('SELECT name FROM drivers WHERE id=?', c.driver)?.name : null, balance: c.price - c.paid, expired: c.stage === 'quoted' && c.valid < today() })
  const charters = () => all("SELECT * FROM charters WHERE date>=? OR (stage<>'completed' AND stage<>'quoted') ORDER BY date, start", addDays(today(), -30)).map(shape)

  const quote = (b) => tx(() => {
    const date = day(b.date), start = minutes(b.start), finish = minutes(b.finish), v = vehicle(b.vehicle)
    must(date >= today(), 'That date has passed'); must(finish > start, 'Return must be after departure')
    const pax = int(b.passengers, 'Passengers', 1, 500); must(pax <= v.seats, `${v.reg} seats ${v.seats}`)
    const km = int(b.km, 'Distance in km', 1, 5000)
    const total = b.price != null && b.price !== '' ? int(b.price, 'Price', 0, 1e10) : price(v, start, finish, km)
    const cid = id(), token = id() + id()
    run('INSERT INTO charters(id,token,customer,email,origin,destination,date,start,finish,passengers,km,notes,vehicle,price,deposit,valid) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', cid, token, str(b.customer, 'Customer', 120), email(b.email), str(b.origin, 'From', 200), str(b.destination, 'To', 200), date, start, finish, pax, km, text(b.notes, 500), v.id, total, Math.round(total * Number(setting('deposit')) / 100), addDays(today(), 14))
    notify(b.email, `Your quote from ${setting('company')}`, `/?quote=${token}`)
    return { id: cid, price: total }
  })
  const pay = (cid, amount, user) => tx(() => {
    const c = charter(cid); must(c.stage !== 'quoted', 'The customer has not accepted', 409)
    const n = int(amount, 'Amount', 1, 1e10); must(n <= c.price - c.paid, 'That is more than is owed')
    run('UPDATE charters SET paid=paid+? WHERE id=?', n, c.id)
    if (c.stage === 'accepted' && c.paid + n >= c.deposit) { must(!clash('vehicle', c.vehicle, c), 'The coach has since been booked: move this charter first', 409); run("UPDATE charters SET stage='deposit' WHERE id=?", c.id) }
    audit(user.name, `recorded payment for ${c.customer}`)
  })
  const move = (cid, vid) => tx(() => { const c = charter(cid), v = vehicle(vid); must(c.stage !== 'completed', 'Already run', 409); must(c.passengers <= v.seats, `${v.reg} seats ${v.seats}`); must(!clash('vehicle', v.id, c), `${v.reg} is out then`, 409); run('UPDATE charters SET vehicle=? WHERE id=?', v.id, c.id) })
  const crew = (cid, did) => tx(() => {
    const c = charter(cid); must(['deposit', 'crewed'].includes(c.stage), 'Take the deposit first', 409)
    const d = get('SELECT * FROM drivers WHERE id=?', String(did)); must(d, 'Choose a driver')
    must(!clash('driver', d.id, c), `${d.name} is already out then`, 409)
    const other = get("SELECT COALESCE(SUM(finish-start),0) n FROM charters WHERE driver=? AND date=? AND id<>?", d.id, c.date, c.id).n
    must(other + c.finish - c.start <= Number(setting('maxHours')) * 60, `${d.name} would be over ${setting('maxHours')} hours that day`, 409)
    run("UPDATE charters SET driver=?, stage='crewed' WHERE id=?", d.id, c.id)
  })
  const complete = (cid) => { const c = charter(cid); must(c.stage === 'crewed', 'It needs a driver first', 409); must(c.date <= today(), 'It has not run yet', 409); run("UPDATE charters SET stage='completed' WHERE id=?", c.id); emit('charter.completed', { customer: c.customer }) }
  const cancel = (cid, user) => { const c = charter(cid); must(c.stage !== 'completed', 'Already run', 409); run('DELETE FROM charters WHERE id=?', c.id); audit(user.name, `cancelled ${c.customer} on ${c.date} (paid ${c.paid})`); emit('charter.cancelled', { customer: c.customer, date: c.date, paid: c.paid }) }

  route('GET', '/api/diary', 'staff', () => ({ today: today(), currency: setting('currency'), charters: charters(), vehicles: all('SELECT * FROM vehicles ORDER BY seats DESC'), drivers: all('SELECT * FROM drivers ORDER BY name') }))
  route('POST', '/api/vehicles', 'owner', ({ body }) => { const reg = str(body.reg, 'Registration', 20).toUpperCase(); must(!get('SELECT 1 FROM vehicles WHERE reg=?', reg), 'Already added', 409); run('INSERT INTO vehicles VALUES(?,?,?,?,?)', id(), reg, int(body.seats, 'Seats', 4, 100), int(body.rate, 'Day rate', 0, 1e9), int(body.hour, 'Hourly rate', 0, 1e9)) })
  route('POST', '/api/drivers', 'owner', ({ body }) => { const name = str(body.name, 'Name', 80); must(!get('SELECT 1 FROM drivers WHERE name=?', name), 'Already added', 409); run('INSERT INTO drivers VALUES(?,?,?)', id(), id() + id(), name) })
  route('POST', '/api/charters', 'staff', ({ body }) => quote(body))
  route('POST', '/api/charters/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/charters/:id/vehicle', 'staff', ({ params, body }) => move(params.id, body.vehicle))
  route('POST', '/api/charters/:id/driver', 'staff', ({ params, body }) => crew(params.id, body.driver))
  route('POST', '/api/charters/:id/complete', 'staff', ({ params }) => complete(params.id))
  route('POST', '/api/charters/:id/cancel', 'owner', ({ params, user }) => cancel(params.id, user))

  const byToken = (t) => { const c = get('SELECT * FROM charters WHERE token=?', t); must(c, 'That quote is no longer available', 404); return c }
  const view = (c) => { const s = shape(c); return { company: setting('company'), currency: setting('currency'), customer: c.customer, origin: c.origin, destination: c.destination, date: c.date, start: clock(c.start), finish: clock(c.finish), passengers: c.passengers, seats: vehicle(c.vehicle).seats, price: c.price, deposit: c.deposit, paid: c.paid, balance: s.balance, stage: c.stage, valid: c.valid, expired: s.expired } }
  route('GET', '/api/public/quote/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/quote/:token', 'anyone', ({ params, req }) => { limit('quote:' + req.socket.remoteAddress, 10); return tx(() => { const c = byToken(params.token); must(c.stage === 'quoted', 'Already accepted', 409); must(c.valid >= today(), 'This quote has expired: ask for a new one', 409); must(!clash('vehicle', c.vehicle, c), 'That coach has just been booked: we will be in touch', 409); run("UPDATE charters SET stage='accepted' WHERE id=?", c.id); emit('quote.accepted', { customer: c.customer, date: c.date }); return view(charter(c.id)) }) })
  route('GET', '/api/public/driver/:token', 'anyone', ({ params }) => { const d = get('SELECT * FROM drivers WHERE token=?', params.token); must(d, 'That link does not work', 404); return { name: d.name, jobs: all('SELECT c.date, c.start, c.finish, c.origin, c.destination, c.passengers, c.notes, c.customer, v.reg FROM charters c JOIN vehicles v ON v.id=c.vehicle WHERE driver=? AND date>=? ORDER BY date, start', d.id, today()).map((j) => ({ ...j, start: clock(j.start), finish: clock(j.finish) })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'diary', description: 'Charters with date, stage, coach, driver and balance (cents)', inputSchema: object({}), run: () => charters().map((c) => ({ date: c.date, customer: c.customer, to: c.destination, stage: c.stage, coach: c.vehicleReg, driver: c.driverName, balance: c.balance })) },
    { name: 'needs_a_driver', description: 'Deposit taken but no driver yet', inputSchema: object({}), run: () => charters().filter((c) => c.stage === 'deposit').map((c) => ({ date: c.date, customer: c.customer, start: clock(c.start) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Coachline is running: http://localhost:${await build().listen()}`)
