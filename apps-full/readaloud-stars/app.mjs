// Readaloud Stars: bedtime books tracked. A shelf of books, reading with a page
// bookmark, a star for every night read, a sticker sky per child, favourites
// and a monthly goal.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, goal INTEGER NOT NULL DEFAULT 20);
CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, pages INTEGER NOT NULL, UNIQUE(title, author));
CREATE TABLE IF NOT EXISTS nights(child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, book TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE, date TEXT NOT NULL, page INTEGER NOT NULL, finished INTEGER NOT NULL, verdict INTEGER, who TEXT NOT NULL, PRIMARY KEY(child, book, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'readaloud-stars', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3285), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { family: 'Readaloud Stars' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['family'] })
  const today = () => isoDay(now())
  const child = (cid) => { const c = get('SELECT * FROM children WHERE id=?', String(cid)); must(c, 'Child not found', 404); return c }
  const shelf = (cid) => all('SELECT * FROM books ORDER BY title').map((b) => { const last = get('SELECT * FROM nights WHERE child=? AND book=? ORDER BY date DESC LIMIT 1', cid, b.id); const times = get('SELECT COUNT(*) n FROM nights WHERE child=? AND book=? AND finished=1', cid, b.id).n; return { ...b, page: last && !last.finished ? last.page : 0, times, verdict: get('SELECT verdict FROM nights WHERE child=? AND book=? AND verdict IS NOT NULL ORDER BY date DESC LIMIT 1', cid, b.id)?.verdict ?? null, stage: !last ? 'waiting' : last.finished ? 'read' : 'halfway' } })
  const stars = (cid) => { const c = child(cid); const dates = all('SELECT DISTINCT date FROM nights WHERE child=? ORDER BY date', cid).map((r) => r.date); const set = new Set(dates); let d = set.has(today()) ? today() : addDays(today(), -1), streak = 0; while (set.has(d)) { streak++; d = addDays(d, -1) } const month = today().slice(0, 7); return { ...c, stars: dates.length, streak, month: dates.filter((x) => x.startsWith(month)).length, finished: get('SELECT COUNT(*) n FROM nights WHERE child=? AND finished=1', cid).n } }
  // One star a night however many books; reading on the same night just moves
  // the bookmark.
  const read = (b, user) => tx(() => { const c = child(b.child); const book = get('SELECT * FROM books WHERE id=?', String(b.book)); must(book, 'Book not found', 404); const page = b.finished ? book.pages : int(b.page, 'Page', 1, book.pages); const finished = b.finished || page === book.pages ? 1 : 0; const verdict = b.verdict ? int(b.verdict, 'Stars for the book', 1, 3) : null; const first = !get('SELECT 1 FROM nights WHERE child=? AND date=?', c.id, today()); run('INSERT INTO nights VALUES(?,?,?,?,?,?,?) ON CONFLICT(child,book,date) DO UPDATE SET page=excluded.page, finished=MAX(finished, excluded.finished), verdict=COALESCE(excluded.verdict, verdict), who=excluded.who', c.id, book.id, today(), page, finished, verdict, user.name); return { newStar: first } })

  route('GET', '/api/shelf', 'staff', ({ query }) => { const kids = all('SELECT id FROM children ORDER BY name').map((c) => stars(c.id)); const who = kids.find((k) => k.id === query.child) ?? kids[0]; return { today: today(), children: kids, child: who ?? null, books: who ? shelf(who.id) : [], diary: who ? all('SELECT n.date, n.page, n.finished, n.who, b.title FROM nights n JOIN books b ON b.id=n.book WHERE n.child=? ORDER BY n.date DESC LIMIT 30', who.id) : [] } })
  route('POST', '/api/children', 'staff', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM children WHERE name=?', name), 'Already there', 409); run('INSERT INTO children(id,name) VALUES(?,?)', id(), name) })
  route('POST', '/api/children/:id/goal', 'staff', ({ params, body }) => { run('UPDATE children SET goal=? WHERE id=?', int(body.goal, 'Nights a month', 1, 31), child(params.id).id) })
  route('POST', '/api/books', 'staff', ({ body }) => { const title = str(body.title, 'Title', 100), author = text(body.author, 60); must(!get('SELECT 1 FROM books WHERE title=? AND author=?', title, author), 'Already on the shelf', 409); run('INSERT INTO books VALUES(?,?,?,?)', id(), title, author, int(body.pages || 24, 'Pages', 1, 2000)) })
  route('DELETE', '/api/books/:id', 'staff', ({ params }) => { must(run('DELETE FROM books WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/read', 'staff', ({ body, user }) => read(body, user))
  route('GET', '/api/export', 'staff', () => ({ rows: [['date', 'child', 'book', 'page', 'finished', 'read by'], ...all('SELECT n.date, c.name, b.title, n.page, n.finished, n.who FROM nights n JOIN children c ON c.id=n.child JOIN books b ON b.id=n.book ORDER BY n.date').map((r) => [r.date, r.name, r.title, r.page, r.finished ? 'yes' : '', r.who])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'bedtime_reading', description: 'Stars, streak and halfway books for each child', inputSchema: object({}), run: () => all('SELECT id FROM children').map((c) => { const s = stars(c.id); return { child: s.name, stars: s.stars, streak: s.streak, this_month: s.month, goal: s.goal, halfway: shelf(c.id).filter((b) => b.stage === 'halfway').map((b) => ({ title: b.title, page: b.page })) } }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Readaloud Stars is running: http://localhost:${await build().listen()}`)
