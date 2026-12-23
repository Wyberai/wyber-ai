// Jobcard: field service. Jobs scheduled per technician without clashes, a phone
// view for the day, parts and time on site, customer sign-off and the invoice.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS parts(id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL, task TEXT NOT NULL, tech_id TEXT, date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'booked', arrived INTEGER, left_at INTEGER, findings TEXT NOT NULL DEFAULT '', signature TEXT NOT NULL DEFAULT '', signed_by TEXT NOT NULL DEFAULT '', call_out INTEGER NOT NULL, rate INTEGER NOT NULL, invoice TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS used(id TEXT PRIMARY KEY, job INTEGER NOT NULL REFERENCES jobs(n), part_id TEXT NOT NULL REFERENCES parts(id), name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
`
const minutesOf = (hhmm) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm), 'A time looks like 09:30'); return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) }

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'jobcard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3025), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Brightside Heating', currency: 'USD', callOut: '6000', rate: '7800' })
      if (process.env.SAMPLE !== 'off') for (const [i, name, price, stock] of [[1, 'Thermostat', 4800, 12], [2, 'Circulation pump', 16500, 4], [3, 'Valve seal kit', 1400, 30], [4, 'Filter', 900, 25]]) run('INSERT OR IGNORE INTO parts VALUES(?,?,?,?)', 'p' + i, name, price, stock)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'callOut', 'rate'], onRemove: (uid) => run("UPDATE jobs SET tech_id=NULL WHERE tech_id=? AND status='booked'", uid) })
  const today = () => isoDay(now())

  const job = (n) => { const j = get('SELECT j.*, u.name tech FROM jobs j LEFT JOIN users u ON u.id=j.tech_id WHERE n=?', Number(n)); must(j, 'Job not found', 404); return j }
  const used = (n) => all('SELECT id, name, qty, price FROM used WHERE job=?', n)
  // Labour is billed in quarter hours, at least one hour.
  const price = (j) => {
    const parts = used(j.n).reduce((s, p) => s + p.qty * p.price, 0)
    const onSite = j.arrived && j.left_at ? Math.max(60, Math.ceil((j.left_at - j.arrived) / 900000) * 15) : 0
    const labour = Math.round(onSite / 60 * j.rate)
    return { billedMinutes: onSite, labour, parts, callOut: j.call_out, total: onSite ? j.call_out + labour + parts : 0 }
  }
  const full = (n) => { const j = job(n); return { ...j, time: `${String(Math.floor(j.start / 60)).padStart(2, '0')}:${String(j.start % 60).padStart(2, '0')}`, used: used(j.n), ...price(j) } }
  const clash = (tech, date, start, minutes, except = 0) => get("SELECT n, customer, start, minutes FROM jobs WHERE tech_id=? AND date=? AND n<>? AND status<>'cancelled' AND start<? AND start+minutes>?", tech, date, except, start + minutes, start)

  function save(n, b, user) {
    return tx(() => {
      const date = day(b.date), start = minutesOf(b.time), minutes = int(b.minutes ?? 60, 'Length', 15, 720), tech = b.techId || null
      if (tech) {
        must(get('SELECT 1 FROM users WHERE id=? AND active=1', tech), 'That technician is not on the team')
        const c = clash(tech, date, start, minutes, n ?? 0)
        must(!c, `That overlaps job ${c?.n} (${c?.customer})`, 409)
      }
      const f = [str(b.customer, 'Customer', 120), text(b.phone, 40), str(b.address, 'Address', 300), str(b.task, 'What is wrong', 1000), tech, date, start, minutes]
      if (n) {
        const j = job(n)
        must(j.status === 'booked', 'Only a job not yet started can be moved', 409)
        run('UPDATE jobs SET customer=?,phone=?,address=?,task=?,tech_id=?,date=?,start=?,minutes=? WHERE n=?', ...f, j.n)
        return { number: j.n }
      }
      const r = run('INSERT INTO jobs(customer,phone,address,task,tech_id,date,start,minutes,token,call_out,rate) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ...f, id() + id(), Number(setting('callOut')), Number(setting('rate')))
      emit('job.booked', { number: Number(r.lastInsertRowid), date })
      return { number: Number(r.lastInsertRowid) }
    })
  }
  const mine = (j, user) => must(user.role === 'owner' || j.tech_id === user.id, 'This job is not yours', 403)
  const step = (n, b, user) => tx(() => {
    const j = job(n)
    mine(j, user)
    if (b.action === 'arrive') {
      must(j.status === 'booked', 'Already started', 409)
      must(!get("SELECT 1 FROM jobs WHERE tech_id=? AND status='on site' AND n<>?", j.tech_id, j.n), 'Finish the job you are on first', 409)
      run("UPDATE jobs SET status='on site', arrived=? WHERE n=?", now().getTime(), j.n)
    } else if (b.action === 'part') {
      must(j.status === 'on site', 'Parts are added while on site', 409)
      const p = get('SELECT * FROM parts WHERE id=?', String(b.partId)), qty = int(b.qty, 'Quantity', 1, 1000)
      must(p, 'Part not found', 404)
      must(p.stock >= qty, `Only ${p.stock} ${p.name} in the van`, 409)
      run('UPDATE parts SET stock=stock-? WHERE id=?', qty, p.id)
      run('INSERT INTO used VALUES(?,?,?,?,?,?)', id(), j.n, p.id, p.name, qty, p.price)
    } else if (b.action === 'finish') {
      must(j.status === 'on site', 'Not on site', 409)
      const signature = String(b.signature ?? '')
      must(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signature) && signature.length < 150000, 'The customer needs to sign')
      run("UPDATE jobs SET status='done', left_at=?, findings=?, signature=?, signed_by=? WHERE n=?", now().getTime(), str(b.findings, 'What you did', 4000), signature, str(b.signedBy, 'Who signed', 120), j.n)
      emit('job.done', { number: j.n })
    } else if (b.action === 'cancel') {
      must(j.status === 'booked', 'Only a booked job can be cancelled', 409)
      run("UPDATE jobs SET status='cancelled' WHERE n=?", j.n)
    } else must(false, 'Unknown action')
    audit(user.name, `job ${j.n}: ${b.action}`)
  })
  // The invoice number is issued once and the amounts are those on the card.
  const invoice = (n, user) => tx(() => {
    const j = job(n)
    must(j.status === 'done', 'Finish the job first', 409)
    must(!j.invoice, 'Already invoiced', 409)
    const number = `INV-${today().slice(0, 4)}-${String(get("SELECT COUNT(*) n FROM jobs WHERE invoice<>''").n + 1).padStart(4, '0')}`
    run('UPDATE jobs SET invoice=? WHERE n=?', number, j.n)
    notify(j.phone || j.customer, `Invoice ${number} from ${setting('company')}`, `See it at /?invoice=${j.token}`)
    audit(user.name, `invoiced ${number}`)
    return { invoice: number }
  })
  const list = (date, user) => all(`SELECT n FROM jobs WHERE ${date ? 'date=?' : '1=1'} ${user ? 'AND tech_id=?' : ''} ORDER BY date DESC, start LIMIT 500`, ...[date, user].filter(Boolean)).map((x) => { const { signature, token, ...j } = full(x.n); return j })

  route('GET', '/api/jobs', 'staff', ({ query }) => list(query.date ? day(query.date) : null, query.mine ? query.mine : null))
  route('GET', '/api/jobs/:n', 'staff', ({ params }) => full(params.n))
  route('POST', '/api/jobs', 'owner', ({ body, user }) => save(null, body, user))
  route('PATCH', '/api/jobs/:n', 'owner', ({ params, body, user }) => save(Number(params.n), body, user))
  route('POST', '/api/jobs/:n/step', 'staff', ({ params, body, user }) => step(params.n, body, user))
  route('POST', '/api/jobs/:n/invoice', 'owner', ({ params, user }) => invoice(params.n, user))
  route('POST', '/api/jobs/:n/paid', 'owner', ({ params, user }) => { must(run("UPDATE jobs SET paid=1 WHERE n=? AND invoice<>'' AND paid=0", Number(params.n)).changes, 'Nothing to mark', 409); audit(user.name, `job ${params.n} paid`) })
  route('GET', '/api/parts', 'staff', () => all('SELECT * FROM parts ORDER BY name'))
  route('POST', '/api/parts', 'owner', ({ body }) => { run('INSERT INTO parts VALUES(?,?,?,?)', id(), str(body.name, 'Name', 120), int(body.price, 'Price', 0, 1e9), int(body.stock, 'Stock', 0, 1e6)) })
  route('PATCH', '/api/parts/:id', 'owner', ({ params, body }) => { must(run('UPDATE parts SET stock=stock+? WHERE id=?', int(body.add, 'Quantity', 1, 1e6), params.id).changes, 'Part not found', 404) })
  route('GET', '/api/public/invoice/:token', 'anyone', ({ params }) => { const x = get("SELECT n FROM jobs WHERE token=? AND invoice<>''", params.token); must(x, 'No invoice at that link', 404); const { token, tech_id, rate, ...j } = full(x.n); return { ...j, company: setting('company'), currency: setting('currency') } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'jobs_on', description: 'Jobs for a date (YYYY-MM-DD), default today', inputSchema: object({ date: s }), run: (a) => list(a.date || today()) },
    { name: 'book_job', description: 'Book a job: time is HH:MM, minutes is the expected length', inputSchema: object({ customer: s, address: s, task: s, date: s, time: s, minutes: { type: 'integer' }, techId: s, phone: s }, ['customer', 'address', 'task', 'date', 'time']), run: (a, _, user) => save(null, a, user) },
    { name: 'parts_stock', description: 'Parts and how many are left', inputSchema: object({}), run: () => all('SELECT * FROM parts') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Jobcard is running: http://localhost:${await build().listen()}`)
