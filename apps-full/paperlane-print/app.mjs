// Paperlane Print: short runs without the minimums. An instant price, the file
// uploaded and checked by eye, a proof the customer approves before anything is
// printed, and a three working day promise.
import { fileURLToPath } from 'node:url'
import { dirname, join, extname } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, product TEXT NOT NULL, quantity INTEGER NOT NULL, stock TEXT NOT NULL, total INTEGER NOT NULL, filename TEXT, filetype TEXT, filedata TEXT, note TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'quote', due TEXT, paid TEXT, at TEXT NOT NULL);
`
// Price per item falls with quantity: a set-up charge plus a unit price.
export const PRODUCTS = { 'Business cards': [1200, 8], Leaflets: [1500, 12], Posters: [800, 180], Booklets: [2500, 140], Invitations: [1200, 55], Banners: [1500, 2800], 'Art prints': [600, 450], Stickers: [1000, 9] }
export const STOCKS = { Standard: 1, Heavy: 1.25, Recycled: 1.1 }
export const price = (product, quantity, stock) => { const [setup, unit] = PRODUCTS[product]; const break_ = quantity >= 500 ? 0.6 : quantity >= 100 ? 0.8 : 1; return Math.round((setup + quantity * unit * break_) * STOCKS[stock]) }
// Three working days, weekends not counted.
export const readyBy = (from, days = 3) => { let d = from, left = days; while (left > 0) { d = addDays(d, 1); if (![0, 6].includes(new Date(d + 'T12:00:00').getDay())) left-- } return d }
const TYPES = { '.pdf': ['application/pdf', '25504446'], '.png': ['image/png', '89504e47'], '.jpg': ['image/jpeg', 'ffd8ff'] }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'paperlane-print', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 8 * 1024 * 1024, port: options.port ?? Number(process.env.PORT || 3340), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { shop: 'Paperlane Print', currency: 'GBP' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency'] })
  const today = () => isoDay(now())
  const check = (b) => { must(Object.hasOwn(PRODUCTS, b.product), 'What would you like printed?'); must(Object.hasOwn(STOCKS, b.stock), 'Choose a paper'); const quantity = int(b.quantity, 'Quantity', 1, 20000); return { product: b.product, stock: b.stock, quantity, total: price(b.product, quantity, b.stock) } }
  // The file is checked by its first bytes, not by what it is called.
  const readFile = (b) => { const name = str(b.filename, 'File', 120).replace(/[^\w .()-]/g, '_'); const type = TYPES[extname(name).toLowerCase()]; must(type, 'Send a PDF, PNG or JPG'); must(typeof b.data === 'string' && /^[A-Za-z0-9+/]+=*$/.test(b.data), 'That file did not come through'); const bytes = Buffer.from(b.data, 'base64'); must(bytes.length <= 5 * 1024 * 1024, 'Up to 5 MB'); must(bytes.subarray(0, 4).toString('hex').startsWith(type[1]), 'That file is not what its name says'); return { name, type: type[0], data: b.data } }
  const order = (b) => tx(() => { const q = check(b); const token = id() + id(), mail = email(b.email), ref = 'P' + id().slice(0, 6).toUpperCase(); run('INSERT INTO orders(id,token,ref,name,email,product,quantity,stock,total,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, ref, str(b.name, 'Your name', 80), mail, q.product, q.quantity, q.stock, q.total, today()); notify(mail, `Price ${ref}`, `Upload your file here: /?order=${token}`); emit('order.started', { ref }); return { token } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const move = (oid, b, user) => tx(() => {
    const o = one(oid)
    if (b.what === 'proof') { must(o.state === 'checking', 'Nothing to check', 409); run("UPDATE orders SET state='proof', note=? WHERE id=?", str(b.note, 'What you checked', 500), o.id); notify(o.email, `Proof for ${o.ref}`, 'Please approve it before we print.') }
    else if (b.what === 'reject') { must(o.state === 'checking', 'Nothing to check', 409); run("UPDATE orders SET state='fix', note=?, filedata=NULL, filename=NULL WHERE id=?", str(b.note, 'What is wrong', 500), o.id); notify(o.email, `${o.ref} would print wrong`, 'See why on your order page and send a new file.') }
    else if (b.what === 'ready') { must(o.state === 'printing', 'Not being printed', 409); run("UPDATE orders SET state='ready' WHERE id=?", o.id); notify(o.email, `${o.ref} is ready`, 'Collect from the shop.') }
    else if (b.what === 'collected') { must(o.state === 'ready', 'Not ready', 409); must(o.paid, 'Take payment first', 409); run("UPDATE orders SET state='done', filedata=NULL WHERE id=?", o.id) }
    else { must(b.what === 'paid', 'Unknown action'); must(!o.paid && ['printing', 'ready'].includes(o.state), 'Nothing to take', 409); run('UPDATE orders SET paid=? WHERE id=?', today(), o.id) }
    audit(user.name, `${b.what} ${o.ref}`)
  })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, product: o.product, quantity: o.quantity, stock: o.stock, total: o.total, state: o.state, note: o.note, filename: o.filename, due: o.due })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), products: Object.keys(PRODUCTS), stocks: Object.keys(STOCKS) }))
  route('GET', '/api/public/price', 'anyone', ({ query, req }) => { limit('q:' + req.socket.remoteAddress, 120); return { ...check(query), currency: setting('currency') } })
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return order(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const o = own(params.token); tx(() => {
    if (body.what === 'file') { must(['quote', 'fix', 'checking'].includes(o.state), 'The file is already approved', 409); const f = readFile(body); run("UPDATE orders SET filename=?, filetype=?, filedata=?, state='checking' WHERE id=?", f.name, f.type, f.data, o.id); emit('file.received', { ref: o.ref }) }
    else { must(body.what === 'approve', 'Unknown action'); must(o.state === 'proof', 'Nothing to approve', 409); run("UPDATE orders SET state='printing', due=? WHERE id=?", readyBy(today()), o.id); emit('proof.approved', { ref: o.ref }) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/jobs', 'staff', () => ({ today: today(), currency: setting('currency'), jobs: all("SELECT id, ref, name, email, product, quantity, stock, total, filename, note, state, due, paid, at FROM orders WHERE state<>'done' ORDER BY COALESCE(due, at), ref") }))
  route('GET', '/api/jobs/:id/file', 'staff', ({ params }) => { const o = one(params.id); must(o.filedata, 'No file', 404); return { filename: o.filename, type: o.filetype, data: o.filedata } })
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'print_price', description: 'Price for a print run', inputSchema: object({ product: { type: 'string' }, quantity: { type: 'integer' }, stock: { type: 'string' } }, ['product', 'quantity', 'stock']), run: (a) => ({ ...check(a), currency: setting('currency') }) })
  tools.push({ name: 'print_queue', description: 'Jobs on the press with due dates. No customer details.', inputSchema: object({}), run: () => all("SELECT ref, product, quantity, stock, due FROM orders WHERE state='printing' ORDER BY due").map((j) => ({ ...j, late: j.due < today() })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Paperlane Print is running: http://localhost:${await build().listen()}`)
