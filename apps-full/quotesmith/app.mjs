// Quotesmith: quotes for trades. A price book, versions that keep history, and a
// link where the customer picks options and accepts by typing their name.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'each', price INTEGER NOT NULL, cost INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS quotes(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, email TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', tax INTEGER NOT NULL DEFAULT 0, deposit INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', version INTEGER NOT NULL DEFAULT 1, expires TEXT, created INTEGER NOT NULL, sent INTEGER, viewed INTEGER, decided INTEGER, signed TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL DEFAULT 0, author TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, quote INTEGER NOT NULL REFERENCES quotes(n) ON DELETE CASCADE, position INTEGER NOT NULL, name TEXT NOT NULL, qty REAL NOT NULL, unit TEXT NOT NULL, price INTEGER NOT NULL, cost INTEGER NOT NULL, optional INTEGER NOT NULL DEFAULT 0, chosen INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS versions(quote INTEGER NOT NULL, version INTEGER NOT NULL, total INTEGER NOT NULL, lines TEXT NOT NULL, at INTEGER NOT NULL);
`

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'quotesmith', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3014), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { business: 'Ironbark Joinery', currency: 'USD', tax: '10', valid: '30', terms: 'Deposit on acceptance, balance on completion.' })
      if (process.env.SAMPLE === 'off') return
      for (const [i, name, unit, price, cost] of [[1, 'Labour', 'hour', 6500, 3200], [2, 'Oak worktop', 'metre', 14000, 8600], [3, 'Base unit', 'each', 22000, 13000], [4, 'Remove old kitchen', 'job', 38000, 18000], [5, 'Under-cabinet lighting', 'set', 18000, 7000]]) run('INSERT OR IGNORE INTO items VALUES(?,?,?,?,?)', 'i' + i, name, unit, price, cost)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['business', 'currency', 'tax', 'valid', 'terms'] })
  const today = () => isoDay(now())

  const quote = (n) => { const q = get('SELECT * FROM quotes WHERE n=?', Number(n)); must(q, 'Quote not found', 404); return q }
  const lines = (n) => all('SELECT id, name, qty, unit, price, cost, optional, chosen FROM lines WHERE quote=? ORDER BY position', n)
  // Unchosen options are not charged. Money stays in whole cents.
  function totals(q, list = lines(q.n)) {
    const net = list.filter((l) => !l.optional || l.chosen).reduce((s, l) => s + Math.round(l.qty * l.price), 0)
    const cost = list.filter((l) => !l.optional || l.chosen).reduce((s, l) => s + Math.round(l.qty * l.cost), 0)
    const tax = Math.round(net * q.tax / 100)
    return { net, tax, total: net + tax, depositDue: Math.round((net + tax) * q.deposit / 100), margin: net ? Math.round((net - cost) / net * 100) : 0 }
  }
  const status = (q) => (['sent', 'viewed'].includes(q.status) && q.expires < today() ? 'expired' : q.status)
  const full = (q) => ({ ...q, status: status(q), lines: lines(q.n), ...totals(q), history: all('SELECT version, total, at FROM versions WHERE quote=? ORDER BY version DESC', q.n) })
  const writeLines = (n, list) => {
    must(Array.isArray(list) && list.length && list.length <= 100, 'Add at least one line')
    run('DELETE FROM lines WHERE quote=?', n)
    list.forEach((l, i) => {
      const qty = Number(l.qty)
      must(qty > 0 && qty <= 100000, 'Quantity must be above zero')
      const optional = l.optional && l.optional !== 'false' ? 1 : 0
      run('INSERT INTO lines VALUES(?,?,?,?,?,?,?,?,?,?)', id(), n, i, str(l.name, 'Description', 200), qty, text(l.unit, 20) || 'each', int(l.price, 'Price', 0, 1e9), int(l.cost ?? 0, 'Cost', 0, 1e9), optional, optional ? 0 : 1)
    })
    run('UPDATE quotes SET total=? WHERE n=?', totals(quote(n)).total, n)
  }

  function save(n, body, user) {
    return tx(() => {
      const f = [str(body.customer, 'Customer', 120), email(body.email), str(body.title, 'Job', 160), text(body.note, 2000), int(body.tax ?? setting('tax'), 'Tax percent', 0, 50), int(body.deposit ?? 0, 'Deposit percent', 0, 100)]
      if (n) {
        const q = quote(n)
        must(q.status !== 'accepted', 'An accepted quote cannot be changed; copy it instead', 409)
        if (q.status !== 'draft') {
          // What the customer saw is kept, and they must be sent the new one.
          run('INSERT INTO versions VALUES(?,?,?,?,?)', q.n, q.version, q.total, JSON.stringify(lines(q.n)), now().getTime())
          run("UPDATE quotes SET version=version+1, status='draft', viewed=NULL, reason='' WHERE n=?", q.n)
        }
        run('UPDATE quotes SET customer=?,email=?,title=?,note=?,tax=?,deposit=? WHERE n=?', ...f, q.n)
        writeLines(q.n, body.lines)
        return { number: q.n }
      }
      const r = run('INSERT INTO quotes(customer,email,title,note,tax,deposit,token,created,author) VALUES(?,?,?,?,?,?,?,?,?)', ...f, id() + id(), now().getTime(), user.name)
      const number = Number(r.lastInsertRowid)
      writeLines(number, body.lines)
      return { number }
    })
  }
  function send(n, user) {
    const q = quote(n)
    must(q.status !== 'accepted', 'Already accepted', 409)
    const expires = addDays(today(), Number(setting('valid')))
    run("UPDATE quotes SET status='sent', sent=?, expires=? WHERE n=?", now().getTime(), expires, q.n)
    notify(q.email, `Your quote from ${setting('business')}: ${q.title}`, `View and accept by ${expires}: /?quote=${q.token}`)
    audit(user.name, `sent quote ${q.n} v${q.version}`)
    emit('quote.sent', { number: q.n })
  }

  const list = () => all('SELECT * FROM quotes ORDER BY n DESC LIMIT 2000').map((q) => ({ number: q.n, customer: q.customer, title: q.title, status: status(q), version: q.version, total: q.total, expires: q.expires, viewed: q.viewed }))
  const report = () => {
    const rows = list()
    const decided = rows.filter((q) => ['accepted', 'declined'].includes(q.status))
    const sum = (s) => rows.filter((q) => s.includes(q.status)).reduce((n, q) => n + q.total, 0)
    return { waiting: sum(['sent', 'viewed']), won: sum(['accepted']), rate: decided.length ? Math.round(decided.filter((q) => q.status === 'accepted').length / decided.length * 100) : null,
      reasons: all("SELECT reason name, COUNT(*) value FROM quotes WHERE status='declined' GROUP BY reason ORDER BY value DESC"), chase: rows.filter((q) => ['sent', 'viewed'].includes(q.status)) }
  }

  route('GET', '/api/quotes', 'staff', list)
  route('GET', '/api/quotes/:n', 'staff', ({ params }) => full(quote(params.n)))
  route('POST', '/api/quotes', 'staff', ({ body, user }) => save(null, body, user))
  route('PATCH', '/api/quotes/:n', 'staff', ({ params, body, user }) => save(Number(params.n), body, user))
  route('POST', '/api/quotes/:n/send', 'staff', ({ params, user }) => send(params.n, user))
  route('DELETE', '/api/quotes/:n', 'owner', ({ params }) => { const q = quote(params.n); must(q.status === 'draft' && q.version === 1, 'Only a quote never sent can be deleted', 409); run('DELETE FROM quotes WHERE n=?', q.n) })
  route('GET', '/api/items', 'staff', () => all('SELECT * FROM items ORDER BY name'))
  route('POST', '/api/items', 'owner', ({ body }) => { run('INSERT INTO items VALUES(?,?,?,?,?)', id(), str(body.name, 'Name', 160), text(body.unit, 20) || 'each', int(body.price, 'Price', 0, 1e9), int(body.cost ?? 0, 'Cost', 0, 1e9)) })
  route('DELETE', '/api/items/:id', 'owner', ({ params }) => { run('DELETE FROM items WHERE id=?', params.id) })
  route('GET', '/api/report', 'owner', report)

  const byToken = (t) => { const q = get('SELECT * FROM quotes WHERE token=?', t); must(q && q.status !== 'draft', 'This quote is not available', 404); return q }
  // The customer never sees cost or margin.
  const view = (q) => ({ business: setting('business'), currency: setting('currency'), terms: setting('terms'), number: q.n, version: q.version, customer: q.customer, title: q.title, note: q.note, taxRate: q.tax, deposit: q.deposit, status: status(q), expires: q.expires, signed: q.signed,
    lines: lines(q.n).map(({ cost, ...l }) => l), ...(({ margin, ...t }) => t)(totals(q)) })
  route('GET', '/api/public/quote/:token', 'anyone', ({ params }) => {
    const q = byToken(params.token)
    if (q.status === 'sent') { run("UPDATE quotes SET status='viewed', viewed=? WHERE n=?", now().getTime(), q.n); emit('quote.viewed', { number: q.n }) }
    return view(quote(q.n))
  })
  route('POST', '/api/public/quote/:token', 'anyone', ({ params, body, req }) => tx(() => {
    limit('quote:' + req.socket.remoteAddress, 20)
    const q = byToken(params.token)
    must(['sent', 'viewed'].includes(status(q)), 'This quote can no longer be answered', 409)
    must(body.version === q.version, 'This quote has changed; reload the page', 409)
    if (body.accept) {
      const signed = str(body.signed, 'Your name', 120)
      const chosen = new Set(Array.isArray(body.options) ? body.options : [])
      run('UPDATE lines SET chosen=0 WHERE quote=? AND optional=1', q.n)
      for (const lid of chosen) run('UPDATE lines SET chosen=1 WHERE id=? AND quote=? AND optional=1', String(lid), q.n)
      run("UPDATE quotes SET status='accepted', signed=?, decided=?, total=? WHERE n=?", signed, now().getTime(), totals(q).total, q.n)
      emit('quote.accepted', { number: q.n, total: totals(q).total })
    } else {
      run("UPDATE quotes SET status='declined', reason=?, decided=? WHERE n=?", text(body.reason, 200) || 'No reason given', now().getTime(), q.n)
      emit('quote.declined', { number: q.n })
    }
    return view(quote(q.n))
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'list_quotes', description: 'Quotes with status and total in cents', inputSchema: object({}), run: () => list() },
    { name: 'price_book', description: 'Saved items with prices', inputSchema: object({}), run: () => all('SELECT * FROM items') },
    { name: 'draft_quote', description: 'Create a draft quote; lines have name, qty, price (cents), optional', inputSchema: object({ customer: s, email: s, title: s, deposit: i, lines: { type: 'array', items: { type: 'object' } } }, ['customer', 'email', 'title', 'lines']), run: (a, _, user) => save(null, a, user) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Quotesmith is running: http://localhost:${await build().listen()}`)
