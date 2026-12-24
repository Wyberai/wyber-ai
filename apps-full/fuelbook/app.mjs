// Fuelbook: what the car really costs. Vehicles, fills with odometer and price,
// true economy measured between full tanks, other costs, cost per kilometre,
// and renewal dates coming up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cars(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, reg TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fills(id TEXT PRIMARY KEY, car TEXT NOT NULL REFERENCES cars(id) ON DELETE CASCADE, date TEXT NOT NULL, odometer INTEGER NOT NULL, ml INTEGER NOT NULL, cost INTEGER NOT NULL, full_ INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'logged', who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS costs(id TEXT PRIMARY KEY, car TEXT NOT NULL REFERENCES cars(id) ON DELETE CASCADE, date TEXT NOT NULL, what TEXT NOT NULL, amount INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS renewals(id TEXT PRIMARY KEY, car TEXT NOT NULL REFERENCES cars(id) ON DELETE CASCADE, what TEXT NOT NULL, due TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fuelbook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3262), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Fuelbook', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['home', 'currency'] })
  const today = () => isoDay(now())
  const car = (cid) => { const c = get('SELECT * FROM cars WHERE id=?', String(cid)); must(c, 'Vehicle not found', 404); return c }
  // Economy is only true between two full tanks: all fuel added after the first
  // up to and including the second, over the distance between them.
  const view = (c) => { const fills = all('SELECT * FROM fills WHERE car=? ORDER BY odometer', c.id); let last = null, since = 0; const out = fills.map((f) => { since += f.ml; let economy = null; if (f.full_) { if (last !== null) economy = Math.round((since / 1000 / (f.odometer - last)) * 1000) / 10; last = f.odometer; since = 0 } return { ...f, economy, stage: f.state } }); const costs = all('SELECT * FROM costs WHERE car=? ORDER BY date DESC', c.id); const fuel = fills.reduce((s, f) => s + f.cost, 0), other = costs.reduce((s, x) => s + x.amount, 0); const distance = fills.length > 1 ? fills.at(-1).odometer - fills[0].odometer : 0; const known = out.filter((f) => f.economy !== null); return { ...c, fills: out.reverse(), costs, renewals: all('SELECT * FROM renewals WHERE car=? ORDER BY due', c.id).map((r) => ({ ...r, soon: r.due <= addDays(today(), 30) })), fuel, other, distance, perKm: distance ? Math.round(((fuel - fills[0].cost + other) / distance) * 10) / 10 : null, economy: known.length ? known.slice(-6).map((f) => ({ name: f.date.slice(5), value: f.economy })) : [] } }
  const addFill = (b, user) => tx(() => { const c = car(b.car); const odometer = int(b.odometer, 'Odometer', 0, 5_000_000); const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not come'); const before = get('SELECT odometer FROM fills WHERE car=? AND date<=? ORDER BY odometer DESC LIMIT 1', c.id, date); const after = get('SELECT odometer FROM fills WHERE car=? AND date>? ORDER BY odometer LIMIT 1', c.id, date); must(!before || odometer > before.odometer, `The odometer was already at ${before?.odometer}`); must(!after || odometer < after.odometer, 'That is higher than a later fill'); const ml = int(b.ml, 'Litres', 1, 2_000_000), cost = int(b.cost, 'Cost', 0, 1e8); run('INSERT INTO fills VALUES(?,?,?,?,?,?,?,?,?)', id(), c.id, date, odometer, ml, cost, b.full === false ? 0 : 1, user.role === 'owner' ? 'logged' : 'pending', user.name) })
  const cars = () => all('SELECT * FROM cars ORDER BY name').map(view)

  route('GET', '/api/garage', 'staff', () => ({ today: today(), currency: setting('currency'), cars: cars() }))
  route('POST', '/api/cars', 'owner', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM cars WHERE name=?', name), 'Already there', 409); run('INSERT INTO cars VALUES(?,?,?)', id(), name, text(body.reg, 15).toUpperCase()) })
  route('POST', '/api/fills', 'staff', ({ body, user }) => addFill(body, user))
  // A driver's fill is pending until the owner has checked the receipt.
  route('POST', '/api/fills/:id/check', 'owner', ({ params, user }) => { must(run("UPDATE fills SET state='checked' WHERE id=?", params.id).changes, 'Not found', 404); audit(user.name, 'checked a fill') })
  route('DELETE', '/api/fills/:id', 'owner', ({ params, user }) => { must(run('DELETE FROM fills WHERE id=?', params.id).changes, 'Not found', 404); audit(user.name, 'deleted a fill') })
  route('POST', '/api/costs', 'staff', ({ body }) => { run('INSERT INTO costs VALUES(?,?,?,?,?)', id(), car(body.car).id, body.date ? day(body.date) : today(), str(body.what, 'What for', 60), int(body.amount, 'Amount', 1, 1e9)) })
  route('POST', '/api/renewals', 'staff', ({ body }) => { run('INSERT INTO renewals VALUES(?,?,?,?)', id(), car(body.car).id, str(body.what, 'What', 60), day(body.due)) })
  route('DELETE', '/api/renewals/:id', 'staff', ({ params }) => { run('DELETE FROM renewals WHERE id=?', params.id) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['vehicle', 'date', 'type', 'odometer', 'litres', 'amount', 'note'], ...cars().flatMap((c) => [...c.fills.map((f) => [c.name, f.date, 'fuel', f.odometer, (f.ml / 1000).toFixed(2), (f.cost / 100).toFixed(2), f.full_ ? 'full' : 'part']), ...c.costs.map((x) => [c.name, x.date, x.what, '', '', (x.amount / 100).toFixed(2), ''])])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'running_costs', description: 'Per vehicle: fuel and other spend, cost per km, latest litres per 100 km and renewals due', inputSchema: object({}), run: () => cars().map((c) => ({ vehicle: c.name, fuel: c.fuel / 100, other: c.other / 100, per_km: c.perKm === null ? null : Math.round(c.perKm) / 100, l_per_100km: c.economy.at(-1)?.value ?? null, renewals_due: c.renewals.filter((r) => r.soon).map((r) => `${r.what} ${r.due}`) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fuelbook is running: http://localhost:${await build().listen()}`)
