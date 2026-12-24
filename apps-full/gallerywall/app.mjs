// Gallerywall: a gallery selling prints for artists. Numbered editions,
// offers to reserve, sales that split the money with the artist, payouts, and
// certificates anyone can check.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS artists(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, email TEXT NOT NULL, share INTEGER NOT NULL, bio TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY, artist TEXT NOT NULL REFERENCES artists(id), title TEXT NOT NULL, medium TEXT NOT NULL, size TEXT NOT NULL, year INTEGER NOT NULL, edition INTEGER NOT NULL, price INTEGER NOT NULL, colours TEXT NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS prints(id TEXT PRIMARY KEY, work TEXT NOT NULL REFERENCES works(id), number INTEGER NOT NULL, state TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, price INTEGER NOT NULL, share INTEGER NOT NULL, at TEXT NOT NULL, until TEXT, sold TEXT, cert TEXT UNIQUE, payout TEXT);
CREATE TABLE IF NOT EXISTS payouts(id TEXT PRIMARY KEY, artist TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL, ref TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gallerywall', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3114), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { gallery: 'Gallerywall', currency: 'USD', reserveDays: '5' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['gallery', 'currency', 'reserveDays'] })
  const today = () => isoDay(now())
  const lapse = () => run("DELETE FROM prints WHERE state='reserved' AND until<?", today())

  const work = (w) => { const x = get('SELECT w.*, a.name artist_name, a.share FROM works w JOIN artists a ON a.id=w.artist WHERE w.id=?', String(w)); must(x, 'Work not found', 404); return x }
  const taken = (wid) => get('SELECT COUNT(*) n FROM prints WHERE work=?', wid).n
  const shape = (w) => { const left = w.edition - taken(w.id); return { ...w, colours: w.colours.split(' '), left, stage: left === 0 ? 'sold' : left <= Math.max(1, Math.ceil(w.edition * 0.2)) ? 'low' : 'available' } }
  const catalogue = () => { lapse(); return all('SELECT w.*, a.name artist_name FROM works w JOIN artists a ON a.id=w.artist WHERE w.live=1 ORDER BY w.rowid DESC').map(shape) }
  // The lowest number not yet spoken for.
  const nextNumber = (w) => { const used = new Set(all('SELECT number FROM prints WHERE work=?', w.id).map((r) => r.number)); for (let n = 1; n <= w.edition; n++) if (!used.has(n)) return n; return 0 }

  const reserve = (b) => tx(() => { lapse(); const w = work(b.work); must(w.live, 'No longer offered', 409); const to = email(b.email); must(!get("SELECT 1 FROM prints WHERE work=? AND email=? AND state='reserved'", w.id, to), 'You already have one reserved', 409); const n = nextNumber(w); must(n, 'The edition is sold out', 409); const until = addDays(today(), Number(setting('reserveDays'))); run("INSERT INTO prints(id,work,number,state,name,email,price,share,at,until) VALUES(?,?,?,'reserved',?,?,?,?,?,?)", id(), w.id, n, str(b.name, 'Name', 80), to, w.price, w.share, today(), until); notify(to, `${w.title}, ${n}/${w.edition}, reserved`, `Held until ${until}.`); emit('print.reserved', { title: w.title, number: n }); return { number: n, until } })
  const sell = (pid, b, user) => tx(() => { const p = get('SELECT * FROM prints WHERE id=?', String(pid)); must(p && p.state === 'reserved', 'Not reserved', 409); const w = work(p.work); const price = b.price === undefined ? p.price : int(b.price, 'Sold for', 0, 1e9); const cert = 'GW-' + id().replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase(); run("UPDATE prints SET state='sold', price=?, sold=?, cert=?, until=NULL WHERE id=?", price, today(), cert, p.id); notify(p.email, `Certificate for ${w.title}`, `/?cert=${cert}`); notify(get('SELECT email FROM artists WHERE id=?', w.artist).email, `${w.title} ${p.number}/${w.edition} sold`, ''); audit(user.name, `sold ${w.title} ${p.number}`); return { cert } })
  const owedTo = (aid) => all("SELECT p.id, p.price, p.share, p.number, p.sold, w.title FROM prints p JOIN works w ON w.id=p.work WHERE w.artist=? AND p.state='sold' AND p.payout IS NULL ORDER BY p.sold", aid).map((r) => ({ ...r, due: Math.round((r.price * r.share) / 100) }))
  const pay = (aid, b, user) => tx(() => { const a = get('SELECT * FROM artists WHERE id=?', String(aid)); must(a, 'Artist not found', 404); const owed = owedTo(a.id); const amount = owed.reduce((s, r) => s + r.due, 0); must(amount > 0, 'Nothing owed', 409); const pid = id(); run('INSERT INTO payouts VALUES(?,?,?,?,?)', pid, a.id, amount, today(), str(b.ref, 'Payment reference', 80)); for (const r of owed) run('UPDATE prints SET payout=? WHERE id=?', pid, r.id); notify(a.email, 'Payment sent', `${owed.length} sale(s)`); audit(user.name, `paid ${a.name}`); return { amount } })
  const artists = () => all('SELECT * FROM artists ORDER BY name').map((a) => ({ ...a, owed: owedTo(a.id).reduce((s, r) => s + r.due, 0), sold: get("SELECT COUNT(*) n FROM prints p JOIN works w ON w.id=p.work WHERE w.artist=? AND p.state='sold'", a.id).n }))

  route('GET', '/api/gallery', 'staff', () => ({ today: today(), currency: setting('currency'), works: catalogue(), reserved: all("SELECT p.id, p.number, p.name, p.email, p.until, p.price, w.title, w.edition FROM prints p JOIN works w ON w.id=p.work WHERE p.state='reserved' ORDER BY p.until"), sales: all("SELECT p.number, p.name, p.sold, p.price, p.cert, w.title, w.edition FROM prints p JOIN works w ON w.id=p.work WHERE p.state='sold' ORDER BY p.sold DESC, p.rowid DESC LIMIT 50") }))
  route('GET', '/api/artists', 'owner', () => ({ currency: setting('currency'), artists: artists() }))
  route('POST', '/api/artists', 'owner', ({ body }) => { const name = str(body.name, 'Name', 80); run('INSERT INTO artists VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET email=excluded.email, share=excluded.share, bio=excluded.bio', id(), id() + id(), name, email(body.email), int(body.share, "Artist's share, percent", 1, 95), text(body.bio, 600)) })
  route('POST', '/api/works', 'owner', ({ body }) => { const a = get('SELECT id FROM artists WHERE id=?', String(body.artist)); must(a, 'Choose an artist'); const colours = String(body.colours ?? '').match(/#[0-9a-f]{6}/gi) ?? ['#334455', '#cc8855', '#eeddcc']; run('INSERT INTO works(id,artist,title,medium,size,year,edition,price,colours) VALUES(?,?,?,?,?,?,?,?,?)', id(), a.id, str(body.title, 'Title', 120), str(body.medium, 'Medium', 80), str(body.size, 'Size', 40), int(body.year, 'Year', 1900, 2100), int(body.edition, 'Edition size', 1, 500), int(body.price, 'Price', 1, 1e9), colours.slice(0, 3).join(' ')) })
  route('POST', '/api/works/:id/withdraw', 'owner', ({ params }) => { run('UPDATE works SET live=0 WHERE id=?', work(params.id).id) })
  route('POST', '/api/prints/:id/sold', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/prints/:id/release', 'staff', ({ params, user }) => { const r = run("DELETE FROM prints WHERE id=? AND state='reserved'", params.id); must(r.changes, 'Not reserved', 409); audit(user.name, 'released a reservation') })
  route('POST', '/api/artists/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body, user))

  route('GET', '/api/public/wall', 'anyone', () => ({ gallery: setting('gallery'), currency: setting('currency'), works: catalogue().map(({ share, live, artist, ...w }) => w) }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('res:' + req.socket.remoteAddress, 12); return reserve(body) })
  route('GET', '/api/public/cert/:code', 'anyone', ({ params, req }) => { limit('cert:' + req.socket.remoteAddress, 40); const p = get("SELECT p.number, p.sold, w.title, w.edition, w.medium, w.size, w.year, a.name artist FROM prints p JOIN works w ON w.id=p.work JOIN artists a ON a.id=w.artist WHERE p.cert=?", params.code.toUpperCase()); must(p, 'No certificate with that number', 404); return { gallery: setting('gallery'), ...p } })
  route('GET', '/api/public/artist/:token', 'anyone', ({ params }) => { const a = get('SELECT * FROM artists WHERE token=?', params.token); must(a, 'That link does not work', 404); return { gallery: setting('gallery'), currency: setting('currency'), name: a.name, share: a.share, works: catalogue().filter((w) => w.artist === a.id).map((w) => ({ title: w.title, edition: w.edition, left: w.left })), owed: owedTo(a.id).map(({ id: _, ...r }) => r), paid: all('SELECT amount, date, ref FROM payouts WHERE artist=? ORDER BY date DESC', a.id) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'prints_available', description: 'Works with copies left in each edition', inputSchema: object({}), run: () => catalogue().map((w) => ({ title: w.title, artist: w.artist_name, price: w.price, left: w.left, edition: w.edition })) },
    { name: 'owed_to_artists', description: 'Money owed to each artist, in cents', inputSchema: object({}), run: () => artists().map((a) => ({ name: a.name, owed: a.owed, sold: a.sold })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gallerywall is running: http://localhost:${await build().listen()}`)
