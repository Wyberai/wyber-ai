// Spindle Records: a second-hand record shop. Each copy is its own item with
// graded sleeve and vinyl, buy-ins from sellers with a cost, holds that lapse,
// a want list that matches new stock, and margin on what sells.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS copies(id TEXT PRIMARY KEY, sku TEXT UNIQUE NOT NULL, artist TEXT NOT NULL, title TEXT NOT NULL, year INTEGER, genre TEXT NOT NULL, vinyl TEXT NOT NULL, sleeve TEXT NOT NULL, note TEXT NOT NULL, price INTEGER NOT NULL, cost INTEGER NOT NULL, seller TEXT NOT NULL, added TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'in', hold_name TEXT, hold_email TEXT, hold_until TEXT, sold_on TEXT, sold_for INTEGER);
CREATE TABLE IF NOT EXISTS wants(id TEXT PRIMARY KEY, artist TEXT NOT NULL, title TEXT NOT NULL, email TEXT NOT NULL, UNIQUE(artist, title, email));
`
export const GRADES = ['M', 'NM', 'VG+', 'VG', 'G']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'spindle-records', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3105), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Spindle Records', currency: 'USD', holdDays: '3' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'holdDays'] })
  const today = () => isoDay(now())
  const lapse = () => run("UPDATE copies SET state='in', hold_name=NULL, hold_email=NULL, hold_until=NULL WHERE state='held' AND hold_until<?", today())

  const copy = (c) => { lapse(); const x = get('SELECT * FROM copies WHERE id=?', String(c)); must(x, 'Copy not found', 404); return x }
  const stock = () => { lapse(); return all("SELECT * FROM copies WHERE state<>'sold' ORDER BY added DESC, sku DESC") }
  const stage = (c) => (c.year && c.year < 1975 && ['M', 'NM', 'VG+'].includes(c.vinyl) ? 'rare' : c.added >= addDays(today(), -14) ? 'new in' : 'used')
  const grade = (g, name) => { must(GRADES.includes(g), `${name} grade: ${GRADES.join(', ')}`); return g }
  const wanted = (artist, title) => all("SELECT * FROM wants WHERE artist=? COLLATE NOCASE AND (title='' OR title=? COLLATE NOCASE)", artist, title)

  const buyIn = (b, user) => tx(() => {
    const artist = str(b.artist, 'Artist', 120), title = str(b.title, 'Title', 160)
    const sku = 'SP' + String(get('SELECT COUNT(*) n FROM copies').n + 1001)
    run('INSERT INTO copies(id,sku,artist,title,year,genre,vinyl,sleeve,note,price,cost,seller,added) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), sku, artist, title, b.year === '' || b.year == null ? null : int(b.year, 'Year', 1900, 2100), str(b.genre, 'Genre', 40), grade(b.vinyl, 'Vinyl'), grade(b.sleeve, 'Sleeve'), text(b.note, 300), int(b.price, 'Price', 1, 1e8), int(b.cost, 'Paid', 0, 1e8), str(b.seller, 'Bought from', 120), today())
    const matches = wanted(artist, title)
    for (const w of matches) notify(w.email, `In the racks: ${artist}, ${title}`, '/?crates')
    audit(user.name, `bought in ${sku}`); emit('record.added', { sku, artist, title })
    return { sku, told: matches.length }
  })
  const hold = (cid, b) => tx(() => { const c = copy(cid); must(c.state === 'in', 'Someone has it on hold', 409); const to = email(b.email); must(get("SELECT COUNT(*) n FROM copies WHERE state='held' AND hold_email=?", to).n < 5, 'Five holds at once is the limit', 409); const until = addDays(today(), Number(setting('holdDays'))); run("UPDATE copies SET state='held', hold_name=?, hold_email=?, hold_until=? WHERE id=?", str(b.name, 'Name', 60), to, until, c.id); notify(to, `Held for you: ${c.artist}, ${c.title}`, `Until ${until}. Reference ${c.sku}`); return { sku: c.sku, until } })
  const sell = (cid, b, user) => tx(() => { const c = copy(cid); must(c.state !== 'sold', 'Already sold', 409); const price = b.price === undefined ? c.price : int(b.price, 'Sold for', 0, 1e8); run("UPDATE copies SET state='sold', sold_on=?, sold_for=?, hold_name=NULL, hold_email=NULL, hold_until=NULL WHERE id=?", today(), price, c.id); audit(user.name, `sold ${c.sku}`) })
  const margin = () => { const from = addDays(today(), -30); return { ...get('SELECT COUNT(*) sold, COALESCE(SUM(sold_for),0) takings, COALESCE(SUM(sold_for-cost),0) margin FROM copies WHERE sold_on>=?', from), tied: get("SELECT COALESCE(SUM(cost),0) n FROM copies WHERE state<>'sold'").n, stale: get("SELECT COUNT(*) n FROM copies WHERE state<>'sold' AND added<?", addDays(today(), -180)).n, genres: all('SELECT genre name, SUM(sold_for-cost) value FROM copies WHERE sold_on>=? GROUP BY genre ORDER BY value DESC', from) } }

  route('GET', '/api/racks', 'staff', () => ({ today: today(), currency: setting('currency'), copies: stock().map((c) => ({ ...c, stage: stage(c), wants: wanted(c.artist, c.title).length })), wants: all("SELECT artist, title, COUNT(*) people FROM wants GROUP BY artist, title ORDER BY people DESC, artist") }))
  route('GET', '/api/margin', 'owner', () => margin())
  route('POST', '/api/copies', 'staff', ({ body, user }) => buyIn(body, user))
  route('POST', '/api/copies/:id/price', 'owner', ({ params, body, user }) => { const c = copy(params.id); run('UPDATE copies SET price=? WHERE id=?', int(body.price, 'Price', 1, 1e8), c.id); audit(user.name, `repriced ${c.sku}`) })
  route('POST', '/api/copies/:id/sell', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/copies/:id/release', 'staff', ({ params }) => { const c = copy(params.id); must(c.state === 'held', 'Not on hold', 409); run("UPDATE copies SET state='in', hold_name=NULL, hold_email=NULL, hold_until=NULL WHERE id=?", c.id) })

  route('GET', '/api/public/crates', 'anyone', ({ query }) => { const q = '%' + String(query.q ?? '').slice(0, 60) + '%'; lapse(); return { shop: setting('shop'), currency: setting('currency'), holdDays: Number(setting('holdDays')), copies: all("SELECT id, sku, artist, title, year, genre, vinyl, sleeve, note, price, added, state FROM copies WHERE state<>'sold' AND (artist LIKE ? OR title LIKE ? OR genre LIKE ?) ORDER BY artist, title LIMIT 200", q, q, q).map((c) => ({ ...c, stage: stage(c) })) } })
  route('POST', '/api/public/hold', 'anyone', ({ body, req }) => { limit('hold:' + req.socket.remoteAddress, 15); return hold(body.copy, body) })
  route('POST', '/api/public/want', 'anyone', ({ body, req }) => { limit('want:' + req.socket.remoteAddress, 10); run('INSERT OR IGNORE INTO wants VALUES(?,?,?,?)', id(), str(body.artist, 'Artist', 120), text(body.title, 160), email(body.email)); return { ok: true } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'search_stock', description: 'Records in stock by artist or title', inputSchema: object({ q: { type: 'string' } }, ['q']), run: (a) => { const q = '%' + String(a.q).slice(0, 60) + '%'; return all("SELECT sku, artist, title, vinyl, sleeve, price, state FROM copies WHERE state<>'sold' AND (artist LIKE ? OR title LIKE ?) LIMIT 50", q, q) } },
    { name: 'sales_30_days', description: 'Takings, margin and money tied up in stock, in cents', inputSchema: object({}), run: () => margin() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Spindle Records is running: http://localhost:${await build().listen()}`)
