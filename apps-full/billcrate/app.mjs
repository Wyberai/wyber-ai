// Billcrate: invoicing and expenses for a small business. Money is whole cents,
// totals are worked out here, and a sent invoice cannot be edited.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, number TEXT UNIQUE, client_id TEXT NOT NULL REFERENCES clients(id), issued TEXT, due TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
  discount INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', subtotal INTEGER NOT NULL, tax INTEGER NOT NULL, total INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, repeat_days INTEGER NOT NULL DEFAULT 0, next_on TEXT, reminded TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lines(invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE, position INTEGER NOT NULL, description TEXT NOT NULL, quantity REAL NOT NULL, price INTEGER NOT NULL, tax_rate REAL NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id), amount INTEGER NOT NULL, method TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS expenses(id TEXT PRIMARY KEY, date TEXT NOT NULL, supplier TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
`

// Discount is spread across lines before tax, so tax is charged on what is owed.
export function totals(lines, discountPercent) {
  let subtotal = 0, tax = 0
  for (const l of lines) {
    const amount = Math.round(l.quantity * l.price)
    subtotal += amount
    tax += Math.round((amount * (1 - discountPercent / 100) * l.tax_rate) / 100)
  }
  const discount = Math.round((subtotal * discountPercent) / 100)
  return { subtotal, discountAmount: discount, tax, total: subtotal - discount + tax }
}

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'billcrate', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3002), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { business: 'Northfield Joinery', currency: 'USD', address: '12 Mill Lane', pay_to: 'Bank transfer to the account on file', prefix: 'INV-', next_number: 1001, terms_days: 14, tax_rate: 10 })
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO clients(id,name,email) VALUES('c1','Harper & Sons','accounts@harper.example.test'),('c2','Lakeside Cafe','owner@lakeside.example.test')")
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['business', 'currency', 'address', 'pay_to', 'prefix', 'terms_days', 'tax_rate'] })
  const today = () => isoDay(now())
  const fmt = (c) => new Intl.NumberFormat('en-US', { style: 'currency', currency: setting('currency') }).format(c / 100)

  const LIST = `SELECT i.id, i.number, i.token, i.client_id clientId, c.name client, i.issued, i.due, i.status, i.discount, i.notes, i.subtotal, i.tax, i.total, i.paid, i.repeat_days repeatDays, i.next_on nextOn FROM invoices i JOIN clients c ON c.id=i.client_id`
  const shape = (i) => i && { ...i, balance: i.status === 'void' ? 0 : i.total - i.paid, overdue: ['sent', 'part_paid'].includes(i.status) && i.due < today() }
  const invoice = (iid) => {
    const i = shape(get(`${LIST} WHERE i.id=?`, iid))
    must(i, 'Invoice not found', 404)
    return { ...i, lines: all('SELECT description, quantity, price, tax_rate taxRate FROM lines WHERE invoice_id=? ORDER BY position', iid), payments: all('SELECT id, amount, method, date, note FROM payments WHERE invoice_id=? ORDER BY date', iid) }
  }

  function cleanLines(list) {
    must(Array.isArray(list) && list.length && list.length <= 100, 'Add between 1 and 100 lines')
    return list.map((l) => {
      const quantity = Number(l.quantity), rate = Number(l.taxRate ?? setting('tax_rate'))
      must(quantity > 0 && quantity <= 1_000_000, 'Quantity must be more than zero')
      must(rate >= 0 && rate <= 100, 'Tax rate is a percentage')
      return { description: str(l.description, 'Description', 300), quantity, price: int(l.price, 'Price', 0, 100_000_000_000), tax_rate: rate }
    })
  }

  function save(iid, body) {
    const lines = cleanLines(body.lines)
    const discount = int(body.discount ?? 0, 'Discount', 0, 100)
    const t = totals(lines, discount)
    must(get('SELECT 1 FROM clients WHERE id=? AND archived=0', String(body.clientId)), 'Choose a client')
    const due = body.due ? day(body.due) : addDays(today(), Number(setting('terms_days')))
    const repeat = int(body.repeatDays ?? 0, 'Repeat', 0, 366)
    const exists = get('SELECT status FROM invoices WHERE id=?', iid)
    must(!exists || exists.status === 'draft', 'A sent invoice cannot be edited. Void it and make a new one.', 409)
    if (exists) run('UPDATE invoices SET client_id=?, due=?, discount=?, notes=?, subtotal=?, tax=?, total=?, repeat_days=? WHERE id=?', body.clientId, due, discount, text(body.notes, 1000), t.subtotal, t.tax, t.total, repeat, iid)
    else run('INSERT INTO invoices(id,token,client_id,due,discount,notes,subtotal,tax,total,repeat_days,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', iid, id() + id(), body.clientId, due, discount, text(body.notes, 1000), t.subtotal, t.tax, t.total, repeat, now().getTime())
    run('DELETE FROM lines WHERE invoice_id=?', iid)
    lines.forEach((l, n) => run('INSERT INTO lines VALUES(?,?,?,?,?,?)', iid, n, l.description, l.quantity, l.price, l.tax_rate))
    return iid
  }

  // The number is given out only when an invoice is sent, so there are no gaps.
  function send(iid, who) {
    tx(() => {
      const i = get('SELECT * FROM invoices WHERE id=?', iid)
      must(i, 'Invoice not found', 404)
      must(i.status === 'draft', 'Only a draft can be sent', 409)
      must(i.total > 0, 'The total must be more than zero', 409)
      const n = Number(setting('next_number'))
      run("UPDATE settings SET value=? WHERE key='next_number'", String(n + 1))
      const gap = Math.max(0, Math.round((new Date(i.due) - new Date(isoDay(new Date(i.created)))) / 864e5))
      run("UPDATE invoices SET status='sent', number=?, issued=?, due=?, next_on=? WHERE id=?", setting('prefix') + n, today(), i.due < today() ? addDays(today(), gap) : i.due, i.repeat_days ? addDays(today(), i.repeat_days) : null, iid)
    })
    const i = invoice(iid)
    const client = get('SELECT * FROM clients WHERE id=?', i.clientId)
    notify(client.email, `Invoice ${i.number} from ${setting('business')}`, `${client.name}, ${fmt(i.total)} is due on ${i.due}. View it: /?invoice=${i.token}`)
    audit(who, `sent ${i.number} for ${fmt(i.total)}`)
    emit('invoice.sent', { id: i.id, number: i.number, total: i.total })
    return i
  }

  function pay(iid, body, who) {
    tx(() => {
      const i = get('SELECT * FROM invoices WHERE id=?', iid)
      must(i, 'Invoice not found', 404)
      must(['sent', 'part_paid'].includes(i.status), 'This invoice is not awaiting payment', 409)
      const amount = int(body.amount, 'Amount', 1, 100_000_000_000)
      must(amount <= i.total - i.paid, 'That is more than the balance')
      run('INSERT INTO payments VALUES(?,?,?,?,?,?)', id(), iid, amount, text(body.method, 40) || 'Bank transfer', body.date ? day(body.date) : today(), text(body.note, 200))
      run('UPDATE invoices SET paid=paid+?, status=? WHERE id=?', amount, i.paid + amount === i.total ? 'paid' : 'part_paid', iid)
    })
    const i = invoice(iid)
    audit(who, `recorded a payment on ${i.number}`)
    emit(i.status === 'paid' ? 'invoice.paid' : 'invoice.part_paid', { id: i.id, number: i.number, balance: i.balance })
    return i
  }

  // Run daily: raise repeats that have fallen due and chase late invoices weekly.
  function daily() {
    let raised = 0, chased = 0
    for (const r of all("SELECT * FROM invoices WHERE next_on IS NOT NULL AND next_on<=? AND status<>'void'", today())) {
      const lines = all('SELECT description, quantity, price, tax_rate taxRate FROM lines WHERE invoice_id=? ORDER BY position', r.id)
      const copy = tx(() => {
        const c = save(id(), { clientId: r.client_id, lines, discount: r.discount, notes: r.notes, repeatDays: r.repeat_days })
        run('UPDATE invoices SET next_on=NULL, repeat_days=0 WHERE id=?', r.id)
        return c
      })
      send(copy, 'repeat schedule')
      raised++
    }
    const weekAgo = addDays(today(), -7)
    for (const i of all(`${LIST} WHERE i.status IN ('sent','part_paid') AND i.due<? AND (i.reminded IS NULL OR i.reminded<=?)`, today(), weekAgo)) {
      const c = get('SELECT * FROM clients WHERE id=?', i.clientId)
      notify(c.email, `Overdue: invoice ${i.number}`, `${c.name}, ${fmt(i.total - i.paid)} was due on ${i.due}. View it: /?invoice=${i.token}`)
      run('UPDATE invoices SET reminded=? WHERE id=?', today(), i.id)
      chased++
    }
    return { raised, chased }
  }

  function report() {
    const open = all(`${LIST} WHERE i.status IN ('sent','part_paid')`)
    const age = (i) => { const late = Math.round((new Date(today()) - new Date(i.due)) / 864e5); return late <= 0 ? 'Not due yet' : late <= 30 ? '1–30 days late' : late <= 60 ? '31–60 days late' : 'Over 60 days late' }
    const aging = ['Not due yet', '1–30 days late', '31–60 days late', 'Over 60 days late'].map((name) => ({ name, value: open.filter((i) => age(i) === name).reduce((n, i) => n + i.total - i.paid, 0) }))
    const month = (table, column, value) => Object.fromEntries(all(`SELECT substr(${column},1,7) m, SUM(${value}) v FROM ${table} GROUP BY m`).map((r) => [r.m, r.v]))
    const income = month('payments', 'date', 'amount'), spend = month('expenses', 'date', 'amount')
    return {
      outstanding: open.reduce((n, i) => n + i.total - i.paid, 0), overdue: open.filter((i) => i.due < today()).reduce((n, i) => n + i.total - i.paid, 0),
      received: get('SELECT COALESCE(SUM(amount),0) v FROM payments').v, spent: get('SELECT COALESCE(SUM(amount),0) v FROM expenses').v,
      taxBilled: get("SELECT COALESCE(SUM(tax),0) v FROM invoices WHERE status IN ('sent','part_paid','paid')").v, aging,
      months: [...new Set([...Object.keys(income), ...Object.keys(spend)])].sort().slice(-12).map((m) => ({ month: m, received: income[m] ?? 0, spent: spend[m] ?? 0 })),
      spendByCategory: all('SELECT category name, SUM(amount) value FROM expenses GROUP BY category ORDER BY value DESC'),
    }
  }

  route('GET', '/api/clients', 'staff', () => all(`SELECT c.*, COALESCE(SUM(CASE WHEN i.status IN ('sent','part_paid') THEN i.total-i.paid END),0) owing FROM clients c LEFT JOIN invoices i ON i.client_id=c.id WHERE c.archived=0 GROUP BY c.id ORDER BY c.name`))
  const clientFields = (b) => [str(b.name, 'Name', 120), email(b.email), text(b.address, 400)]
  route('POST', '/api/clients', 'staff', ({ body }) => { const cid = id(); run('INSERT INTO clients(id,name,email,address) VALUES(?,?,?,?)', cid, ...clientFields(body)); return { id: cid } })
  route('PATCH', '/api/clients/:id', 'staff', ({ params, body }) => { run('UPDATE clients SET name=?, email=?, address=? WHERE id=?', ...clientFields(body), params.id) })
  route('DELETE', '/api/clients/:id', 'owner', ({ params }) => { run('UPDATE clients SET archived=1 WHERE id=?', params.id) })

  route('GET', '/api/invoices', 'staff', () => all(`${LIST} ORDER BY i.created DESC LIMIT 1000`).map(shape))
  route('POST', '/api/invoices', 'staff', ({ body }) => ({ id: tx(() => save(id(), body)) }))
  route('GET', '/api/invoices/:id', 'staff', ({ params }) => invoice(params.id))
  route('PUT', '/api/invoices/:id', 'staff', ({ params, body }) => { invoice(params.id); return { id: tx(() => save(params.id, body)) } })
  route('DELETE', '/api/invoices/:id', 'staff', ({ params }) => { must(invoice(params.id).status === 'draft', 'Only drafts can be deleted', 409); run('DELETE FROM invoices WHERE id=?', params.id) })
  route('POST', '/api/invoices/:id/send', 'staff', ({ params, user }) => send(params.id, user.name))
  route('POST', '/api/invoices/:id/payments', 'staff', ({ params, body, user }) => pay(params.id, body, user.name))
  route('POST', '/api/invoices/:id/void', 'owner', ({ params, user }) => {
    const i = invoice(params.id)
    must(['sent', 'part_paid'].includes(i.status) && !i.paid, 'Only a sent invoice with no payments can be voided', 409)
    run("UPDATE invoices SET status='void', next_on=NULL WHERE id=?", i.id)
    audit(user.name, `voided ${i.number}`)
  })

  route('GET', '/api/expenses', 'staff', () => all('SELECT * FROM expenses ORDER BY date DESC LIMIT 1000'))
  route('POST', '/api/expenses', 'staff', ({ body }) => { run('INSERT INTO expenses VALUES(?,?,?,?,?,?)', id(), body.date ? day(body.date) : today(), str(body.supplier, 'Supplier', 120), text(body.category, 60) || 'Other', int(body.amount, 'Amount', 1, 100_000_000_000), text(body.note, 200)) })
  route('DELETE', '/api/expenses/:id', 'owner', ({ params }) => { run('DELETE FROM expenses WHERE id=?', params.id) })
  route('GET', '/api/report', 'owner', report)
  route('POST', '/api/daily', 'owner', daily)

  // What the client sees. The long token is the only key to it.
  route('GET', '/api/public/invoice/:token', 'anyone', ({ params, req }) => {
    limit('view:' + req.socket.remoteAddress, 60)
    const row = get("SELECT id FROM invoices WHERE token=? AND status<>'draft'", params.token)
    must(row, 'No invoice matches that link', 404)
    const i = invoice(row.id)
    const c = get('SELECT name, address FROM clients WHERE id=?', i.clientId)
    return { number: i.number, issued: i.issued, due: i.due, status: i.status, lines: i.lines, discount: i.discount, subtotal: i.subtotal, tax: i.tax, total: i.total, paid: i.paid, balance: i.balance, notes: i.notes, client: c,
      from: { business: setting('business'), address: setting('address'), payTo: setting('pay_to') }, currency: setting('currency') }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'list_invoices', description: 'Invoices with balances in cents', inputSchema: object({}), run: () => all(`${LIST} ORDER BY i.created DESC LIMIT 200`).map(shape) },
    { name: 'draft_invoice', description: 'Create a draft. lines: description, quantity, price in cents, taxRate', inputSchema: object({ clientId: s, lines: { type: 'array' } }, ['clientId', 'lines']), run: (a) => ({ id: tx(() => save(id(), a)) }) },
    { name: 'send_invoice', description: 'Number and send a draft', inputSchema: object({ id: s }, ['id']), run: (a, _, user) => send(a.id, user.name) },
    { name: 'record_payment', description: 'Record money received, in cents', inputSchema: object({ id: s, amount: { type: 'integer' } }, ['id', 'amount']), run: (a, _, user) => pay(a.id, a, user.name) },
    { name: 'money_report', description: 'Outstanding, overdue, received and spent', inputSchema: object({}), run: () => report() },
  )
  return { ...app, daily }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = build()
  const port = await app.listen()
  app.daily()
  setInterval(app.daily, 36e5).unref()
  console.log(`Billcrate is running: http://localhost:${port}`)
}
