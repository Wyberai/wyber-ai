// Sparkplug: a repair shop. Bays by time slot, job cards, estimates the customer
// approves line by line, parts waits, labour and a final bill.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, reg TEXT NOT NULL, vehicle TEXT NOT NULL, owner_name TEXT NOT NULL, email TEXT NOT NULL, problem TEXT NOT NULL, date TEXT NOT NULL, hour INTEGER NOT NULL, hours INTEGER NOT NULL, bay INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'booked', miles INTEGER, paid INTEGER NOT NULL DEFAULT 0, collected INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, job INTEGER NOT NULL REFERENCES jobs(n), what TEXT NOT NULL, parts INTEGER NOT NULL, minutes INTEGER NOT NULL, ok INTEGER, done INTEGER NOT NULL DEFAULT 0);
`
const OPEN = 8, CLOSE = 18
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sparkplug', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3072), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { garage: 'Halfway Garage', currency: 'USD', bays: '3', rate: '8000' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['garage', 'currency', 'bays', 'rate'] })
  const today = () => isoDay(now())

  const job = (n) => { const x = get('SELECT * FROM jobs WHERE n=?', Number(n)); must(x, 'Job not found', 404); return x }
  const linesOf = (n) => all('SELECT * FROM lines WHERE job=? ORDER BY rowid', n)
  const cost = (l) => l.parts + Math.round(l.minutes / 60 * Number(setting('rate')))
  // Only approved work is billed.
  const money = (j) => { const l = linesOf(j.n); const total = l.filter((x) => x.ok === 1).reduce((a, x) => a + cost(x), 0); return { total, owing: total - j.paid, awaiting: l.filter((x) => x.ok === null).length } }
  const shape = (j) => ({ ...j, ...money(j), lines: linesOf(j.n).map((l) => ({ ...l, cost: cost(l) })) })
  const freeBay = (date, hour, hours, skip = 0) => { const taken = all("SELECT bay, hour, hours FROM jobs WHERE date=? AND n<>? AND stage<>'cancelled'", date, skip); for (let b = 1; b <= Number(setting('bays')); b++) if (!taken.some((t) => t.bay === b && t.hour < hour + hours && t.hour + t.hours > hour)) return b; return null }
  const slot = (b) => { const date = day(b.date); must(date >= today(), 'Choose a date from today'); const hour = int(b.hour, 'Hour', OPEN, CLOSE - 1), hours = int(b.hours ?? 1, 'Hours', 1, CLOSE - OPEN); must(hour + hours <= CLOSE, `We close at ${CLOSE}:00`); return { date, hour, hours } }
  const book = (b) => tx(() => {
    const s = slot(b), bay = freeBay(s.date, s.hour, s.hours)
    must(bay, 'No bay is free then', 409)
    const token = id() + id(), to = email(b.email), reg = str(b.reg, 'Registration', 12).toUpperCase()
    const n = Number(run('INSERT INTO jobs(token,reg,vehicle,owner_name,email,problem,date,hour,hours,bay) VALUES(?,?,?,?,?,?,?,?,?,?)', token, reg, str(b.vehicle, 'Vehicle', 80), str(b.owner, 'Your name', 120), to, str(b.problem, 'What is wrong', 1000), s.date, s.hour, s.hours, bay).lastInsertRowid)
    notify(to, `Booked in: ${reg}`, `${s.date} at ${s.hour}:00. /?job=${token}`)
    return { number: n, token, bay }
  })
  const move = (n, b) => tx(() => { const j = job(n); must(j.stage === 'booked', 'Work has started', 409); const s = slot(b), bay = freeBay(s.date, s.hour, s.hours, j.n); must(bay, 'No bay is free then', 409); run('UPDATE jobs SET date=?, hour=?, hours=?, bay=? WHERE n=?', s.date, s.hour, s.hours, bay, j.n) })
  const stage = (n, to, user, miles) => tx(() => {
    const j = job(n), path = { booked: ['on ramp', 'cancelled'], 'on ramp': ['parts', 'ready'], parts: ['on ramp'] }
    must(path[j.stage]?.includes(to), `Cannot go from ${j.stage} to ${to}`, 409)
    if (to === 'on ramp' && miles != null) run('UPDATE jobs SET miles=? WHERE n=?', int(miles, 'Mileage', 0, 3000000), j.n)
    if (to === 'ready') { const l = linesOf(j.n); must(!l.some((x) => x.ok === null), 'The customer has not answered the estimate', 409); must(l.every((x) => x.ok !== 1 || x.done), 'Approved work is not all ticked off', 409); notify(j.email, `${j.reg} is ready`, `To pay: ${(money(j).owing / 100).toFixed(2)}. /?job=${j.token}`); emit('job.ready', { number: j.n }) }
    run('UPDATE jobs SET stage=? WHERE n=?', to, j.n); audit(user.name, `job ${j.n}: ${to}`)
  })
  const addLine = (n, b) => tx(() => { const j = job(n); must(!['ready', 'cancelled'].includes(j.stage), 'The job is closed', 409); const agreed = b.agreed ? 1 : null; run('INSERT INTO lines(id,job,what,parts,minutes,ok) VALUES(?,?,?,?,?,?)', id(), j.n, str(b.what, 'Work', 200), int(b.parts ?? 0, 'Parts', 0, 1e9), int(b.minutes ?? 0, 'Minutes', 0, 6000), agreed); if (!agreed) notify(j.email, `Please approve work on ${j.reg}`, `/?job=${j.token}`) })
  const answer = (j, lineId, yes) => tx(() => { const l = get('SELECT * FROM lines WHERE id=? AND job=?', String(lineId), j.n); must(l, 'Not on this job', 404); must(l.ok === null, 'Already answered', 409); run('UPDATE lines SET ok=? WHERE id=?', yes ? 1 : 0, l.id); emit('estimate.answered', { number: j.n, approved: !!yes }) })
  const tick = (lineId) => { const l = get('SELECT * FROM lines WHERE id=?', String(lineId)); must(l, 'Line not found', 404); must(l.ok === 1, 'The customer has not approved this', 409); run('UPDATE lines SET done=1-done WHERE id=?', l.id) }
  const collect = (n, b, user) => tx(() => { const j = job(n); must(j.stage === 'ready' && !j.collected, 'Not waiting to be collected', 409); const owed = money(j).owing; const paid = int(b.paid ?? 0, 'Payment', 0, 1e10); must(paid === owed, `Take ${(owed / 100).toFixed(2)} before the keys go`, 409); run('UPDATE jobs SET paid=paid+?, collected=1 WHERE n=?', paid, j.n); audit(user.name, `${j.reg} collected`) })
  const day_ = (date) => ({ date, today: today(), bays: Number(setting('bays')), open: OPEN, close: CLOSE, slots: all("SELECT * FROM jobs WHERE date=? AND stage<>'cancelled' ORDER BY hour", date).map(shape), live: all("SELECT * FROM jobs WHERE stage<>'cancelled' AND collected=0 ORDER BY date, hour").map(shape) })

  route('GET', '/api/day', 'staff', ({ query }) => day_(query.date ? day(query.date) : today()))
  route('GET', '/api/jobs/:n', 'staff', ({ params }) => shape(job(params.n)))
  route('POST', '/api/jobs', 'staff', ({ body }) => { const r = book(body); return { number: r.number, bay: r.bay } })
  route('POST', '/api/jobs/:n/move', 'staff', ({ params, body }) => move(params.n, body))
  route('POST', '/api/jobs/:n/stage', 'staff', ({ params, body, user }) => stage(params.n, body.stage, user, body.miles))
  route('POST', '/api/jobs/:n/lines', 'staff', ({ params, body }) => addLine(params.n, body))
  route('POST', '/api/lines/:id/done', 'staff', ({ params }) => tick(params.id))
  route('POST', '/api/jobs/:n/collect', 'staff', ({ params, body, user }) => collect(params.n, body, user))
  route('GET', '/api/history/:reg', 'staff', ({ params }) => all('SELECT * FROM jobs WHERE reg=? ORDER BY date DESC', params.reg.toUpperCase()).map(shape))

  route('GET', '/api/public/garage', 'anyone', () => ({ garage: setting('garage'), today: today(), open: OPEN, close: CLOSE }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 5); const r = book({ ...body, hours: 1 }); return { ok: true, token: r.token } })
  const byToken = (t) => { const j = get('SELECT * FROM jobs WHERE token=?', t); must(j, 'That link does not work', 404); return j }
  const mine = (j) => { const s = shape(j); return { garage: setting('garage'), currency: setting('currency'), reg: s.reg, vehicle: s.vehicle, date: s.date, hour: s.hour, stage: s.stage, total: s.total, owing: s.owing, collected: !!s.collected, lines: s.lines.map((l) => ({ id: l.id, what: l.what, cost: l.cost, ok: l.ok, done: l.done })) } }
  route('GET', '/api/public/job/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('job:' + req.socket.remoteAddress, 40); const j = byToken(params.token); answer(j, body.line, !!body.ok); return mine(job(j.n)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'workshop_day', description: 'Jobs booked on a date with bay and stage', inputSchema: object({ date: s }), run: (a) => day_(a.date ? day(a.date) : today()).slots.map((j) => ({ number: j.n, reg: j.reg, hour: j.hour, bay: j.bay, stage: j.stage, awaitingApproval: j.awaiting })) },
    { name: 'vehicle_history', description: 'Past work on a registration', inputSchema: object({ reg: s }, ['reg']), run: (a) => all('SELECT * FROM jobs WHERE reg=? ORDER BY date DESC', String(a.reg).toUpperCase()).map((j) => ({ date: j.date, miles: j.miles, problem: j.problem, work: linesOf(j.n).filter((l) => l.done).map((l) => l.what) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sparkplug is running: http://localhost:${await build().listen()}`)
