// Fleetnote: vehicle upkeep. Service due by date or distance, bookings that cannot
// overlap, defect reports that take unsafe vehicles off the road, running costs.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS vehicles(id TEXT PRIMARY KEY, plate TEXT UNIQUE NOT NULL, name TEXT NOT NULL, odometer INTEGER NOT NULL DEFAULT 0, every_km INTEGER NOT NULL DEFAULT 10000, every_days INTEGER NOT NULL DEFAULT 365, serviced_km INTEGER NOT NULL DEFAULT 0, serviced_on TEXT NOT NULL, insurance TEXT, inspection TEXT, off_road INTEGER NOT NULL DEFAULT 0, sold INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id), user_id TEXT NOT NULL, first TEXT NOT NULL, last TEXT NOT NULL, purpose TEXT NOT NULL, out_km INTEGER, in_km INTEGER);
CREATE TABLE IF NOT EXISTS costs(id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id), kind TEXT NOT NULL, date TEXT NOT NULL, amount INTEGER NOT NULL, km INTEGER, litres REAL, note TEXT NOT NULL DEFAULT '', who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS defects(id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id), what TEXT NOT NULL, unsafe INTEGER NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, fixed_at INTEGER, fix TEXT NOT NULL DEFAULT '');
`
const KINDS = ['fuel', 'service', 'repair', 'tyres', 'insurance', 'other']

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fleetnote', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3012), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Redway Couriers', currency: 'USD' })
      if (process.env.SAMPLE === 'off') return
      const ago = (n) => isoDay(new Date(Date.now() - n * 864e5))
      for (const [i, plate, name, km, served, days, ins] of [[1, 'RW24 VAN', 'Transit van', 48200, 39000, 200, 90], [2, 'RW23 BOX', 'Box truck', 112400, 101900, 120, 12], [3, 'RW25 CAR', 'Estate car', 15800, 10000, 340, 200], [4, 'RW22 PKP', 'Pickup', 88000, 87000, 30, 150]]) run('INSERT OR IGNORE INTO vehicles(id,plate,name,odometer,serviced_km,serviced_on,insurance,inspection) VALUES(?,?,?,?,?,?,?,?)', 'v' + i, plate, name, km, served, ago(days), addDays(ago(0), ins), addDays(ago(0), ins + 60))
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['company', 'currency'], onRemove: (uid) => run('DELETE FROM bookings WHERE user_id=? AND out_km IS NULL', uid) })
  const today = () => isoDay(now())

  const vehicle = (vid) => { const v = get('SELECT * FROM vehicles WHERE (id=? OR plate=?) AND sold=0', String(vid), String(vid).toUpperCase()); must(v, 'Vehicle not found', 404); return v }

  // Whatever comes first, date or distance; and papers about to run out.
  function status(v) {
    const kmLeft = v.serviced_km + v.every_km - v.odometer
    const daysLeft = Math.round((Date.parse(addDays(v.serviced_on, v.every_days)) - Date.parse(today())) / 864e5)
    const alerts = []
    if (kmLeft <= 0 || daysLeft <= 0) alerts.push({ text: 'Service overdue', bad: true })
    else if (kmLeft <= 1000 || daysLeft <= 30) alerts.push({ text: kmLeft <= 1000 ? `Service in ${kmLeft} km` : `Service in ${daysLeft} days`, bad: false })
    for (const [label, date] of [['Insurance', v.insurance], ['Inspection', v.inspection]]) if (date) { if (date < today()) alerts.push({ text: `${label} expired`, bad: true }); else if (date <= addDays(today(), 30)) alerts.push({ text: `${label} due ${date}`, bad: false }) }
    const out = get('SELECT u.name FROM bookings b JOIN users u ON u.id=b.user_id WHERE b.vehicle_id=? AND b.out_km IS NOT NULL AND b.in_km IS NULL', v.id)
    const expired = alerts.some((a) => a.bad && !a.text.startsWith('Service'))
    return { id: v.id, plate: v.plate, name: v.name, odometer: v.odometer, everyKm: v.every_km, everyDays: v.every_days, insurance: v.insurance, inspection: v.inspection, kmLeft, daysLeft, alerts, outWith: out?.name ?? null,
      state: v.off_road ? 'off road' : expired ? 'not legal' : out ? 'out' : 'ready' }
  }
  const fleet = () => all('SELECT * FROM vehicles WHERE sold=0 ORDER BY plate').map(status)

  function book(body, user) {
    must(!user.viaKey, 'A booking belongs to a person', 403)
    const v = vehicle(body.vehicleId)
    const first = day(body.first), last = day(body.last)
    must(first >= today() && last >= first, 'Choose dates from today onwards')
    return tx(() => {
      must(!v.off_road, `${v.plate} is off the road`, 409)
      for (const [label, date] of [['insurance', v.insurance], ['inspection', v.inspection]]) must(!date || date >= last, `The ${label} runs out before this booking ends`, 409)
      must(!get('SELECT 1 FROM bookings WHERE vehicle_id=? AND in_km IS NULL AND first<=? AND last>=?', v.id, last, first), 'Someone has it for those dates', 409)
      const bid = id()
      run('INSERT INTO bookings(id,vehicle_id,user_id,first,last,purpose) VALUES(?,?,?,?,?,?)', bid, v.id, user.id, first, last, str(body.purpose, 'What for', 200))
      return { id: bid }
    })
  }
  const booking = (bid, user) => { const b = get('SELECT * FROM bookings WHERE id=?', bid); must(b && (user.role === 'owner' || b.user_id === user.id), 'Booking not found', 404); return b }
  const reading = (v, km) => { const n = int(km, 'Odometer', 0, 5_000_000); must(n >= v.odometer, `The odometer already reads ${v.odometer}`); must(n - v.odometer <= 20000, 'That reading jumps too far; check it'); run('UPDATE vehicles SET odometer=? WHERE id=?', n, v.id); return n }

  function defect(body, user) {
    const v = vehicle(body.vehicleId)
    const unsafe = body.unsafe && body.unsafe !== 'false' ? 1 : 0
    run('INSERT INTO defects(id,vehicle_id,what,unsafe,who,at) VALUES(?,?,?,?,?,?)', id(), v.id, str(body.what, 'What is wrong', 500), unsafe, user.name, now().getTime())
    if (unsafe) run('UPDATE vehicles SET off_road=1 WHERE id=?', v.id)
    audit(user.name, `defect on ${v.plate}${unsafe ? ', taken off the road' : ''}`)
    emit('defect.reported', { plate: v.plate, unsafe: !!unsafe })
  }

  function cost(body, user) {
    const v = vehicle(body.vehicleId)
    const kind = KINDS.includes(body.kind) ? body.kind : 'other'
    tx(() => {
      const km = body.km ? reading(v, body.km) : null
      run('INSERT INTO costs VALUES(?,?,?,?,?,?,?,?,?)', id(), v.id, kind, body.date ? day(body.date) : today(), int(body.amount, 'Cost', 0, 1e9), km, kind === 'fuel' && body.litres ? Number(body.litres) || null : null, text(body.note, 300), user.name)
      // Recording a service restarts both service clocks.
      if (kind === 'service') run('UPDATE vehicles SET serviced_km=?, serviced_on=? WHERE id=?', km ?? v.odometer, body.date ? day(body.date) : today(), v.id)
    })
  }

  const report = () => {
    const rows = fleet().map((v) => {
      const total = get('SELECT COALESCE(SUM(amount),0) n FROM costs WHERE vehicle_id=?', v.id).n
      const fuel = get('SELECT MIN(km) a, MAX(km) b, SUM(litres) l FROM costs WHERE vehicle_id=? AND kind=\'fuel\' AND km IS NOT NULL AND litres IS NOT NULL', v.id)
      const first = get('SELECT litres FROM costs WHERE vehicle_id=? AND kind=\'fuel\' AND km=?', v.id, fuel.a)
      // Litres bought at the first fill were used before it, so they are left out.
      return { plate: v.plate, total, per100: fuel.b > fuel.a ? Math.round((fuel.l - first.litres) / (fuel.b - fuel.a) * 1000) / 10 : null }
    })
    return { rows, byKind: all('SELECT kind name, SUM(amount) value FROM costs GROUP BY kind ORDER BY value DESC'), total: rows.reduce((s, r) => s + r.total, 0) }
  }

  route('GET', '/api/vehicles', 'staff', fleet)
  const fields = (b) => [str(b.plate, 'Registration', 20).toUpperCase(), str(b.name, 'Name', 80), int(b.everyKm ?? 10000, 'Service distance', 500, 200000), int(b.everyDays ?? 365, 'Service days', 30, 1500), b.insurance ? day(b.insurance) : null, b.inspection ? day(b.inspection) : null]
  route('POST', '/api/vehicles', 'owner', ({ body }) => { const f = fields(body); must(!get('SELECT 1 FROM vehicles WHERE plate=?', f[0]), 'That registration is already listed', 409); const km = int(body.odometer ?? 0, 'Odometer', 0, 5e6); run('INSERT INTO vehicles(id,plate,name,every_km,every_days,insurance,inspection,odometer,serviced_km,serviced_on) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), ...f, km, km, today()) })
  route('PATCH', '/api/vehicles/:id', 'owner', ({ params, body }) => { const v = vehicle(params.id); run('UPDATE vehicles SET plate=?,name=?,every_km=?,every_days=?,insurance=?,inspection=? WHERE id=?', ...fields(body), v.id) })
  route('DELETE', '/api/vehicles/:id', 'owner', ({ params }) => { const v = vehicle(params.id); run('UPDATE vehicles SET sold=1 WHERE id=?', v.id); run('DELETE FROM bookings WHERE vehicle_id=? AND out_km IS NULL', v.id) })
  route('GET', '/api/vehicles/:id', 'staff', ({ params }) => { const v = vehicle(params.id); return { ...status(v),
    costs: all('SELECT kind,date,amount,km,litres,note,who FROM costs WHERE vehicle_id=? ORDER BY date DESC', v.id),
    defects: all('SELECT id,what,unsafe,who,at,fixed_at fixedAt,fix FROM defects WHERE vehicle_id=? ORDER BY at DESC', v.id) } })
  route('GET', '/api/bookings', 'staff', () => all('SELECT b.id,b.first,b.last,b.purpose,b.out_km outKm,b.in_km inKm,b.user_id userId,u.name,v.plate,v.id vehicleId FROM bookings b JOIN users u ON u.id=b.user_id JOIN vehicles v ON v.id=b.vehicle_id WHERE b.last>=? OR b.in_km IS NULL ORDER BY b.first', addDays(today(), -14)))
  route('POST', '/api/bookings', 'staff', ({ body, user }) => book(body, user))
  route('DELETE', '/api/bookings/:id', 'staff', ({ params, user }) => { const b = booking(params.id, user); must(b.out_km == null, 'The vehicle is already out', 409); run('DELETE FROM bookings WHERE id=?', b.id) })
  route('POST', '/api/bookings/:id/out', 'staff', ({ params, body, user }) => tx(() => { const b = booking(params.id, user); const v = vehicle(b.vehicle_id); must(b.out_km == null && today() >= b.first && today() <= b.last, 'Keys can only be taken during the booking', 409); must(!v.off_road, `${v.plate} is off the road`, 409); must(!get('SELECT 1 FROM bookings WHERE vehicle_id=? AND out_km IS NOT NULL AND in_km IS NULL', v.id), 'It has not come back yet', 409); run('UPDATE bookings SET out_km=? WHERE id=?', reading(v, body.km), b.id) }))
  route('POST', '/api/bookings/:id/back', 'staff', ({ params, body, user }) => tx(() => { const b = booking(params.id, user); must(b.out_km != null && b.in_km == null, 'This vehicle is not out', 409); run('UPDATE bookings SET in_km=? WHERE id=?', reading(vehicle(b.vehicle_id), body.km), b.id) }))
  route('POST', '/api/costs', 'staff', ({ body, user }) => cost(body, user))
  route('POST', '/api/defects', 'staff', ({ body, user }) => defect(body, user))
  route('POST', '/api/defects/:id/fix', 'owner', ({ params, body, user }) => tx(() => { const d = get('SELECT * FROM defects WHERE id=? AND fixed_at IS NULL', params.id); must(d, 'Defect not found or already fixed', 404); run('UPDATE defects SET fixed_at=?, fix=? WHERE id=?', now().getTime(), str(body.fix, 'What was done', 300), d.id); if (!get('SELECT 1 FROM defects WHERE vehicle_id=? AND unsafe=1 AND fixed_at IS NULL', d.vehicle_id)) run('UPDATE vehicles SET off_road=0 WHERE id=?', d.vehicle_id); audit(user.name, 'fixed a defect') }))
  route('GET', '/api/report', 'owner', report)

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'fleet_status', description: 'Every vehicle with alerts and whether it can be used', inputSchema: object({}), run: () => fleet() },
    { name: 'report_defect', description: 'Report a fault; unsafe takes the vehicle off the road. vehicleId may be the registration', inputSchema: object({ vehicleId: s, what: s, unsafe: { type: 'boolean' } }, ['vehicleId', 'what']), run: (a, _, user) => { defect(a, user); return { ok: true } } },
    { name: 'record_cost', description: 'kind: fuel, service, repair, tyres, insurance or other; amount in cents', inputSchema: object({ vehicleId: s, kind: s, amount: i, km: i, litres: { type: 'number' }, note: s }, ['vehicleId', 'kind', 'amount']), run: (a, _, user) => { cost(a, user); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fleetnote is running: http://localhost:${await build().listen()}`)
