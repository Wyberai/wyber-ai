// Printqueue: a print shop. Priced from stock and run length, a proof the
// customer must approve, a press schedule with real capacity, and reprints.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stocks(id TEXT PRIMARY KEY, name TEXT NOT NULL, sheet_price INTEGER NOT NULL, sheets INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, email TEXT NOT NULL, title TEXT NOT NULL, stock_id TEXT NOT NULL REFERENCES stocks(id), qty INTEGER NOT NULL, per_sheet INTEGER NOT NULL, sheets INTEGER NOT NULL, finishing TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, due TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'proofing', press_day TEXT, proof INTEGER NOT NULL DEFAULT 0, proof_link TEXT NOT NULL DEFAULT '', proof_state TEXT NOT NULL DEFAULT 'none', proof_note TEXT NOT NULL DEFAULT '', reprint_of INTEGER, created INTEGER NOT NULL);
`
const FLOW = ['proofing', 'plated', 'printing', 'finishing', 'ready', 'collected']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'printqueue', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3030), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { shop: 'Redfern Press', currency: 'USD', setup: '3500', markup: '60', capacity: '12000' })
      if (process.env.SAMPLE !== 'off') for (const s of [['s1', '350gsm silk card', 18, 8000], ['s2', '130gsm gloss', 7, 20000], ['s3', 'Recycled uncoated 120gsm', 9, 6000]]) run('INSERT OR IGNORE INTO stocks VALUES(?,?,?,?)', ...s)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'setup', 'markup', 'capacity'] })
  const today = () => isoDay(now())

  const stock = (sid) => { const s = get('SELECT * FROM stocks WHERE id=?', String(sid)); must(s, 'Choose a stock'); return s }
  const job = (n) => { const j = get('SELECT j.*, s.name stock FROM jobs j JOIN stocks s ON s.id=j.stock_id WHERE n=?', Number(n)); must(j, 'Job not found', 404); return j }
  // Five percent extra sheets for make-ready, then stock plus setup plus margin.
  function cost(b) {
    const s = stock(b.stockId), qty = int(b.qty, 'Quantity', 1, 1e6), perSheet = int(b.perSheet, 'Pieces per sheet', 1, 200)
    const sheets = Math.ceil(Math.ceil(qty / perSheet) * 1.05)
    const net = Number(setting('setup')) + sheets * s.sheet_price
    return { sheets, price: Math.round(net * (1 + Number(setting('markup')) / 100)) }
  }
  const loads = () => {
    const days = Array.from({ length: 10 }, (_, i) => addDays(today(), i))
    return days.map((d) => ({ date: d, sheets: get("SELECT COALESCE(SUM(sheets),0) n FROM jobs WHERE press_day=? AND stage<>'cancelled'", d).n, capacity: Number(setting('capacity')) }))
  }
  function add(b, extra = {}) {
    const c = cost(b)
    const due = day(b.due)
    must(due >= today(), 'The due date has passed')
    const r = run('INSERT INTO jobs(token,customer,email,title,stock_id,qty,per_sheet,sheets,finishing,price,due,reprint_of,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id() + id(), str(b.customer, 'Customer', 120), email(b.email), str(b.title, 'Job', 160), b.stockId, b.qty, b.perSheet, c.sheets, text(b.finishing, 200), extra.price ?? c.price, due, extra.reprintOf ?? null, now().getTime())
    return { number: Number(r.lastInsertRowid), ...c }
  }
  const proof = (n, b, user) => tx(() => {
    const j = job(n)
    must(j.stage === 'proofing', 'This job is past proofing', 409)
    const link = str(b.link, 'Link to the proof', 500)
    must(/^https?:\/\//.test(link), 'The link must start with http:// or https://')
    run("UPDATE jobs SET proof=proof+1, proof_link=?, proof_state='sent', proof_note='' WHERE n=?", link, j.n)
    notify(j.email, `Proof ${j.proof + 1}: ${j.title}`, `Check and approve: /?proof=${j.token}`)
    audit(user.name, `proof ${j.proof + 1} sent for job ${j.n}`)
  })
  // Nothing goes to plate without approval, a press day with room, and paper.
  const advance = (n, user) => tx(() => {
    const j = job(n)
    const next = FLOW[FLOW.indexOf(j.stage) + 1]
    must(next, 'This job is finished', 409)
    if (next === 'plated') {
      must(j.proof_state === 'approved', 'The customer has not approved the proof', 409)
      must(j.press_day, 'Put it on the press schedule first', 409)
      const s = stock(j.stock_id)
      must(s.sheets >= j.sheets, `Only ${s.sheets} sheets of ${s.name}; ${j.sheets} needed`, 409)
      run('UPDATE stocks SET sheets=sheets-? WHERE id=?', j.sheets, s.id)
    }
    run('UPDATE jobs SET stage=? WHERE n=?', next, j.n)
    if (next === 'ready') { notify(j.email, `${j.title} is ready`, `Collect from ${setting('shop')}.`); emit('job.ready', { number: j.n }) }
    audit(user.name, `job ${j.n}: ${next}`)
  })
  const schedule = (n, date) => tx(() => {
    const j = job(n)
    must(['proofing', 'plated'].includes(j.stage), 'Already on the press', 409)
    if (!date) { must(j.stage === 'proofing', 'A plated job needs a press day', 409); return void run('UPDATE jobs SET press_day=NULL WHERE n=?', j.n) }
    const d = day(date)
    must(d >= today(), 'That day has gone')
    must(d <= j.due, `It is due ${j.due}`, 409)
    const used = get("SELECT COALESCE(SUM(sheets),0) n FROM jobs WHERE press_day=? AND n<>? AND stage<>'cancelled'", d, j.n).n
    must(used + j.sheets <= Number(setting('capacity')), `${d} has room for ${Number(setting('capacity')) - used} sheets`, 409)
    run('UPDATE jobs SET press_day=? WHERE n=?', d, j.n)
  })
  const cancel = (n, user) => tx(() => { const j = job(n); must(j.stage === 'proofing', 'Paper is already committed', 409); run("UPDATE jobs SET stage='cancelled', press_day=NULL WHERE n=?", j.n); audit(user.name, `cancelled job ${j.n}`) })
  const list = () => all('SELECT n FROM jobs ORDER BY due, n').map((x) => { const { token, ...j } = job(x.n); return { ...j, late: !['ready', 'collected', 'cancelled'].includes(j.stage) && j.due < today() } })

  route('GET', '/api/jobs', 'staff', list)
  route('GET', '/api/jobs/:n', 'staff', ({ params }) => job(params.n))
  route('POST', '/api/price', 'staff', ({ body }) => cost(body))
  route('POST', '/api/jobs', 'staff', ({ body }) => tx(() => add(body)))
  route('POST', '/api/jobs/:n/proof', 'staff', ({ params, body, user }) => proof(params.n, body, user))
  route('POST', '/api/jobs/:n/schedule', 'staff', ({ params, body }) => schedule(params.n, body.date))
  route('POST', '/api/jobs/:n/advance', 'staff', ({ params, user }) => advance(params.n, user))
  route('POST', '/api/jobs/:n/cancel', 'owner', ({ params, user }) => cancel(params.n, user))
  // A reprint because of our mistake is free; a repeat order is priced again.
  route('POST', '/api/jobs/:n/reprint', 'staff', ({ params, body, user }) => tx(() => {
    const j = job(params.n)
    must(['ready', 'collected'].includes(j.stage), 'Only finished jobs can be reprinted', 409)
    must(!body.ourFault || user.role === 'owner', 'Only the owner can give a free reprint', 403)
    return add({ customer: j.customer, email: j.email, title: j.title, stockId: j.stock_id, qty: j.qty, perSheet: j.per_sheet, finishing: j.finishing, due: body.due }, { reprintOf: j.n, ...(body.ourFault ? { price: 0 } : {}) })
  }))
  route('GET', '/api/load', 'staff', loads)
  route('GET', '/api/stocks', 'staff', () => all('SELECT * FROM stocks ORDER BY name'))
  route('POST', '/api/stocks', 'owner', ({ body }) => { run('INSERT INTO stocks VALUES(?,?,?,?)', id(), str(body.name, 'Name', 120), int(body.sheetPrice, 'Price a sheet', 0, 1e7), int(body.sheets, 'Sheets', 0, 1e8)) })
  route('PATCH', '/api/stocks/:id', 'staff', ({ params, body }) => { must(run('UPDATE stocks SET sheets=sheets+? WHERE id=?', int(body.add, 'Sheets', 1, 1e7), params.id).changes, 'Stock not found', 404) })

  const byToken = (t) => { const x = get('SELECT n FROM jobs WHERE token=?', t); must(x, 'That link does not work', 404); return job(x.n) }
  const view = (j) => ({ shop: setting('shop'), currency: setting('currency'), number: j.n, title: j.title, qty: j.qty, stock: j.stock, finishing: j.finishing, price: j.price, due: j.due, stage: j.stage, proof: j.proof, link: j.proof_link, proofState: j.proof_state })
  route('GET', '/api/public/proof/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/proof/:token', 'anyone', ({ params, body, req }) => tx(() => {
    limit('proof:' + req.socket.remoteAddress, 20)
    const j = byToken(params.token)
    must(j.stage === 'proofing' && j.proof_state === 'sent', 'There is nothing to approve', 409)
    // Approval names the version looked at, so a newer proof cannot be approved unseen.
    must(body.proof === j.proof, 'A newer proof has been sent; reload', 409)
    if (body.approve) run("UPDATE jobs SET proof_state='approved' WHERE n=?", j.n)
    else run("UPDATE jobs SET proof_state='changes', proof_note=? WHERE n=?", str(body.note, 'What needs changing', 1000), j.n)
    emit(body.approve ? 'proof.approved' : 'proof.changes', { number: j.n })
    return view(job(j.n))
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'print_jobs', description: 'Every job with stage, due date and price in cents', inputSchema: object({}), run: () => list() },
    { name: 'price_job', description: 'Price a run: stockId, qty, perSheet', inputSchema: object({ stockId: s, qty: i, perSheet: i }, ['stockId', 'qty', 'perSheet']), run: (a) => cost(a) },
    { name: 'press_load', description: 'Sheets booked per day for ten days', inputSchema: object({}), run: () => loads() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Printqueue is running: http://localhost:${await build().listen()}`)
