// Pagecount: finish the books you start. A shelf of books, pages logged as you
// read, the pace needed to finish by a date you choose, reading days in a row,
// a yearly target, and notes worth keeping.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY, person TEXT NOT NULL, title TEXT NOT NULL, author TEXT NOT NULL, pages INTEGER NOT NULL, page INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'to read', due TEXT, finished TEXT, stars INTEGER);
CREATE TABLE IF NOT EXISTS reads(id TEXT PRIMARY KEY, book TEXT NOT NULL REFERENCES books(id), person TEXT NOT NULL, date TEXT NOT NULL, pages INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, book TEXT NOT NULL, person TEXT NOT NULL, page INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS targets(person TEXT PRIMARY KEY, books INTEGER NOT NULL);
`
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5)

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pagecount', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3204), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Pagecount' }) })
  const { route, all, get, run, tx, emit, now } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const mine = (pid, bid) => { const b = get('SELECT * FROM books WHERE id=? AND person=?', String(bid), pid); must(b, 'Book not found', 404); return b }
  const view = (b) => ({ ...b, perDay: b.due && b.state === 'reading' ? Math.ceil((b.pages - b.page) / Math.max(1, daysBetween(today(), b.due) + 1)) : null, late: !!(b.due && b.state !== 'finished' && b.due < today()), notes: all('SELECT id, page, body FROM notes WHERE book=? ORDER BY page', b.id) })
  const pagesOn = (pid, date) => get('SELECT COALESCE(SUM(pages),0) n FROM reads WHERE person=? AND date=?', pid, date).n
  const summary = (pid) => { let streak = 0; for (let d = pagesOn(pid, today()) > 0 ? today() : addDays(today(), -1); pagesOn(pid, d) > 0; d = addDays(d, -1)) streak++; const year = today().slice(0, 4); return { today: today(), pagesToday: pagesOn(pid, today()), streak, target: get('SELECT books FROM targets WHERE person=?', pid)?.books ?? 12, finishedThisYear: get("SELECT COUNT(*) n FROM books WHERE person=? AND state='finished' AND finished LIKE ?", pid, year + '-%').n, week: Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((date) => ({ date, pages: pagesOn(pid, date) })) } }
  const shelf = (pid) => all("SELECT * FROM books WHERE person=? ORDER BY state<>'reading', state<>'to read', finished DESC, rowid DESC", pid).map(view)

  const add = (pid, b) => { const bid = id(); run('INSERT INTO books(id,person,title,author,pages) VALUES(?,?,?,?,?)', bid, pid, str(b.title, 'Title', 120), str(b.author, 'Author', 80), int(b.pages, 'Pages', 1, 5000)); return { id: bid } }
  // Progress is the page you are on; the difference from last time is what was read.
  const read = (pid, bid, body) => tx(() => { const b = mine(pid, bid); must(b.state !== 'finished', 'You finished this one', 409); const page = int(body.page, 'Page', 0, b.pages); must(page !== b.page, 'Same page as before'); if (page > b.page) run('INSERT INTO reads VALUES(?,?,?,?,?)', id(), b.id, pid, today(), page - b.page); const done = page === b.pages; run('UPDATE books SET page=?, state=?, finished=? WHERE id=?', page, done ? 'finished' : 'reading', done ? today() : null, b.id); if (done) emit('book.finished', { title: b.title }); return view(mine(pid, bid)) })

  route('GET', '/api/shelf', 'staff', ({ user }) => ({ ...summary(user.id), books: shelf(user.id) }))
  route('POST', '/api/books', 'staff', ({ user, body }) => add(user.id, body))
  route('POST', '/api/books/:id/page', 'staff', ({ user, params, body }) => read(user.id, params.id, body))
  route('POST', '/api/books/:id/due', 'staff', ({ user, params, body }) => { const b = mine(user.id, params.id); const due = body.due ? day(body.due) : null; must(!due || due >= today(), 'Pick a day from today'); run('UPDATE books SET due=? WHERE id=?', due, b.id) })
  route('POST', '/api/books/:id/rate', 'staff', ({ user, params, body }) => { const b = mine(user.id, params.id); must(b.state === 'finished', 'Finish it first', 409); run('UPDATE books SET stars=? WHERE id=?', int(body.stars, 'Stars', 1, 5), b.id) })
  route('POST', '/api/books/:id/notes', 'staff', ({ user, params, body }) => { const b = mine(user.id, params.id); run('INSERT INTO notes VALUES(?,?,?,?,?)', id(), b.id, user.id, int(body.page, 'Page', 0, b.pages), str(body.body, 'Note', 600)) })
  route('DELETE', '/api/books/:id', 'staff', ({ user, params }) => tx(() => { const b = mine(user.id, params.id); run('DELETE FROM reads WHERE book=?', b.id); run('DELETE FROM notes WHERE book=?', b.id); run('DELETE FROM books WHERE id=?', b.id) }))
  route('POST', '/api/target', 'staff', ({ user, body }) => { run('INSERT INTO targets VALUES(?,?) ON CONFLICT(person) DO UPDATE SET books=excluded.books', user.id, int(body.books, 'Books a year', 1, 500)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'reading_now', description: 'Books the owner is reading with page, pace needed and year progress', inputSchema: object({}), run: () => { const s = summary(owner()); return { streak: s.streak, finished: s.finishedThisYear, target: s.target, books: shelf(owner()).filter((b) => b.state === 'reading').map(({ title, author, page, pages, perDay }) => ({ title, author, page, pages, perDay })) } } },
    { name: 'add_book', description: 'Add a book to the owner’s to-read pile', inputSchema: object({ title: { type: 'string' }, author: { type: 'string' }, pages: { type: 'number' } }, ['title', 'author', 'pages']), run: (a) => add(owner(), a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pagecount is running: http://localhost:${await build().listen()}`)
