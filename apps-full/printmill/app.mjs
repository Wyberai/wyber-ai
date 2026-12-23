// Printmill: upload, proof, collect. The artwork file is checked for size and
// resolution from its own bytes, priced by quantity break, proofed to the
// customer, and nothing goes on the press without their approval.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, wide_mm INTEGER NOT NULL, high_mm INTEGER NOT NULL, breaks TEXT NOT NULL, days INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open', rush_fee INTEGER NOT NULL DEFAULT 1500);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, product TEXT NOT NULL, qty INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, note TEXT NOT NULL, rush INTEGER NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'checking', due TEXT, message TEXT NOT NULL DEFAULT '', approved_version INTEGER, at TEXT NOT NULL, paid TEXT);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), version INTEGER NOT NULL, type TEXT NOT NULL, px_w INTEGER NOT NULL, px_h INTEGER NOT NULL, dpi INTEGER NOT NULL, data TEXT NOT NULL, at TEXT NOT NULL);
`
// Read the pixel size from the file itself rather than trusting what is sent with it.
export function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { type: 'image/png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) return null
      const marker = buf[i + 1]
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'image/jpeg', h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
      i += 2 + buf.readUInt16BE(i + 2)
    }
  }
  return null
}
// Dots per inch at the print size, whichever way round the artwork is.
export const dpiFor = (w, h, mmW, mmH) => Math.floor(Math.min(Math.max(w, h) / (Math.max(mmW, mmH) / 25.4), Math.min(w, h) / (Math.min(mmW, mmH) / 25.4)))
export const parseBreaks = (s) => String(s).split(',').map((p) => p.split(':').map(Number)).filter(([q, price]) => Number.isInteger(q) && q > 0 && Number.isInteger(price) && price >= 0).sort((a, b) => a[0] - b[0])
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'printmill', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3150), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Printmill', currency: 'USD', minDpi: '150', goodDpi: '300' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM products').length) for (const [n, w, h, b, d] of [['Business cards', 90, 55, '100:2400, 250:3900, 500:5800', 3], ['A5 flyers', 148, 210, '100:3600, 500:8900, 1000:13500', 3], ['A3 poster', 297, 420, '1:900, 10:5500, 50:19500', 2], ['Stickers 50mm', 50, 50, '50:1900, 200:4900', 4]]) run('INSERT INTO products(id,name,wide_mm,high_mm,breaks,days) VALUES(?,?,?,?,?,?)', id(), n, w, h, b, d)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'minDpi', 'goodDpi'] })
  const today = () => isoDay(now())
  const addWorking = (d, n) => { let x = d; while (n > 0) { x = addDays(x, 1); if (![0, 6].includes(new Date(x + 'T12:00:00Z').getUTCDay())) n-- } return x }

  const products = () => all("SELECT * FROM products ORDER BY name").map((p) => ({ ...p, prices: parseBreaks(p.breaks).map(([qty, price]) => ({ qty, price })) }))
  const product = (pid) => { const p = products().find((x) => x.id === pid); must(p, 'Product not found', 404); return p }
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const latest = (jid) => get('SELECT version, type, px_w, px_h, dpi, at FROM files WHERE job=? ORDER BY version DESC', jid)

  const takeFile = (j, p, data) => { const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(data)); must(m, 'Upload a PNG or JPEG'); const buf = Buffer.from(m[2], 'base64'); must(buf.length <= 700_000, 'The file is too big: under 700 KB, or email it to us', 413); const size = imageSize(buf); must(size, 'That file could not be read as an image'); const dpi = dpiFor(size.w, size.h, p.wide_mm, p.high_mm); must(dpi >= Number(setting('minDpi')), `Too small to print well: ${dpi} dpi at this size, we need ${setting('minDpi')}`); const version = (latest(j)?.version ?? 0) + 1; run('INSERT INTO files VALUES(?,?,?,?,?,?,?,?,?)', id(), j, version, size.type, size.w, size.h, dpi, m[2], now().toISOString()); return { version, dpi, sharp: dpi >= Number(setting('goodDpi')) } }
  const place = (b) => tx(() => { const p = product(String(b.product)); must(p.state !== 'paused', 'We are not taking that just now', 409); const price = p.prices.find((x) => x.qty === Number(b.qty)); must(price, 'Choose a quantity from the list'); const rush = b.rush ? 1 : 0; must(p.state !== 'rush only' || rush, 'This is rush orders only at the moment', 409); const jid = id(), token = id() + id(), ref = 'PM' + String(get('SELECT COUNT(*) n FROM jobs').n + 2001), to = email(b.email); run('INSERT INTO jobs(id,token,ref,product,qty,name,email,note,rush,total,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', jid, token, ref, p.id, price.qty, str(b.name, 'Name', 60), to, text(b.note, 300), rush, price.price + (rush ? p.rush_fee : 0), today()); const file = takeFile(jid, p, b.file); notify(to, `${ref}: we have your file`, `We will send a proof. /?job=${token}`); emit('job.placed', { ref }); return { token, ref, ...file } })
  // A new upload always goes back to checking: an old approval does not carry over.
  const replace = (j, data) => tx(() => { must(['checking', 'proof sent', 'changes wanted'].includes(j.state), 'It is too late to change the file', 409); const f = takeFile(j.id, product(j.product), data); run("UPDATE jobs SET state='checking', approved_version=NULL WHERE id=?", j.id); return f })
  const proof = (jid, b, user) => tx(() => { const j = job(jid); must(['checking', 'changes wanted'].includes(j.state), `This job is ${j.state}`, 409); run("UPDATE jobs SET state='proof sent', message=? WHERE id=?", text(b.message, 300), j.id); notify(j.email, `${j.ref}: please check your proof`, `${b.message ?? ''} Approve it here: /?job=${j.token}`); audit(user.name, `${j.ref} proof sent`) })
  const answer = (j, b) => tx(() => { must(j.state === 'proof sent', 'There is no proof waiting', 409); if (b.answer === 'approve') { const p = product(j.product); const due = addWorking(today(), j.rush ? 1 : p.days); run("UPDATE jobs SET state='approved', approved_version=?, due=? WHERE id=?", latest(j.id).version, due, j.id); notify(j.email, `${j.ref}: approved, ready ${due}`, `/?job=${j.token}`); emit('job.approved', { ref: j.ref }) } else { must(b.answer === 'change', 'approve or change'); run("UPDATE jobs SET state='changes wanted', message=? WHERE id=?", str(b.message, 'What should change', 300), j.id) } })
  const NEXT = { approved: 'printing', printing: 'ready', ready: 'collected' }
  const advance = (jid, user) => tx(() => { const j = job(jid), to = NEXT[j.state]; must(to, 'The customer has to approve the proof first', 409); must(to !== 'collected' || j.paid, 'Take payment first', 409); run('UPDATE jobs SET state=? WHERE id=?', to, j.id); if (to === 'ready') notify(j.email, `${j.ref} is ready to collect`, `/?job=${j.token}`); audit(user.name, `${j.ref} ${to}`) })

  const jobRow = (j) => { const p = product(j.product); return { ...j, productName: p.name, size: `${p.wide_mm}×${p.high_mm} mm`, file: latest(j.id), late: !!j.due && j.due < today() && !['ready', 'collected', 'cancelled'].includes(j.state) } }
  route('GET', '/api/shop', 'staff', () => ({ today: today(), currency: setting('currency'), goodDpi: Number(setting('goodDpi')), products: products(), jobs: all("SELECT * FROM jobs WHERE state NOT IN ('collected','cancelled') OR at>=? ORDER BY state IN ('collected','cancelled'), rush DESC, due IS NULL, due, at", addDays(today(), -7)).map(({ token, ...j }) => jobRow({ ...j })) }))
  route('GET', '/api/jobs/:id/file', 'staff', ({ params }) => { const f = get('SELECT type, data FROM files WHERE job=? ORDER BY version DESC', params.id); must(f, 'No file', 404); return { src: `data:${f.type};base64,${f.data}` } })
  route('POST', '/api/jobs/:id/proof', 'staff', ({ params, body, user }) => proof(params.id, body, user))
  route('POST', '/api/jobs/:id/next', 'staff', ({ params, user }) => advance(params.id, user))
  route('POST', '/api/jobs/:id/paid', 'staff', ({ params, user }) => { const j = job(params.id); must(!j.paid && j.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE jobs SET paid=? WHERE id=?', today(), j.id); audit(user.name, `${j.ref} paid`) })
  route('POST', '/api/products', 'owner', ({ body }) => { must(['open', 'rush only', 'paused'].includes(body.state), 'open, rush only or paused'); must(parseBreaks(body.breaks).length, 'Prices as quantity:cents, separated by commas'); run('INSERT INTO products(id,name,wide_mm,high_mm,breaks,days,state,rush_fee) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET wide_mm=excluded.wide_mm, high_mm=excluded.high_mm, breaks=excluded.breaks, days=excluded.days, state=excluded.state, rush_fee=excluded.rush_fee', id(), str(body.name, 'Product', 60), int(body.wide_mm, 'Width', 10, 2000), int(body.high_mm, 'Height', 10, 2000), str(body.breaks, 'Prices', 200), int(body.days, 'Days', 1, 30), body.state, int(body.rush_fee ?? 1500, 'Rush fee', 0, 1e6)) })

  route('GET', '/api/public/products', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), minDpi: Number(setting('minDpi')), products: products().filter((p) => p.state !== 'paused').map(({ breaks, ...p }) => p) }))
  route('POST', '/api/public/job', 'anyone', ({ body, req }) => { limit('print:' + req.socket.remoteAddress, 10); return place(body) })
  const byToken = (t) => { const j = get('SELECT * FROM jobs WHERE token=?', t); must(j, 'Job not found', 404); return j }
  const view = (j) => { const r = jobRow(j); const f = get('SELECT type, data FROM files WHERE job=? ORDER BY version DESC', j.id); return { shop: setting('shop'), currency: setting('currency'), ref: j.ref, product: r.productName, size: r.size, qty: j.qty, total: j.total, state: j.state, due: j.due, message: j.message, paid: !!j.paid, dpi: r.file.dpi, version: r.file.version, src: `data:${f.type};base64,${f.data}` } }
  route('GET', '/api/public/job/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('job:' + req.socket.remoteAddress, 20); const j = byToken(params.token); if (body.action === 'file') replace(j, body.file); else if (body.action === 'cancel') { must(['checking', 'proof sent', 'changes wanted'].includes(j.state), 'It is already approved', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) } else answer(j, body); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'price', description: 'Products, sizes and quantity prices', inputSchema: object({}), run: () => products().filter((p) => p.state !== 'paused').map((p) => ({ name: p.name, size_mm: [p.wide_mm, p.high_mm], prices: p.prices, working_days: p.days, status: p.state })) },
    { name: 'press_queue', description: 'Jobs by state with due dates, without customer details', inputSchema: object({}), run: () => all("SELECT * FROM jobs WHERE state NOT IN ('collected','cancelled')").map((j) => ({ ref: j.ref, product: product(j.product).name, qty: j.qty, state: j.state, due: j.due, rush: !!j.rush })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Printmill is running: http://localhost:${await build().listen()}`)
