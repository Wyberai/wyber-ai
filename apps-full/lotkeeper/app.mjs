// Lotkeeper: an auction or consignment house. Intake receipts, catalogue with
// reserves, bids, hammer and premiums, buyer invoices and consignor payouts.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS consignors(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, rate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lots(n INTEGER PRIMARY KEY AUTOINCREMENT, consignor_id TEXT NOT NULL REFERENCES consignors(id), sale_id TEXT REFERENCES sales(id), lot_no INTEGER, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', low INTEGER NOT NULL DEFAULT 0, high INTEGER NOT NULL DEFAULT 0, reserve INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'intake', hammer INTEGER, buyer TEXT NOT NULL DEFAULT '', buyer_paid INTEGER NOT NULL DEFAULT 0, paid_out INTEGER NOT NULL DEFAULT 0, received TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bids(id TEXT PRIMARY KEY, lot INTEGER NOT NULL REFERENCES lots(n), name TEXT NOT NULL, email TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lotkeeper', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3046), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { house: 'Wren & Vale Auctioneers', currency: 'USD', premium: '20', photo: '1000' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['house', 'currency', 'premium', 'photo'] })
  const today = () => isoDay(now())

  const lot = (n) => { const l = get('SELECT * FROM lots WHERE n=?', Number(n)); must(l, 'Lot not found', 404); return l }
  const sale = (s) => { const x = get('SELECT * FROM sales WHERE id=?', String(s)); must(x, 'Sale not found', 404); return x }
  const top = (n) => get('SELECT * FROM bids WHERE lot=? ORDER BY amount DESC, at LIMIT 1', n)
  const premium = (hammer) => Math.round(hammer * Number(setting('premium')) / 100)
  // What the seller receives: hammer less commission and the fixed lot charge.
  const net = (l, rate) => Math.max(0, l.hammer - Math.round(l.hammer * rate / 100) - Number(setting('photo')))
  const intake = (b) => tx(() => {
    const c = get('SELECT * FROM consignors WHERE id=?', String(b.consignorId))
    must(c, 'Choose a consignor')
    const r = run('INSERT INTO lots(consignor_id,title,description,received) VALUES(?,?,?,?)', c.id, str(b.title, 'Item', 200), text(b.description, 2000), today())
    notify(c.email, `We have received: ${b.title}`, `Receipt ${r.lastInsertRowid}. Your items: /?seller=${c.token}`)
    return { number: Number(r.lastInsertRowid) }
  })
  const catalogue = (n, b) => tx(() => {
    const l = lot(n)
    must(['intake', 'catalogued', 'unsold'].includes(l.stage), 'This lot has been sold', 409)
    const s = sale(b.saleId)
    must(!s.closed, 'That sale is closed', 409)
    const low = int(b.low, 'Low estimate', 0, 1e11), high = int(b.high, 'High estimate', 0, 1e11), reserve = int(b.reserve ?? 0, 'Reserve', 0, 1e11)
    must(high >= low, 'The high estimate is below the low one')
    must(reserve <= low, 'The reserve cannot exceed the low estimate')
    const no = l.sale_id === s.id && l.lot_no ? l.lot_no : get('SELECT COALESCE(MAX(lot_no),0)+1 n FROM lots WHERE sale_id=?', s.id).n
    if (l.sale_id !== s.id) run('DELETE FROM bids WHERE lot=?', l.n)
    run("UPDATE lots SET sale_id=?, lot_no=?, low=?, high=?, reserve=?, stage='catalogued', hammer=NULL WHERE n=?", s.id, no, low, high, reserve, l.n)
  })
  // Absentee bids go up in tenths of the current bid, and the reserve stays secret.
  const minimum = (l) => { const t = top(l.n); return t ? t.amount + Math.max(100, Math.round(t.amount / 1000) * 100) : Math.max(100, Math.round(l.low / 2 / 100) * 100) }
  const bid = (n, b) => tx(() => {
    const l = lot(n)
    must(l.stage === 'catalogued' && !sale(l.sale_id).closed && sale(l.sale_id).date >= today(), 'Bidding is closed on this lot', 409)
    const amount = int(b.amount, 'Bid', 100, 1e11)
    must(amount >= minimum(l), `Bid at least ${(minimum(l) / 100).toFixed(2)}`, 409)
    run('INSERT INTO bids VALUES(?,?,?,?,?,?)', id(), l.n, str(b.name, 'Name', 120), email(b.email), amount, now().getTime())
    emit('bid.placed', { lot: l.lot_no, amount })
  })
  const hammer = (n, b, user) => tx(() => {
    const l = lot(n)
    must(l.stage === 'catalogued', 'This lot is not up for sale', 409)
    must(sale(l.sale_id).date <= today(), 'The sale has not happened yet', 409)
    const price = b.hammer ? int(b.hammer, 'Hammer price', 0, 1e11) : 0
    const t = top(l.n)
    must(!price || !t || price >= t.amount, 'That is below a bid already on the book', 409)
    if (price && price >= l.reserve) {
      const buyer = str(b.buyer || (t && price === t.amount ? `${t.name} <${t.email}>` : ''), 'Buyer', 200)
      run("UPDATE lots SET stage='sold', hammer=?, buyer=? WHERE n=?", price, buyer, l.n)
      audit(user.name, `sold lot ${l.lot_no}`)
      emit('lot.sold', { lot: l.lot_no, hammer: price })
    } else run("UPDATE lots SET stage='unsold', hammer=NULL WHERE n=?", l.n)
  })
  const buyerPaid = (n, user) => tx(() => { const l = lot(n); must(l.stage === 'sold' && !l.buyer_paid, 'Nothing to receive', 409); run('UPDATE lots SET buyer_paid=1 WHERE n=?', l.n); audit(user.name, `buyer paid for lot ${l.lot_no}`) })
  // Sellers are paid only from money actually received.
  const payout = (cid, user) => tx(() => {
    const c = get('SELECT * FROM consignors WHERE id=?', String(cid))
    must(c, 'Consignor not found', 404)
    const due = all("SELECT * FROM lots WHERE consignor_id=? AND stage='sold' AND buyer_paid=1 AND paid_out=0", c.id)
    must(due.length, 'Nothing is due: buyers must pay first', 409)
    const total = due.reduce((s, l) => s + net(l, c.rate), 0)
    for (const l of due) run("UPDATE lots SET paid_out=1, stage='paid out' WHERE n=?", l.n)
    notify(c.email, `Payment of ${(total / 100).toFixed(2)}`, `For ${due.length} lot(s). Statement: /?seller=${c.token}`)
    audit(user.name, `paid out ${c.name}`)
    return { total, lots: due.length }
  })
  const shape = (l) => { const t = top(l.n); return { ...l, topBid: t ? { amount: t.amount, name: t.name } : null, bids: get('SELECT COUNT(*) n FROM bids WHERE lot=?', l.n).n, invoice: l.hammer != null ? l.hammer + premium(l.hammer) : null, seller: get('SELECT name FROM consignors WHERE id=?', l.consignor_id).name } }
  const lots = () => all('SELECT * FROM lots ORDER BY n DESC').map(shape)
  const statement = (c) => { const rows = all('SELECT * FROM lots WHERE consignor_id=? ORDER BY n DESC', c.id); return { name: c.name, rate: c.rate, lots: rows.map((l) => ({ number: l.n, title: l.title, stage: l.stage, hammer: l.hammer, net: l.hammer != null ? net(l, c.rate) : null, paidOut: !!l.paid_out })), due: rows.filter((l) => l.stage === 'sold' && l.buyer_paid && !l.paid_out).reduce((s, l) => s + net(l, c.rate), 0) } }

  route('GET', '/api/lots', 'staff', lots)
  route('POST', '/api/lots', 'staff', ({ body }) => intake(body))
  route('POST', '/api/lots/:n/catalogue', 'staff', ({ params, body }) => catalogue(params.n, body))
  route('POST', '/api/lots/:n/bid', 'staff', ({ params, body }) => bid(params.n, body))
  route('POST', '/api/lots/:n/hammer', 'staff', ({ params, body, user }) => hammer(params.n, body, user))
  route('POST', '/api/lots/:n/received', 'owner', ({ params, user }) => buyerPaid(params.n, user))
  route('GET', '/api/consignors', 'staff', () => all('SELECT id, name, email, rate, token FROM consignors ORDER BY name').map((c) => ({ id: c.id, name: c.name, email: c.email, rate: c.rate, token: c.token, ...statement(c) })))
  route('POST', '/api/consignors', 'staff', ({ body }) => { const cid = id(); run('INSERT INTO consignors VALUES(?,?,?,?,?)', cid, id() + id(), str(body.name, 'Name', 120), email(body.email), int(body.rate ?? 15, 'Commission %', 0, 60)); return { id: cid } })
  route('POST', '/api/consignors/:id/payout', 'owner', ({ params, user }) => payout(params.id, user))
  route('GET', '/api/sales', 'staff', () => all('SELECT * FROM sales ORDER BY date DESC').map((s) => ({ ...s, ...get("SELECT COUNT(*) lots, COALESCE(SUM(stage IN ('sold','paid out')),0) sold, COALESCE(SUM(hammer),0) hammer FROM lots WHERE sale_id=?", s.id) })))
  route('POST', '/api/sales', 'owner', ({ body }) => { const date = day(body.date); must(date >= today(), 'Choose a date from today'); run('INSERT INTO sales(id,title,date) VALUES(?,?,?)', id(), str(body.title, 'Title', 160), date) })
  route('POST', '/api/sales/:id/close', 'owner', ({ params }) => { const s = sale(params.id); must(!get("SELECT 1 FROM lots WHERE sale_id=? AND stage='catalogued'", s.id), 'Every lot needs a result first', 409); run('UPDATE sales SET closed=1 WHERE id=?', s.id) })

  route('GET', '/api/public/catalogue', 'anyone', () => ({ house: setting('house'), currency: setting('currency'), premium: Number(setting('premium')), sales: all('SELECT * FROM sales WHERE closed=0 AND date>=? ORDER BY date', today()).map((s) => ({ title: s.title, date: s.date, lots: all("SELECT * FROM lots WHERE sale_id=? AND stage='catalogued' ORDER BY lot_no", s.id).map((l) => ({ n: l.n, lot: l.lot_no, title: l.title, description: l.description, low: l.low, high: l.high, current: top(l.n)?.amount ?? null, minimum: minimum(l) })) })) }))
  route('POST', '/api/public/bid/:n', 'anyone', ({ params, body, req }) => { limit('bid:' + req.socket.remoteAddress, 20); bid(params.n, body); return { ok: true } })
  route('GET', '/api/public/seller/:token', 'anyone', ({ params }) => { const c = get('SELECT * FROM consignors WHERE token=?', params.token); must(c, 'That link does not work', 404); return { house: setting('house'), currency: setting('currency'), ...statement(c) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'lots', description: 'Lots with stage, estimates, top bid and hammer (cents)', inputSchema: object({}), run: () => lots().map(({ buyer, ...l }) => l) },
    { name: 'sales', description: 'Sales with lots sold and hammer total', inputSchema: object({}), run: () => all('SELECT * FROM sales ORDER BY date DESC') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lotkeeper is running: http://localhost:${await build().listen()}`)
