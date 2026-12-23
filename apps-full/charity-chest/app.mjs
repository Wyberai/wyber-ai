// Charity Chest: second-hand finds that fund care. Donated bags are logged to a
// donor, priced finds go out on the floor with a coloured week tag, reserves
// lapse, unsold stock rotates, and takings and tax-declared totals are clear.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS donors(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, declaration TEXT, token TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS finds(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, donor TEXT, title TEXT NOT NULL, section TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'out', out_date TEXT NOT NULL, sold TEXT, paid INTEGER);
CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, find TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, until TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held');
`
export const TAGS = ['red', 'blue', 'green', 'yellow']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'charity-chest', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3145), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Charity Chest', currency: 'USD', rotateWeeks: '4', holdDays: '2', cause: 'home care visits', unit: '1500' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'rotateWeeks', 'holdDays', 'cause', 'unit'] })
  const today = () => isoDay(now())
  const week = (d) => Math.floor((Date.parse(d + 'T12:00:00Z') / 864e5 + 3) / 7)
  const tagOf = (d) => TAGS[week(d) % TAGS.length]

  const sweep = () => { for (const h of all("SELECT * FROM holds WHERE state='held' AND until<?", today())) { run("UPDATE holds SET state='lapsed' WHERE id=?", h.id); run("UPDATE finds SET state='out' WHERE id=? AND state='held'", h.find) } }
  const finds = (where = '', ...args) => { sweep(); return all(`SELECT f.*, d.name donor_name FROM finds f LEFT JOIN donors d ON d.id=f.donor ${where} ORDER BY f.rowid DESC LIMIT 200`, ...args).map((f) => ({ ...f, tag: tagOf(f.out_date), weeks: week(today()) - week(f.out_date), stale: ['out', 'held'].includes(f.state) && week(today()) - week(f.out_date) >= Number(setting('rotateWeeks')) })) }
  const one = (fid) => { sweep(); const f = get('SELECT * FROM finds WHERE id=?', String(fid)); must(f, 'Find not found', 404); return f }

  const donor = (b) => { const to = email(b.email), had = get('SELECT * FROM donors WHERE email=?', to); const declared = b.declaration ? had?.declaration ?? today() : had?.declaration ?? null; if (had) { run('UPDATE donors SET name=?, declaration=? WHERE id=?', str(b.name, 'Name', 60), declared, had.id); return had.id } const did = id(), token = id() + id(); run('INSERT INTO donors VALUES(?,?,?,?,?)', did, str(b.name, 'Name', 60), to, declared, token); notify(to, `Thank you from ${setting('shop')}`, `See what your things raised: /?donor=${token}`); return did }
  const add = (b) => tx(() => { const did = b.email ? donor(b) : null; const code = 'CC' + String(get('SELECT COUNT(*) n FROM finds').n + 1001); run('INSERT INTO finds(id,code,donor,title,section,price,out_date) VALUES(?,?,?,?,?,?,?)', id(), code, did, str(b.title, 'What it is', 80), str(b.section, 'Section', 30), int(b.price, 'Price', 1, 1e7), today()); emit('find.added', { code }); return { code, tag: tagOf(today()) } })
  const sell = (fid, b, user) => tx(() => { const f = one(fid); must(['out', 'held'].includes(f.state), `This is ${f.state}`, 409); const paid = b.paid === undefined || b.paid === '' ? f.price : int(b.paid, 'Taken', 0, 1e7); must(paid <= f.price || b.extra, 'More than the ticket: tick that they gave extra', 409); run("UPDATE finds SET state='sold', sold=?, paid=? WHERE id=?", today(), paid, f.id); run("UPDATE holds SET state='collected' WHERE find=? AND state='held'", f.id); audit(user.name, `sold ${f.code} ${(paid / 100).toFixed(2)}`) })
  const hold = (b) => tx(() => { const f = one(b.find); must(f.state === 'out', 'Someone got there first', 409); const to = email(b.email); must(get("SELECT COUNT(*) n FROM holds WHERE email=? AND state='held'", to).n < 3, 'Three holds at a time', 409); const token = id() + id(), until = addDays(today(), Number(setting('holdDays'))); run('INSERT INTO holds(id,token,find,name,email,until) VALUES(?,?,?,?,?,?)', id(), token, f.id, str(b.name, 'Name', 60), to, until); run("UPDATE finds SET state='held' WHERE id=?", f.id); notify(to, `${f.title} is held until ${until}`, `Ask for ${f.code}. /?hold=${token}`); return { token, until } })
  const takings = (from) => { const rows = all("SELECT f.paid, d.declaration FROM finds f LEFT JOIN donors d ON d.id=f.donor WHERE f.state='sold' AND f.sold>=?", from); const total = rows.reduce((s, r) => s + r.paid, 0); return { sold: rows.length, total, declared: rows.filter((r) => r.declaration).reduce((s, r) => s + r.paid, 0), funds: Math.floor(total / Number(setting('unit'))) } }

  route('GET', '/api/shopfloor', 'staff', () => ({ today: today(), tag: tagOf(today()), currency: setting('currency'), cause: setting('cause'), finds: finds(), holds: all("SELECT h.name, h.email, h.until, f.code, f.title FROM holds h JOIN finds f ON f.id=h.find WHERE h.state='held' ORDER BY h.until"), week: takings(addDays(today(), -6)), month: takings(today().slice(0, 7) + '-01') }))
  route('POST', '/api/finds', 'staff', ({ body }) => add(body))
  route('POST', '/api/finds/:id/sell', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/finds/:id/retire', 'staff', ({ params, user }) => { const f = one(params.id); must(f.state === 'out', `This is ${f.state}`, 409); run("UPDATE finds SET state='rotated' WHERE id=?", f.id); audit(user.name, `rotated ${f.code}`) })
  route('POST', '/api/finds/:id/reprice', 'staff', ({ params, body, user }) => { const f = one(params.id); must(f.state === 'out', `This is ${f.state}`, 409); run('UPDATE finds SET price=?, out_date=? WHERE id=?', int(body.price, 'Price', 1, 1e7), today(), f.id); audit(user.name, `repriced ${f.code}`) })
  route('GET', '/api/donations', 'owner', () => all("SELECT d.name, d.email, d.declaration, COUNT(f.id) items, COALESCE(SUM(f.paid),0) raised FROM donors d LEFT JOIN finds f ON f.donor=d.id GROUP BY d.id ORDER BY raised DESC"))

  const publicFinds = () => finds("WHERE f.state IN ('out','held','sold')").slice(0, 80).map(({ donor, donor_name, paid, sold, stale, weeks, ...f }) => f)
  route('GET', '/api/public/finds', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), cause: setting('cause'), funds: takings(today().slice(0, 7) + '-01').funds, finds: publicFinds() }))
  route('POST', '/api/public/hold', 'anyone', ({ body, req }) => { limit('find:' + req.socket.remoteAddress, 10); return hold(body) })
  route('GET', '/api/public/hold/:token', 'anyone', ({ params }) => { sweep(); const x = get('SELECT h.until, h.state, f.title, f.code, f.price FROM holds h JOIN finds f ON f.id=h.find WHERE h.token=?', params.token); must(x, 'Hold not found', 404); return { shop: setting('shop'), currency: setting('currency'), ...x } })
  route('GET', '/api/public/donor/:token', 'anyone', ({ params }) => { const d = get('SELECT * FROM donors WHERE token=?', params.token); must(d, 'Not found', 404); const items = all('SELECT title, state, paid FROM finds WHERE donor=? ORDER BY rowid', d.id); return { shop: setting('shop'), currency: setting('currency'), cause: setting('cause'), name: d.name, declaration: d.declaration, items, raised: items.reduce((s, i) => s + (i.paid ?? 0), 0) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'on_the_floor', description: 'What is out for sale, with price and colour tag', inputSchema: object({ section: { type: 'string' } }), run: (a) => publicFinds().filter((f) => f.state === 'out' && (!a.section || f.section.toLowerCase() === String(a.section).toLowerCase())).map(({ id: _, ...f }) => f) },
    { name: 'takings', description: 'Sales this week and month, and stock due to rotate', inputSchema: object({}), run: () => ({ week: takings(addDays(today(), -6)), month: takings(today().slice(0, 7) + '-01'), rotate: finds().filter((f) => f.stale).map((f) => ({ code: f.code, title: f.title, weeks: f.weeks })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Charity Chest is running: http://localhost:${await build().listen()}`)
