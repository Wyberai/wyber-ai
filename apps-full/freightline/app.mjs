// Freightline: a haulage desk. Loads tendered and booked at a buy and sell rate,
// carriers with insurance in date, driver updates by link, proof of delivery
// before invoicing, and margin by lane.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS carriers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, email TEXT NOT NULL, insured TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS loads(id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, track TEXT UNIQUE NOT NULL, drive TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, origin TEXT NOT NULL, destination TEXT NOT NULL, pickup TEXT NOT NULL, delivery TEXT NOT NULL, goods TEXT NOT NULL, weight INTEGER NOT NULL, sell INTEGER NOT NULL, buy INTEGER, carrier TEXT, stage TEXT NOT NULL DEFAULT 'tendered', pod_name TEXT, pod_at INTEGER, pod_note TEXT NOT NULL DEFAULT '', invoiced TEXT);
CREATE TABLE IF NOT EXISTS events(load_id TEXT NOT NULL, at INTEGER NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'freightline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3098), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Longhaul Logistics', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const load = (l) => { const x = get('SELECT * FROM loads WHERE id=?', String(l)); must(x, 'Load not found', 404); return x }
  const event = (l, what, who) => run('INSERT INTO events VALUES(?,?,?,?)', l.id, now().getTime(), what, who)
  const shape = (l) => ({ ...l, carrierName: l.carrier ? get('SELECT name FROM carriers WHERE id=?', l.carrier)?.name : null, margin: l.buy == null ? null : l.sell - l.buy, late: l.stage !== 'delivered' && l.delivery < today() })
  const loads = () => all("SELECT * FROM loads WHERE stage<>'delivered' OR invoiced IS NULL OR delivery>=? ORDER BY pickup, ref", addDays(today(), -30)).map(shape)

  const tender = (b) => tx(() => { const pickup = day(b.pickup), delivery = day(b.delivery); must(delivery >= pickup, 'Delivery is before pickup'); const ref = 'L' + String(get('SELECT COUNT(*) n FROM loads').n + 5001); const lid = id(); run('INSERT INTO loads(id,ref,track,drive,customer,origin,destination,pickup,delivery,goods,weight,sell) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', lid, ref, id() + id(), id() + id(), str(b.customer, 'Customer', 120), str(b.origin, 'From', 120), str(b.destination, 'To', 120), pickup, delivery, str(b.goods, 'Goods', 200), int(b.weight, 'Weight in kg', 1, 60000), int(b.sell, 'Price to customer', 1, 1e10)); return { id: lid, ref } })
  // A carrier must be insured through the delivery date.
  const book = (lid, b, user) => tx(() => { const l = load(lid); must(l.stage === 'tendered', 'Already booked', 409); const c = get('SELECT * FROM carriers WHERE id=?', String(b.carrier)); must(c, 'Choose a carrier'); must(c.insured >= l.delivery, `${c.name}'s insurance ends ${c.insured}`, 409); const buy = int(b.buy, 'Carrier rate', 1, 1e10); run("UPDATE loads SET carrier=?, buy=?, stage='booked' WHERE id=?", c.id, buy, l.id); event(l, `booked with ${c.name}`, user.name); notify(c.email, `Booking ${l.ref}: ${l.origin} to ${l.destination}`, `Collect ${l.pickup}. Driver page: /?drive=${l.drive}`); audit(user.name, `booked ${l.ref}`) })
  const unbook = (lid, reason, user) => tx(() => { const l = load(lid); must(l.stage === 'booked', 'Only before it is moving', 409); run("UPDATE loads SET carrier=NULL, buy=NULL, stage='tendered', drive=? WHERE id=?", id() + id(), l.id); event(l, `carrier removed: ${str(reason, 'Reason', 200)}`, user.name) })
  const progress = (l, b, who) => tx(() => {
    if (b.action === 'collected') { must(l.stage === 'booked', 'Not ready to collect', 409); run("UPDATE loads SET stage='in transit' WHERE id=?", l.id); event(l, 'collected', who) }
    else if (b.action === 'update') { must(l.stage === 'in transit', 'Not on the road', 409); event(l, str(b.what, 'Update', 200), who); emit('load.update', { ref: l.ref, what: b.what }) }
    else { must(b.action === 'delivered', 'Unknown action'); must(l.stage === 'in transit', 'Not on the road', 409); const name = str(b.name, 'Who signed for it', 80); run("UPDATE loads SET stage='delivered', pod_name=?, pod_at=?, pod_note=? WHERE id=?", name, now().getTime(), text(b.note, 300), l.id); event(l, `delivered, signed by ${name}`, who); emit('load.delivered', { ref: l.ref, signed: name }) }
  })
  const invoice = (lid, user) => { const l = load(lid); must(l.stage === 'delivered', 'No proof of delivery yet', 409); must(!l.invoiced, 'Already invoiced', 409); run('UPDATE loads SET invoiced=? WHERE id=?', today(), l.id); audit(user.name, `marked ${l.ref} invoiced`) }
  const lanes = () => all("SELECT origin || ' → ' || destination lane, COUNT(*) loads, SUM(sell) sell, SUM(buy) buy, SUM(sell-buy) margin FROM loads WHERE buy IS NOT NULL AND pickup>=? GROUP BY lane ORDER BY margin DESC", addDays(today(), -90))

  route('GET', '/api/board', 'staff', () => ({ today: today(), currency: setting('currency'), loads: loads(), carriers: all('SELECT * FROM carriers ORDER BY name') }))
  route('GET', '/api/loads/:id', 'staff', ({ params }) => ({ ...shape(load(params.id)), events: all('SELECT at, what, who FROM events WHERE load_id=? ORDER BY rowid DESC', params.id) }))
  route('GET', '/api/lanes', 'owner', () => lanes())
  route('POST', '/api/carriers', 'staff', ({ body }) => { const name = str(body.name, 'Carrier', 120); run('INSERT INTO carriers VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET email=excluded.email, insured=excluded.insured', id(), name, email(body.email), day(body.insured)) })
  route('POST', '/api/loads', 'staff', ({ body }) => tender(body))
  route('POST', '/api/loads/:id/book', 'staff', ({ params, body, user }) => book(params.id, body, user))
  route('POST', '/api/loads/:id/unbook', 'staff', ({ params, body, user }) => unbook(params.id, body.reason, user))
  route('POST', '/api/loads/:id/progress', 'staff', ({ params, body, user }) => progress(load(params.id), body, user.name))
  route('POST', '/api/loads/:id/invoiced', 'owner', ({ params, user }) => invoice(params.id, user))

  // The driver sees the job but no money; the customer sees progress but no carrier or rate.
  const byDrive = (t) => { const l = get('SELECT * FROM loads WHERE drive=?', t); must(l && l.carrier, 'That link does not work', 404); return l }
  const driverView = (l) => ({ ref: l.ref, origin: l.origin, destination: l.destination, pickup: l.pickup, delivery: l.delivery, goods: l.goods, weight: l.weight, stage: l.stage })
  route('GET', '/api/public/drive/:token', 'anyone', ({ params }) => driverView(byDrive(params.token)))
  route('POST', '/api/public/drive/:token', 'anyone', ({ params, body, req }) => { limit('drive:' + req.socket.remoteAddress, 40); progress(byDrive(params.token), body, 'driver'); return driverView(byDrive(params.token)) })
  route('GET', '/api/public/track/:token', 'anyone', ({ params }) => { const l = get('SELECT * FROM loads WHERE track=?', params.token); must(l, 'That link does not work', 404); return { company: setting('company'), ref: l.ref, origin: l.origin, destination: l.destination, delivery: l.delivery, stage: l.stage, signed: l.pod_name, events: all("SELECT at, what FROM events WHERE load_id=? AND what NOT LIKE 'booked with%' AND what NOT LIKE 'carrier removed%' ORDER BY rowid DESC", l.id) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'loads', description: 'Open loads with stage, carrier and whether late', inputSchema: object({}), run: () => loads().map((l) => ({ ref: l.ref, customer: l.customer, lane: `${l.origin} to ${l.destination}`, stage: l.stage, carrier: l.carrierName, delivery: l.delivery, late: l.late, invoiced: !!l.invoiced })) },
    { name: 'lane_margins', description: 'Margin by lane over 90 days, in cents', inputSchema: object({}), run: () => lanes() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Freightline is running: http://localhost:${await build().listen()}`)
