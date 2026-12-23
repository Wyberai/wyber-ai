// Comicvault: back issues, graded honestly. Each copy has a grade with the
// defects written out, buyers hold copies, want lists are matched when a copy
// arrives, and collections can be offered for sale.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS copies(id TEXT PRIMARY KEY, sku TEXT UNIQUE NOT NULL, series TEXT NOT NULL, issue INTEGER NOT NULL, year INTEGER NOT NULL, grade TEXT NOT NULL, defects TEXT NOT NULL, price INTEGER NOT NULL, cost INTEGER NOT NULL, box TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'in box', sold_price INTEGER, sold_at TEXT);
CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, token TEXT NOT NULL, copy TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, until TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held');
CREATE TABLE IF NOT EXISTS wants(id TEXT PRIMARY KEY, token TEXT NOT NULL, email TEXT NOT NULL, series TEXT NOT NULL, issue INTEGER NOT NULL, lowest TEXT NOT NULL, told TEXT NOT NULL DEFAULT '', UNIQUE(email, series, issue));
CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, what TEXT NOT NULL, count INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new', offer INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
`
// Best first.
const GRADES = ['Near mint', 'Very fine', 'Fine', 'Very good', 'Good', 'Fair', 'Poor']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'comicvault', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3190), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Comicvault', currency: 'USD', holdDays: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM copies').length) { let n = 0; for (const [s, i, y, g, d, p] of [['The Night Ferry', 1, 1987, 'Very fine', 'Light spine stress, bright cover', 4800], ['The Night Ferry', 2, 1987, 'Good', 'Cover crease, small tear at foot, name in pen', 900], ['Copper Kestrel', 14, 1979, 'Fine', 'Tanned pages, one blunt corner', 2200], ['Moonlit Garage', 3, 1994, 'Near mint', 'No defects found', 1500], ['Copper Kestrel', 15, 1979, 'Very good', 'Staple rust, reading creases', 1400]]) run('INSERT INTO copies(id,sku,series,issue,year,grade,defects,price,cost,box) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), 'CV' + (1001 + n++), s, i, y, g, d, p, Math.round(p / 3), 'A' + (1 + (n % 3))) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'holdDays'] })
  const today = () => isoDay(now())
  const sweep = () => { for (const h of all("SELECT * FROM holds WHERE state='held' AND until<?", now().toISOString())) { run("UPDATE holds SET state='lapsed' WHERE id=?", h.id); run("UPDATE copies SET state='in box' WHERE id=? AND state='held'", h.copy) } }
  const card = (c) => ({ id: c.id, sku: c.sku, series: c.series, issue: c.issue, year: c.year, grade: c.grade, defects: c.defects, price: c.price, stage: c.state })
  const search = ({ q, grade } = {}) => { sweep(); const term = String(q ?? '').toLowerCase(); return all("SELECT * FROM copies WHERE state<>'sold' ORDER BY series, issue, price").filter((c) => (!term || c.series.toLowerCase().includes(term)) && (!grade || GRADES.indexOf(c.grade) <= GRADES.indexOf(grade))).map(card) }
  const copy = (cid) => { const c = get('SELECT * FROM copies WHERE id=?', String(cid)); must(c, 'Copy not found', 404); return c }
  // Tell everyone whose want list this copy satisfies.
  const match = (c) => { let n = 0; for (const w of all('SELECT * FROM wants WHERE lower(series)=lower(?) AND issue=?', c.series, c.issue)) { if (GRADES.indexOf(c.grade) > GRADES.indexOf(w.lowest)) continue; notify(w.email, `${c.series} #${c.issue} is in: ${c.grade}`, `${c.defects}. /?mine=${w.token}`); run('UPDATE wants SET told=? WHERE id=?', today(), w.id); n++ } return n }
  // One link per email holds both their holds and their want list.
  const tokenFor = (to) => get('SELECT token FROM holds WHERE email=?', to)?.token ?? get('SELECT token FROM wants WHERE email=?', to)?.token ?? id() + id()

  const hold = (b) => tx(() => { sweep(); const c = copy(b.copy), to = email(b.email); must(c.state === 'in box', 'Someone got there first', 409); must(get("SELECT COUNT(*) n FROM holds WHERE email=? AND state='held'", to).n < 5, 'Five copies on hold at most', 409); const known = get('SELECT 1 FROM holds WHERE email=?', to) || get('SELECT 1 FROM wants WHERE email=?', to); const token = tokenFor(to); run('INSERT INTO holds(id,token,copy,name,email,until) VALUES(?,?,?,?,?,?)', id(), token, c.id, str(b.name, 'Name', 60), to, new Date(now().getTime() + Number(setting('holdDays')) * 864e5).toISOString()); run("UPDATE copies SET state='held' WHERE id=?", c.id); notify(to, `${c.series} #${c.issue} is held for you`, `/?mine=${token}`); emit('copy.held', { sku: c.sku }); return known ? { emailed: true } : { token } })
  const want = (b) => { const to = email(b.email); must(GRADES.includes(b.lowest), 'Pick the lowest grade you would take'); const known = get('SELECT 1 FROM holds WHERE email=?', to) || get('SELECT 1 FROM wants WHERE email=?', to); const token = tokenFor(to); run('INSERT INTO wants(id,token,email,series,issue,lowest) VALUES(?,?,?,?,?,?) ON CONFLICT(email,series,issue) DO UPDATE SET lowest=excluded.lowest', id(), token, to, str(b.series, 'Series', 80), int(b.issue, 'Issue', 0, 100000), b.lowest); notify(to, 'Your want list', `/?mine=${token}`); return known ? { emailed: true } : { token } }
  const mine = (t) => { sweep(); const holds = all("SELECT h.id hold, h.state hold_state, h.until, c.series, c.issue, c.grade, c.defects, c.price FROM holds h JOIN copies c ON c.id=h.copy WHERE h.token=? AND h.state='held'", t), wants = all('SELECT id, series, issue, lowest, told FROM wants WHERE token=?', t); must(holds.length || wants.length || get('SELECT 1 FROM holds WHERE token=?', t), 'Nothing here', 404); return { shop: setting('shop'), currency: setting('currency'), holds, wants } }
  const sell = (cid, b, user) => tx(() => { sweep(); const c = copy(cid); must(c.state !== 'sold', 'Already sold', 409); const price = int(b.price ?? c.price, 'Price', 0, 1e8); run("UPDATE copies SET state='sold', sold_price=?, sold_at=? WHERE id=?", price, today(), c.id); run("UPDATE holds SET state='bought' WHERE copy=? AND state='held'", c.id); audit(user.name, `${c.sku} sold ${price}`); emit('copy.sold', { sku: c.sku, price }) })
  const add = (b) => tx(() => { must(GRADES.includes(b.grade), 'Pick a grade'); const defects = str(b.defects, 'Defects (write "No defects found" if none)', 300); const sku = 'CV' + (1001 + get('SELECT COUNT(*) n FROM copies').n), cid = id(); run('INSERT INTO copies(id,sku,series,issue,year,grade,defects,price,cost,box) VALUES(?,?,?,?,?,?,?,?,?,?)', cid, sku, str(b.series, 'Series', 80), int(b.issue, 'Issue', 0, 100000), int(b.year, 'Year', 1900, 2100), b.grade, defects, int(b.price, 'Price', 0, 1e8), int(b.cost || 0, 'Cost', 0, 1e8), str(b.box, 'Box', 20)); return { sku, told: match(copy(cid)) } })

  route('GET', '/api/stock', 'staff', () => { sweep(); const month = today().slice(0, 7); return { currency: setting('currency'), grades: GRADES, copies: all("SELECT * FROM copies ORDER BY state='sold', series, issue LIMIT 500").map((c) => ({ ...c, held_by: c.state === 'held' ? get("SELECT name FROM holds WHERE copy=? AND state='held'", c.id)?.name : null })), wants: all('SELECT series, issue, COUNT(*) n FROM wants GROUP BY lower(series), issue ORDER BY n DESC LIMIT 50'), offers: all('SELECT * FROM offers ORDER BY rowid DESC'), takings: get("SELECT COALESCE(SUM(sold_price),0) n FROM copies WHERE state='sold' AND sold_at>=?", month).n, margin: get("SELECT COALESCE(SUM(sold_price-cost),0) n FROM copies WHERE state='sold' AND sold_at>=?", month).n } })
  route('POST', '/api/copies', 'staff', ({ body }) => add(body))
  route('POST', '/api/copies/:id/sell', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/offers/:id', 'owner', ({ params, body, user }) => { const o = get('SELECT * FROM offers WHERE id=?', params.id); must(o && o.state === 'new', 'Already answered', 409); const amount = int(body.offer || 0, 'Offer', 0, 1e8); run('UPDATE offers SET state=?, offer=? WHERE id=?', amount ? 'offered' : 'declined', amount, o.id); notify(o.email, amount ? 'Our offer for your comics' : 'About your comics', amount ? `We can offer ${(amount / 100).toFixed(2)}, subject to seeing them.` : 'Not for us this time, thank you.'); audit(user.name, `offer ${amount}`) })

  route('GET', '/api/public/stock', 'anyone', ({ query }) => ({ shop: setting('shop'), currency: setting('currency'), holdDays: Number(setting('holdDays')), grades: GRADES, copies: search(query) }))
  route('POST', '/api/public/hold', 'anyone', ({ body, req }) => { limit('comic:' + req.socket.remoteAddress, 15); return hold(body) })
  route('POST', '/api/public/want', 'anyone', ({ body, req }) => { limit('want:' + req.socket.remoteAddress, 15); return want(body) })
  route('POST', '/api/public/sellus', 'anyone', ({ body, req }) => { limit('sell:' + req.socket.remoteAddress, 5); run('INSERT INTO offers(id,name,email,what,count,at) VALUES(?,?,?,?,?,?)', id(), str(body.name, 'Name', 60), email(body.email), str(body.what, 'What have you got', 600), int(body.count, 'How many', 1, 100000), today()) })
  route('GET', '/api/public/mine/:token', 'anyone', ({ params }) => mine(params.token))
  route('POST', '/api/public/mine/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 30); mine(params.token); if (body.action === 'release') tx(() => { const h = get("SELECT * FROM holds WHERE id=? AND token=? AND state='held'", String(body.hold), params.token); must(h, 'Not found', 404); run("UPDATE holds SET state='released' WHERE id=?", h.id); run("UPDATE copies SET state='in box' WHERE id=?", h.copy) }); else { must(body.action === 'unwant', 'Unknown action'); must(run('DELETE FROM wants WHERE id=? AND token=?', String(body.want), params.token).changes, 'Not found', 404) } return mine(params.token) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'search_back_issues', description: 'Comics in stock by series and minimum grade, with defects', inputSchema: object({ q: { type: 'string' }, grade: { type: 'string' } }), run: (a) => search(a).map(({ id: _, ...c }) => c) },
    { name: 'most_wanted', description: 'Issues people want that are not in stock', inputSchema: object({}), run: () => all('SELECT series, issue, COUNT(*) n FROM wants GROUP BY lower(series), issue ORDER BY n DESC').filter((w) => !get("SELECT 1 FROM copies WHERE lower(series)=lower(?) AND issue=? AND state<>'sold'", w.series, w.issue)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Comicvault is running: http://localhost:${await build().listen()}`)
