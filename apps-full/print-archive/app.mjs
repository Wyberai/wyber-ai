// Print Archive: old town photographs, printed to size. A searchable catalogue
// with place and year, the largest size each scan can honestly print at,
// restoration that takes a photo out of sale for a while, orders, licences for
// reuse, and people adding what they know about a picture.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, no TEXT UNIQUE NOT NULL, title TEXT NOT NULL, place TEXT NOT NULL, year INTEGER NOT NULL, credit TEXT NOT NULL, rights TEXT NOT NULL, px_w INTEGER NOT NULL, px_h INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'available', tone INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sizes(name TEXT PRIMARY KEY, w_mm INTEGER NOT NULL, h_mm INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, photo TEXT NOT NULL, size TEXT NOT NULL, qty INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS memories(id TEXT PRIMARY KEY, photo TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, story TEXT NOT NULL, shown INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS licences(id TEXT PRIMARY KEY, photo TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, use_ TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', fee INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
`
// Sharp enough to sell: at least 150 pixels for every inch of paper, either way up.
export const prints = (p, s) => { const long = Math.max(p.px_w, p.px_h), short = Math.min(p.px_w, p.px_h); return (long / Math.max(s.w_mm, s.h_mm)) * 25.4 >= 150 && (short / Math.min(s.w_mm, s.h_mm)) * 25.4 >= 150 }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'print-archive', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3199), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { archive: 'Print Archive', currency: 'USD', postage: '600' })
      if (!all('SELECT 1 FROM sizes').length) for (const [n, w, h_, p] of [['A4', 210, 297, 1800], ['A3', 297, 420, 2800], ['A2', 420, 594, 4500]]) run('INSERT INTO sizes VALUES(?,?,?,?)', n, w, h_, p)
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM photos').length) { let n = 0; for (const [t, p, y, c, r, w, h2] of [['The corn exchange on market day', 'Market Square', 1907, 'A. Penrose collection', 'Public domain', 4800, 3200], ['Flood at the lower bridge', 'Riverside', 1929, 'Town library', 'Public domain', 3000, 2100], ['Tram terminus in snow', 'North Road', 1951, 'R. Ilves estate', 'By permission', 2200, 1600], ['Bakery staff at the door', 'Fore Street', 1963, 'Given by the family', 'By permission', 5200, 3900]]) run('INSERT INTO photos(id,no,title,place,year,credit,rights,px_w,px_h,tone) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), 'PA' + (1001 + n), t, p, y, c, r, w, h2, n++) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['archive', 'currency', 'postage'] })
  const today = () => isoDay(now())
  const photo = (pid) => { const p = get('SELECT * FROM photos WHERE id=?', String(pid)); must(p, 'Photograph not found', 404); return p }
  const sizes = () => all('SELECT * FROM sizes ORDER BY price')
  const card = (p) => ({ id: p.id, no: p.no, title: p.title, place: p.place, year: p.year, credit: p.credit, rights: p.rights, stage: p.state, tone: p.tone, sizes: p.state === 'available' ? sizes().filter((s) => prints(p, s)).map((s) => ({ name: s.name, price: s.price })) : [], memories: all('SELECT name, story FROM memories WHERE photo=? AND shown=1', p.id) })
  const search = ({ q, place, from, to } = {}) => { const term = String(q ?? '').toLowerCase(); return all("SELECT * FROM photos WHERE state<>'withdrawn' ORDER BY year").filter((p) => (!term || (p.title + ' ' + p.place + ' ' + p.year).toLowerCase().includes(term)) && (!place || p.place === place) && (!from || p.year >= Number(from)) && (!to || p.year <= Number(to))).map(card) }

  const order = (b) => tx(() => { const p = photo(b.photo); must(p.state === 'available', 'That print is not available just now', 409); const s = get('SELECT * FROM sizes WHERE name=?', String(b.size)); must(s && prints(p, s), 'The scan is not sharp enough for that size', 409); const qty = int(b.qty || 1, 'Copies', 1, 20), to = email(b.email); const ref = 'PR' + (101 + get('SELECT COUNT(*) n FROM orders').n), token = id() + id(), total = s.price * qty + Number(setting('postage')); run('INSERT INTO orders(id,token,ref,photo,size,qty,name,email,address,total) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, ref, p.id, s.name, qty, str(b.name, 'Name', 60), to, str(b.address, 'Address', 300), total); notify(to, `${ref}: your print order`, `/?order=${token}`); emit('print.ordered', { ref, no: p.no }); return { token, ref, total } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const step = (oid, name, user) => tx(() => { const o = one(oid); if (name === 'paid') { must(!o.paid && o.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE orders SET paid=1 WHERE id=?', o.id) } else if (name === 'printed') { must(o.state === 'ordered' && o.paid, 'Take payment first', 409); run("UPDATE orders SET state='printed' WHERE id=?", o.id) } else if (name === 'posted') { must(o.state === 'printed', 'Print it first', 409); run("UPDATE orders SET state='posted' WHERE id=?", o.id); notify(o.email, `${o.ref} is in the post`, 'Keep it out of direct sun.') } else { must(name === 'cancel' && o.state === 'ordered', 'Cannot cancel', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) } audit(user.name, `${o.ref} ${name}`) })
  const add = (b) => { const no = 'PA' + (1001 + get('SELECT COUNT(*) n FROM photos').n); run('INSERT INTO photos(id,no,title,place,year,credit,rights,px_w,px_h,tone) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), no, str(b.title, 'Title', 120), str(b.place, 'Place', 60), int(b.year, 'Year', 1820, 2100), str(b.credit, 'Credit', 120), str(b.rights, 'Rights', 60), int(b.px_w, 'Scan width, pixels', 100, 100000), int(b.px_h, 'Scan height, pixels', 100, 100000), get('SELECT COUNT(*) n FROM photos').n % 4); return { no } }

  route('GET', '/api/desk', 'staff', () => ({ currency: setting('currency'), photos: all('SELECT * FROM photos ORDER BY no').map((p) => ({ ...card(p), px_w: p.px_w, px_h: p.px_h, sold: get("SELECT COALESCE(SUM(qty),0) n FROM orders WHERE photo=? AND state<>'cancelled'", p.id).n })), orders: all("SELECT o.id, o.ref, o.size, o.qty, o.name, o.email, o.address, o.total, o.state, o.paid, p.no, p.title FROM orders o JOIN photos p ON p.id=o.photo WHERE o.state<>'cancelled' ORDER BY o.state='posted', o.rowid DESC LIMIT 200"), memories: all('SELECT m.*, p.title FROM memories m JOIN photos p ON p.id=m.photo ORDER BY m.shown, m.rowid DESC LIMIT 100'), licences: all('SELECT l.*, p.title, p.rights FROM licences l JOIN photos p ON p.id=l.photo ORDER BY l.rowid DESC LIMIT 100') }))
  route('POST', '/api/orders/:id/:step', 'staff', ({ params, user }) => step(params.id, params.step, user))
  route('POST', '/api/photos', 'staff', ({ body }) => add(body))
  route('POST', '/api/photos/:id/state', 'staff', ({ params, body, user }) => { const p = photo(params.id); must(['available', 'restoring', 'withdrawn'].includes(body.state), 'Pick a state'); run('UPDATE photos SET state=? WHERE id=?', body.state, p.id); audit(user.name, `${p.no} ${body.state}`) })
  route('POST', '/api/memories/:id', 'staff', ({ params, body, user }) => { const m = get('SELECT * FROM memories WHERE id=?', params.id); must(m, 'Not found', 404); run('UPDATE memories SET shown=? WHERE id=?', body.show ? 1 : 0, m.id); audit(user.name, `${body.show ? 'published' : 'hid'} a memory`) })
  route('POST', '/api/licences/:id', 'owner', ({ params, body, user }) => { const l = get('SELECT * FROM licences WHERE id=?', params.id); must(l && l.state === 'asked', 'Already answered', 409); const fee = int(body.fee || 0, 'Fee', 0, 1e8), state = body.yes ? 'granted' : 'refused'; run('UPDATE licences SET state=?, fee=? WHERE id=?', state, fee, l.id); const p = photo(l.photo); notify(l.email, `Your request to use “${p.title}” was ${state}`, body.yes ? `Fee ${(fee / 100).toFixed(2)}. Credit: ${p.credit}.` : 'Sorry, we cannot allow that use.'); audit(user.name, `licence ${state}`) })

  route('GET', '/api/public/catalogue', 'anyone', ({ query }) => ({ archive: setting('archive'), currency: setting('currency'), postage: Number(setting('postage')), places: all("SELECT DISTINCT place FROM photos WHERE state<>'withdrawn' ORDER BY place").map((r) => r.place), photos: search(query) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('print:' + req.socket.remoteAddress, 10); return order(body) })
  route('POST', '/api/public/memory', 'anyone', ({ body, req }) => { limit('mem:' + req.socket.remoteAddress, 6); const p = photo(body.photo); run('INSERT INTO memories(id,photo,name,email,story,at) VALUES(?,?,?,?,?,?)', id(), p.id, str(body.name, 'Name', 60), email(body.email), str(body.story, 'What do you remember', 800), today()) })
  route('POST', '/api/public/licence', 'anyone', ({ body, req }) => { limit('lic:' + req.socket.remoteAddress, 6); const p = photo(body.photo); must(p.state !== 'withdrawn', 'Not available', 409); run('INSERT INTO licences(id,photo,name,email,use_,at) VALUES(?,?,?,?,?,?)', id(), p.id, str(body.name, 'Name', 80), email(body.email), str(body.use, 'How will you use it', 400), today()) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { const o = get('SELECT * FROM orders WHERE token=?', params.token); must(o, 'Not found', 404); const p = photo(o.photo); return { archive: setting('archive'), currency: setting('currency'), ref: o.ref, state: o.state, size: o.size, qty: o.qty, total: o.total, paid: !!o.paid, title: p.title, year: p.year, credit: p.credit, tone: p.tone } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'search_photographs', description: 'Old photographs by words, place or years, with printable sizes', inputSchema: object({ q: { type: 'string' }, place: { type: 'string' }, from: { type: 'number' }, to: { type: 'number' } }), run: (a) => search(a).map(({ id: _, tone: __, ...p }) => p) },
    { name: 'waiting_on_us', description: 'Orders to print, memories to check and licence requests', inputSchema: object({}), run: () => ({ to_print: get("SELECT COUNT(*) n FROM orders WHERE state='ordered' AND paid=1").n, memories: get('SELECT COUNT(*) n FROM memories WHERE shown=0').n, licences: get("SELECT COUNT(*) n FROM licences WHERE state='asked'").n }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Print Archive is running: http://localhost:${await build().listen()}`)
