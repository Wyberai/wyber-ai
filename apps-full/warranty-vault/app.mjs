// Warranty Vault: what you own and what you sold. Cover end dates with warnings,
// proof of purchase, claims against cover, and money recovered.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, serial TEXT NOT NULL, vendor TEXT NOT NULL, bought TEXT NOT NULL, months INTEGER NOT NULL, price INTEGER NOT NULL, receipt TEXT NOT NULL DEFAULT '', holder TEXT NOT NULL DEFAULT '', holder_email TEXT NOT NULL DEFAULT '', warned INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0, UNIQUE(serial, vendor));
CREATE TABLE IF NOT EXISTS claims(n INTEGER PRIMARY KEY AUTOINCREMENT, product_id TEXT NOT NULL REFERENCES products(id), fault TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'claimed', opened TEXT NOT NULL, in_cover INTEGER NOT NULL, reference TEXT NOT NULL DEFAULT '', recovered INTEGER NOT NULL DEFAULT 0, closed TEXT);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, claim INTEGER NOT NULL REFERENCES claims(n), note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
export const coverEnds = (bought, months) => { const d = new Date(bought + 'T12:00:00Z'); const dayOfMonth = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + months); if (d.getUTCDate() !== dayOfMonth) d.setUTCDate(0); return d.toISOString().slice(0, 10) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'warranty-vault', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3058), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { organisation: 'Our Business', currency: 'USD', warnDays: '45' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['organisation', 'currency', 'warnDays', 'alertEmail'] })
  const today = () => isoDay(now())

  const product = (p) => { const x = get('SELECT * FROM products WHERE id=?', String(p)); must(x, 'Product not found', 404); return x }
  const shape = (p) => { const ends = coverEnds(p.bought, p.months); const left = Math.round((new Date(ends) - new Date(today())) / 864e5); const open = get("SELECT n, stage FROM claims WHERE product_id=? AND stage<>'resolved'", p.id); return { ...p, ends, daysLeft: left, cover: left < 0 ? 'expired' : left <= Number(setting('warnDays')) ? 'ending' : 'covered', claim: open?.n ?? null, stage: open?.stage ?? 'registered' } }
  const products = () => all('SELECT * FROM products WHERE gone=0').map(shape).sort((a, b) => (a.daysLeft < 0) - (b.daysLeft < 0) || a.daysLeft - b.daysLeft)
  function register(b) {
    const bought = day(b.bought)
    must(bought <= today(), 'The purchase date is in the future')
    const serial = str(b.serial, 'Serial number', 80), vendor = str(b.vendor, 'Bought from', 120)
    must(!get('SELECT 1 FROM products WHERE serial=? AND vendor=?', serial, vendor), 'That serial number is already registered', 409)
    const link = text(b.receipt, 500)
    must(!link || /^https?:\/\//.test(link), 'The receipt link must start with http:// or https://')
    const pid = id(), token = id() + id()
    run('INSERT INTO products(id,token,name,serial,vendor,bought,months,price,receipt,holder,holder_email) VALUES(?,?,?,?,?,?,?,?,?,?,?)', pid, token, str(b.name, 'Product', 160), serial, vendor, bought, int(b.months, 'Months of cover', 1, 240), int(b.price ?? 0, 'Price', 0, 1e11), link, text(b.holder, 120), b.holderEmail ? email(b.holderEmail) : '')
    emit('product.registered', { serial })
    return { id: pid, token }
  }
  const noteOn = (n, note, who) => run('INSERT INTO notes VALUES(?,?,?,?,?)', id(), n, note, who, now().getTime())
  const claim = (pid, fault, who) => tx(() => {
    const p = shape(product(pid))
    must(!p.gone, 'This item has been written off', 409)
    must(!p.claim, `Claim ${p.claim} is already open`, 409)
    const words = str(fault, 'What is wrong', 2000)
    const n = Number(run('INSERT INTO claims(product_id,fault,opened,in_cover) VALUES(?,?,?,?)', p.id, words, today(), p.daysLeft >= 0 ? 1 : 0).lastInsertRowid)
    noteOn(n, 'Claim opened' + (p.daysLeft < 0 ? ' after cover ended' : ''), who)
    if (setting('alertEmail')) notify(setting('alertEmail'), `Claim ${n}: ${p.name}`, words)
    emit('claim.opened', { claim: n, serial: p.serial })
    return { number: n }
  })
  const claimOf = (n) => { const c = get('SELECT c.*, p.name, p.serial, p.vendor, p.holder, p.holder_email FROM claims c JOIN products p ON p.id=c.product_id WHERE n=?', Number(n)); must(c, 'Claim not found', 404); return { ...c, notes: all('SELECT note, who, at FROM notes WHERE claim=? ORDER BY at, rowid', c.n) } }
  const advance = (n, b, user) => tx(() => {
    const c = claimOf(n)
    must(c.stage !== 'resolved', 'This claim is resolved', 409)
    const stage = b.stage ?? c.stage
    must(['claimed', 'repairing', 'resolved'].includes(stage), 'Unknown stage')
    const note = str(b.note, 'What happened?', 1000)
    const recovered = b.recovered != null ? int(b.recovered, 'Value recovered', 0, 1e11) : c.recovered
    run('UPDATE claims SET stage=?, reference=?, recovered=?, closed=? WHERE n=?', stage, b.reference != null ? text(b.reference, 80) : c.reference, recovered, stage === 'resolved' ? today() : null, c.n)
    noteOn(c.n, note, user.name)
    if (stage !== c.stage && c.holder_email) notify(c.holder_email, `${c.name}: ${stage}`, note)
    audit(user.name, `claim ${c.n}: ${stage}`)
  })
  // Each item is mentioned once when its cover is about to end.
  const warn = () => tx(() => {
    const due = products().filter((p) => p.cover === 'ending' && !p.warned)
    const to = setting('alertEmail')
    must(to, 'Set an email for warnings in Settings', 409)
    if (due.length) notify(to, `${due.length} warranty(ies) ending soon`, due.map((p) => `${p.name} (${p.serial}) ends ${p.ends}`).join('\n'))
    for (const p of due) run('UPDATE products SET warned=1 WHERE id=?', p.id)
    return { sent: due.length }
  })
  const summary = () => ({ items: products().length, ending: products().filter((p) => p.cover === 'ending').length, covered: products().filter((p) => p.daysLeft >= 0).reduce((n, p) => n + p.price, 0), recovered: get('SELECT COALESCE(SUM(recovered),0) n FROM claims').n })

  route('GET', '/api/products', 'staff', () => ({ summary: summary(), products: products() }))
  route('POST', '/api/products', 'staff', ({ body }) => tx(() => ({ id: register(body).id })))
  route('POST', '/api/products/:id/writeoff', 'owner', ({ params, user }) => { const p = product(params.id); run('UPDATE products SET gone=1 WHERE id=?', p.id); audit(user.name, `wrote off ${p.serial}`) })
  route('POST', '/api/products/:id/claim', 'staff', ({ params, body, user }) => claim(params.id, body.fault, user.name))
  route('GET', '/api/claims', 'staff', () => all("SELECT n FROM claims ORDER BY stage='resolved', n DESC LIMIT 200").map((x) => claimOf(x.n)))
  route('POST', '/api/claims/:n', 'staff', ({ params, body, user }) => advance(params.n, body, user))
  route('POST', '/api/warn', 'staff', warn)

  // Customers register what they bought and follow their own item.
  route('GET', '/api/public/about', 'anyone', () => ({ organisation: setting('organisation') }))
  route('POST', '/api/public/register', 'anyone', ({ body, req }) => tx(() => { limit('register:' + req.socket.remoteAddress, 5); must(body.holder, 'Your name'); const to = email(body.holderEmail); const r = register({ ...body, vendor: setting('organisation'), price: 0 }); notify(to, 'Your warranty is registered', `See it any time: /?item=${r.token}`); return { ok: true } }))
  const byToken = (t) => { const p = get('SELECT * FROM products WHERE token=?', t); must(p, 'That link does not work', 404); return shape(p) }
  const view = (p) => ({ organisation: setting('organisation'), name: p.name, serial: p.serial, bought: p.bought, ends: p.ends, cover: p.cover, claims: all('SELECT n, fault, stage, opened FROM claims WHERE product_id=? ORDER BY n DESC', p.id) })
  route('GET', '/api/public/item/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/item/:token/claim', 'anyone', ({ params, body, req }) => { limit('claim:' + req.socket.remoteAddress, 5); const p = byToken(params.token); must(p.daysLeft >= 0, 'The cover has ended. Please contact us.', 409); claim(p.id, body.fault, p.holder || 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'products', description: 'Registered items with cover end date and days left', inputSchema: object({}), run: () => ({ summary: summary(), products: products().map(({ token, holder_email, ...p }) => p) }) },
    { name: 'open_claim', description: 'Open a claim for a product', inputSchema: object({ productId: s, fault: s }, ['productId', 'fault']), run: (a, _c, user) => claim(a.productId, a.fault, user.name) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Warranty Vault is running: http://localhost:${await build().listen()}`)
