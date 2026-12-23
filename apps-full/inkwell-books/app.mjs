// Inkwell Books: a bookshop that remembers its readers. Shelf stock, special
// orders from distributor to collection, signed copies, and reading histories
// that suggest the next book.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY, isbn TEXT UNIQUE NOT NULL, title TEXT NOT NULL, author TEXT NOT NULL, tag TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0, signed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS readers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS bought(reader TEXT NOT NULL, book TEXT NOT NULL, date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, reader TEXT NOT NULL REFERENCES readers(id), book TEXT NOT NULL REFERENCES books(id), state TEXT NOT NULL, asked TEXT NOT NULL, keep_until TEXT);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, book TEXT NOT NULL, date TEXT NOT NULL, price INTEGER NOT NULL);
`
export const isbn13 = (s) => { const d = String(s ?? '').replace(/[^0-9]/g, ''); must(d.length === 13 && [...d].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0, 'That ISBN-13 has a wrong digit'); return d }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'inkwell-books', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3110), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Inkwell Books', currency: 'USD', keepDays: '10' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM books').length) return
      for (const [isbn, t, a, tag, p, q, s] of [['9780000000019', 'The Salt Path Home', 'M. Arden', 'fiction', 1600, 5, 0], ['9780000000026', 'Tidewater', 'M. Arden', 'fiction', 1500, 2, 1], ['9780000000033', 'A Field of Small Clocks', 'R. Osei', 'fiction', 1800, 3, 0], ['9780000000040', 'Bread and Weather', 'L. Farrow', 'food', 2800, 4, 0], ['9780000000057', 'Night Birds of the Coast', 'P. Ilves', 'nature', 2200, 0, 0], ['9780000000064', 'How Rivers Decide', 'P. Ilves', 'nature', 1900, 6, 0], ['9780000000071', 'The Ninth Lantern', 'J. Quill', 'children', 1200, 8, 1]]) run('INSERT INTO books VALUES(?,?,?,?,?,?,?,?)', id(), isbn, t, a, tag, p, q, s)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'keepDays'] })
  const today = () => isoDay(now())

  const book = (b) => { const x = get('SELECT * FROM books WHERE id=?', String(b)); must(x, 'Book not found', 404); return x }
  // Copies promised to someone are not on the shelf.
  const set_aside = (bid) => get("SELECT COUNT(*) n FROM orders WHERE book=? AND state='ready'", bid).n
  const shelf = (b) => Math.max(0, b.stock - set_aside(b.id))
  const stage = (b) => (b.signed && shelf(b) > 0 ? 'signed' : shelf(b) > 0 ? 'in store' : 'order in')
  const catalogue = (q = '') => { const like = '%' + String(q).slice(0, 60) + '%'; return all('SELECT * FROM books WHERE title LIKE ? OR author LIKE ? OR tag LIKE ? OR isbn LIKE ? ORDER BY title LIMIT 100', like, like, like, like).map((b) => ({ ...b, shelf: shelf(b), stage: stage(b) })) }
  const reader = (t) => { const x = get('SELECT * FROM readers WHERE token=?', t); must(x, 'That link does not work', 404); return x }
  const ensureReader = (name, mail) => { const to = email(mail); let r = get('SELECT * FROM readers WHERE email=?', to); if (!r) { const rid = id(); run('INSERT INTO readers VALUES(?,?,?,?)', rid, id() + id(), str(name, 'Name', 60), to); r = get('SELECT * FROM readers WHERE id=?', rid); notify(to, `Your shelf at ${setting('shop')}`, `/?me=${r.token}`) } return r }
  // Unread books by authors and in sections they have bought before.
  const suggest = (rid) => { const read = all('SELECT b.* FROM bought x JOIN books b ON b.id=x.book WHERE x.reader=?', rid); if (!read.length) return []; const seen = new Set(read.map((b) => b.id)); return catalogue().filter((b) => !seen.has(b.id)).map((b) => { const author = read.some((r) => r.author === b.author), tag = read.filter((r) => r.tag === b.tag).length; return { id: b.id, title: b.title, author: b.author, price: b.price, stage: b.stage, why: author ? `you have read ${b.author}` : `more ${b.tag}`, score: (author ? 10 : 0) + tag + (b.shelf > 0 ? 0.5 : 0) } }).filter((b) => b.score >= 1).sort((a, b) => b.score - a.score).slice(0, 4) }

  const request = (b) => tx(() => { const x = book(b.book); const r = ensureReader(b.name, b.email); must(!get("SELECT 1 FROM orders WHERE reader=? AND book=? AND state IN ('asked','ordered','ready')", r.id, x.id), 'You already have this on the way', 409); const here_ = shelf(x) > 0; run('INSERT INTO orders VALUES(?,?,?,?,?,?)', id(), r.id, x.id, here_ ? 'ready' : 'asked', today(), here_ ? addDays(today(), Number(setting('keepDays'))) : null); notify(r.email, here_ ? `Set aside: ${x.title}` : `We are ordering ${x.title}`, `/?me=${r.token}`); emit('book.requested', { title: x.title, inStore: here_ }); return { token: r.token, inStore: here_ } })
  const orderRow = (o) => ({ ...o, title: book(o.book).title, reader: get('SELECT name, email FROM readers WHERE id=?', o.reader) })
  const act = (oid, what, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); const x = book(o.book), r = get('SELECT * FROM readers WHERE id=?', o.reader)
    if (what === 'ordered') { must(o.state === 'asked', 'Already dealt with', 409); run("UPDATE orders SET state='ordered' WHERE id=?", o.id) }
    else if (what === 'arrived') { must(['asked', 'ordered'].includes(o.state), 'Not on the way', 409); run('UPDATE books SET stock=stock+1 WHERE id=?', x.id); run("UPDATE orders SET state='ready', keep_until=? WHERE id=?", addDays(today(), Number(setting('keepDays'))), o.id); notify(r.email, `${x.title} is in`, `/?me=${r.token}`) }
    else if (what === 'collected') { must(o.state === 'ready', 'Not ready', 409); must(x.stock > 0, 'Stock shows none', 409); run('UPDATE books SET stock=stock-1 WHERE id=?', x.id); run("UPDATE orders SET state='collected' WHERE id=?", o.id); run('INSERT INTO sales VALUES(?,?,?,?)', id(), x.id, today(), x.price); run('INSERT INTO bought VALUES(?,?,?)', r.id, x.id, today()) }
    else { must(what === 'release', 'Unknown action'); must(o.state === 'ready' || o.state === 'asked', 'Cannot release', 409); run("UPDATE orders SET state='released' WHERE id=?", o.id) }
    audit(user.name, `${what}: ${x.title}`) })
  const till = (bid, b, user) => tx(() => { const x = book(bid); must(shelf(x) > 0, 'No free copy on the shelf', 409); run('UPDATE books SET stock=stock-1 WHERE id=?', x.id); run('INSERT INTO sales VALUES(?,?,?,?)', id(), x.id, today(), x.price); if (b.email) { const r = ensureReader(b.name || b.email.split('@')[0], b.email); run('INSERT INTO bought VALUES(?,?,?)', r.id, x.id, today()) } audit(user.name, `sold ${x.title}`) })

  route('GET', '/api/shop', 'staff', ({ query }) => ({ today: today(), currency: setting('currency'), books: catalogue(query.q), orders: all("SELECT * FROM orders WHERE state IN ('asked','ordered','ready') ORDER BY asked").map(orderRow), takings: get('SELECT COUNT(*) n, COALESCE(SUM(price),0) total FROM sales WHERE date=?', today()), readers: all('SELECT id, token, name, email, (SELECT COUNT(*) FROM bought WHERE reader=readers.id) books FROM readers ORDER BY name') }))
  route('GET', '/api/readers/:id/suggestions', 'staff', ({ params }) => suggest(params.id))
  route('POST', '/api/books', 'staff', ({ body }) => { const isbn = isbn13(body.isbn); run('INSERT INTO books(id,isbn,title,author,tag,price,stock,signed) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(isbn) DO UPDATE SET title=excluded.title, author=excluded.author, tag=excluded.tag, price=excluded.price, stock=stock+excluded.stock, signed=excluded.signed', id(), isbn, str(body.title, 'Title', 160), str(body.author, 'Author', 120), str(body.tag, 'Section', 30).toLowerCase(), int(body.price, 'Price', 0, 1e7), int(body.stock ?? 0, 'Copies received', 0, 5000), body.signed ? 1 : 0) })
  route('POST', '/api/books/:id/sell', 'staff', ({ params, body, user }) => till(params.id, body, user))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => act(params.id, body.action, user))

  route('GET', '/api/public/books', 'anyone', ({ query }) => ({ shop: setting('shop'), currency: setting('currency'), books: catalogue(query.q).map(({ stock, shelf: n, isbn, ...b }) => ({ ...b, isbn, copies: Math.min(n, 5) })) }))
  route('POST', '/api/public/request', 'anyone', ({ body, req }) => { limit('ask:' + req.socket.remoteAddress, 15); const r = request(body); return { inStore: r.inStore } })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => { const r = reader(params.token); return { shop: setting('shop'), currency: setting('currency'), name: r.name, orders: all("SELECT o.state, o.keep_until, b.title, b.price FROM orders o JOIN books b ON b.id=o.book WHERE o.reader=? AND o.state IN ('asked','ordered','ready')", r.id), read: all('SELECT b.title, b.author, x.date FROM bought x JOIN books b ON b.id=x.book WHERE x.reader=? ORDER BY x.date DESC', r.id), next: suggest(r.id) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'find_book', description: 'Search by title, author, section or ISBN with copies on the shelf', inputSchema: object({ q: { type: 'string' } }, ['q']), run: (a) => catalogue(a.q).map((b) => ({ title: b.title, author: b.author, isbn: b.isbn, price: b.price, shelf: b.shelf })) },
    { name: 'special_orders', description: 'Special orders not yet collected', inputSchema: object({}), run: () => all("SELECT o.state, o.asked, b.title, r.name FROM orders o JOIN books b ON b.id=o.book JOIN readers r ON r.id=o.reader WHERE o.state IN ('asked','ordered','ready') ORDER BY o.asked") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Inkwell Books is running: http://localhost:${await build().listen()}`)
