// Ledgerleaf: expense claims. Limits and receipt rules per category, approval by
// someone other than the claimant, payment batches and monthly budgets.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, name TEXT NOT NULL, budget INTEGER NOT NULL DEFAULT 0, max_claim INTEGER NOT NULL DEFAULT 0, receipt_over INTEGER NOT NULL DEFAULT 2500);
CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY, number INTEGER NOT NULL, at INTEGER NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS claims(n INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, category_id TEXT NOT NULL REFERENCES categories(id), date TEXT NOT NULL, merchant TEXT NOT NULL, amount INTEGER NOT NULL, distance REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', receipt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'submitted', decided_by TEXT, reason TEXT NOT NULL DEFAULT '', batch_id TEXT REFERENCES batches(id), created INTEGER NOT NULL);
`

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ledgerleaf', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3007), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Alder & Finch', currency: 'USD', mileage: '67' })
      for (const c of [['travel', 'Travel', 150000, 50000, 2500], ['meals', 'Meals', 60000, 7500, 2500], ['software', 'Software', 80000, 0, 0], ['mileage', 'Mileage', 40000, 0, 0]]) run('INSERT OR IGNORE INTO categories VALUES(?,?,?,?,?)', ...c)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'mileage'] })

  const CLAIM = `SELECT c.n number, c.user_id userId, u.name, u.email, c.category_id categoryId, k.name category, c.date, c.merchant, c.amount, c.distance, c.note, c.receipt<>'' hasReceipt, c.status, c.reason, c.batch_id batchId, d.name decidedBy, k.max_claim maxClaim, k.receipt_over receiptOver FROM claims c JOIN users u ON u.id=c.user_id JOIN categories k ON k.id=c.category_id LEFT JOIN users d ON d.id=c.decided_by`
  // What an approver should look at twice.
  const flags = (c) => [
    c.maxClaim && c.amount > c.maxClaim && 'over limit',
    c.categoryId !== 'mileage' && c.receiptOver && c.amount > c.receiptOver && !c.hasReceipt && 'no receipt',
    get('SELECT 1 FROM claims WHERE n<>? AND user_id=? AND amount=? AND date=? AND status<>\'rejected\'', c.number, c.userId, c.amount, c.date) && 'possible duplicate',
  ].filter(Boolean)
  const shape = (c) => ({ ...c, flags: flags(c) })
  const visible = (user) => (user.role === 'owner' ? all(`${CLAIM} ORDER BY c.date DESC, c.n DESC LIMIT 3000`) : all(`${CLAIM} WHERE c.user_id=? ORDER BY c.date DESC, c.n DESC`, user.id)).map(shape)
  const claim = (n, user) => { const c = get(`${CLAIM} WHERE c.n=?`, Number(n)); must(c && (user.role === 'owner' || c.userId === user.id), 'Claim not found', 404); return shape(c) }

  function submit(body, user) {
    must(!user.viaKey, 'A claim belongs to a person', 403)
    const k = get('SELECT * FROM categories WHERE id=?', String(body.categoryId))
    must(k, 'Choose a category')
    const date = day(body.date)
    must(date <= isoDay(now()), 'The date is in the future')
    let amount, distance = 0
    if (k.id === 'mileage') {
      distance = Number(body.distance)
      must(distance > 0 && distance <= 5000, 'Enter the distance')
      amount = Math.round(distance * Number(setting('mileage')))
    } else amount = int(body.amount, 'Amount', 1, 100_000_000)
    const receipt = String(body.receipt ?? '')
    must(!receipt || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(receipt), 'The receipt must be a picture')
    must(receipt.length <= 180_000, 'That picture is too large')
    const r = run('INSERT INTO claims(user_id,category_id,date,merchant,amount,distance,note,receipt,created) VALUES(?,?,?,?,?,?,?,?,?)', user.id, k.id, date, str(body.merchant, 'Paid to', 120), amount, distance, text(body.note, 500), receipt, now().getTime())
    emit('claim.submitted', { number: Number(r.lastInsertRowid), amount })
    return { number: Number(r.lastInsertRowid) }
  }

  function decide(n, { approve, reason }, user) {
    const c = claim(n, user)
    must(c.status === 'submitted', 'This claim has been decided', 409)
    must(c.userId !== user.id, 'Someone else has to approve your own claim', 403)
    const why = approve ? text(reason, 300) : str(reason, 'A reason', 300)
    // Breaking a rule is allowed only when the approver says why.
    must(!approve || !c.flags.length || why.trim(), `Say why you are approving: ${c.flags.join(', ')}`)
    run('UPDATE claims SET status=?, reason=?, decided_by=? WHERE n=?', approve ? 'approved' : 'rejected', why, user.viaKey ? null : user.id, c.number)
    notify(c.email, `Claim ${c.number} ${approve ? 'approved' : 'rejected'}`, why || 'It will be paid in the next run.')
    audit(user.name, `${approve ? 'approved' : 'rejected'} claim ${c.number}`)
    emit('claim.' + (approve ? 'approved' : 'rejected'), { number: c.number })
  }

  const payRun = (user) => tx(() => {
    const due = all("SELECT n, amount FROM claims WHERE status='approved'")
    must(due.length, 'Nothing is waiting to be paid', 409)
    const bid = id(), number = (get('SELECT MAX(number) m FROM batches').m ?? 0) + 1
    run('INSERT INTO batches VALUES(?,?,?,?)', bid, number, now().getTime(), user.name)
    run("UPDATE claims SET status='paid', batch_id=? WHERE status='approved'", bid)
    audit(user.name, `payment run ${number}`)
    emit('payrun.created', { number })
    return { id: bid, number, count: due.length, total: due.reduce((s, c) => s + c.amount, 0) }
  })

  const report = (month) => {
    const rows = all("SELECT category_id k, SUM(amount) total FROM claims WHERE status IN ('approved','paid') AND substr(date,1,7)=? GROUP BY category_id", month)
    const byPerson = all("SELECT u.name, SUM(c.amount) value FROM claims c JOIN users u ON u.id=c.user_id WHERE c.status IN ('approved','paid') AND substr(c.date,1,7)=? GROUP BY u.id ORDER BY value DESC", month)
    return { month, categories: all('SELECT * FROM categories ORDER BY name').map((k) => ({ id: k.id, name: k.name, budget: k.budget, spent: rows.find((r) => r.k === k.id)?.total ?? 0 })), byPerson,
      waiting: get("SELECT COALESCE(SUM(amount),0) n FROM claims WHERE status='submitted'").n, toPay: get("SELECT COALESCE(SUM(amount),0) n FROM claims WHERE status='approved'").n }
  }

  route('GET', '/api/claims', 'staff', ({ user }) => visible(user))
  route('POST', '/api/claims', 'staff', ({ body, user }) => submit(body, user))
  route('GET', '/api/claims/:n/receipt', 'staff', ({ params, user }) => { claim(params.n, user); return { receipt: get('SELECT receipt FROM claims WHERE n=?', Number(params.n)).receipt } })
  route('DELETE', '/api/claims/:n', 'staff', ({ params, user }) => { const c = claim(params.n, user); must(c.userId === user.id && ['submitted', 'rejected'].includes(c.status), 'Only your own undecided or rejected claims can be withdrawn', 409); run('DELETE FROM claims WHERE n=?', c.number) })
  route('POST', '/api/claims/:n/decide', 'owner', ({ params, body, user }) => decide(params.n, body, user))
  route('POST', '/api/payruns', 'owner', ({ user }) => payRun(user))
  route('GET', '/api/payruns', 'owner', () => all('SELECT b.number, b.at, b.who, COUNT(c.n) count, SUM(c.amount) total, b.id FROM batches b JOIN claims c ON c.batch_id=b.id GROUP BY b.id ORDER BY b.number DESC'))
  route('GET', '/api/categories', 'staff', () => all('SELECT id, name, budget, max_claim maxClaim, receipt_over receiptOver FROM categories ORDER BY name'))
  const catFields = (b) => [str(b.name, 'Name', 60), int(b.budget ?? 0, 'Budget', 0, 1e9), int(b.maxClaim ?? 0, 'Limit', 0, 1e9), int(b.receiptOver ?? 0, 'Receipt threshold', 0, 1e9)]
  route('POST', '/api/categories', 'owner', ({ body }) => { run('INSERT INTO categories VALUES(?,?,?,?,?)', id(), ...catFields(body)) })
  route('PATCH', '/api/categories/:id', 'owner', ({ params, body }) => { run('UPDATE categories SET name=?, budget=?, max_claim=?, receipt_over=? WHERE id=?', ...catFields(body), params.id) })
  route('GET', '/api/report', 'owner', ({ query }) => report(/^\d{4}-\d{2}$/.test(query.month) ? query.month : isoDay(now()).slice(0, 7)))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'claims_waiting', description: 'Claims awaiting a decision, with policy flags', inputSchema: object({}), run: () => all(`${CLAIM} WHERE c.status='submitted'`).map(shape) },
    { name: 'spend_report', description: 'Approved spend against budgets for a month (YYYY-MM)', inputSchema: object({ month: { type: 'string' } }), run: (a) => report(a.month || isoDay(now()).slice(0, 7)) },
    { name: 'decide_claim', description: 'Approve or reject a claim; give a reason to reject or to override a flag', inputSchema: object({ number: { type: 'integer' }, approve: { type: 'boolean' }, reason: { type: 'string' } }, ['number', 'approve']), run: (a, _, user) => { decide(a.number, a, user); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ledgerleaf is running: http://localhost:${await build().listen()}`)
