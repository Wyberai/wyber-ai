// Scrubclub: laundry collected from your door. Timed collection rounds with a
// bag limit, a price list by item and by kilo, bags tracked through each stage
// with their counts, and a driver's route in street order.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, from_hour INTEGER NOT NULL, to_hour INTEGER NOT NULL, bags INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS prices(id TEXT PRIMARY KEY, item TEXT UNIQUE NOT NULL, unit TEXT NOT NULL, price INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, tag TEXT UNIQUE NOT NULL, round TEXT NOT NULL REFERENCES rounds(id), date TEXT NOT NULL, street TEXT NOT NULL, house TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, bags INTEGER NOT NULL, notes TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', lines TEXT, pieces INTEGER, total INTEGER, back_date TEXT, paid TEXT);
CREATE TABLE IF NOT EXISTS log(job TEXT NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL);
`
export const STAGES = ['booked', 'collected', 'washing', 'ready', 'delivered']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'scrubclub', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3126), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { club: 'Scrubclub', currency: 'USD', minimum: '1200', turnaround: '2' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM rounds').length) return
      for (const [n, a, b, c] of [['Early', 7, 9, 16], ['Lunch', 12, 14, 10], ['Evening', 18, 20, 16]]) run('INSERT INTO rounds VALUES(?,?,?,?,?)', id(), n, a, b, c)
      for (const [n, u, p] of [['Wash and fold', 'kg', 380], ['Shirt, pressed', 'each', 290], ['Duvet', 'each', 1600], ['Suit, two piece', 'each', 1400], ['Bedding set', 'each', 900]]) run('INSERT INTO prices(id,item,unit,price) VALUES(?,?,?,?)', id(), n, u, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'minimum', 'turnaround'] })
  const today = () => isoDay(now())
  const Sunday = (d) => new Date(d + 'T12:00:00Z').getUTCDay() === 0

  const used = (rid, date) => get("SELECT COALESCE(SUM(bags),0) n FROM jobs WHERE round=? AND date=? AND state<>'cancelled'", rid, date).n
  const slots = () => { const rounds = all('SELECT * FROM rounds ORDER BY from_hour'); const out = []; for (let i = 0; i < 10 && out.length < 18; i++) { const date = addDays(today(), i); if (Sunday(date)) continue; for (const r of rounds) { if (i === 0 && now().getHours() >= r.from_hour - 1) continue; const left = r.bags - used(r.id, date); out.push({ round: r.id, name: r.name, from: r.from_hour, to: r.to_hour, date, left, stage: left <= 0 ? 'busy' : 'available' }) } } return out }
  const job = (j) => { const x = get('SELECT j.*, r.name round_name, r.from_hour, r.to_hour FROM jobs j JOIN rounds r ON r.id=j.round WHERE j.id=?', String(j)); must(x, 'Job not found', 404); return x }
  const note = (jid, what, who) => run('INSERT INTO log VALUES(?,?,?,?)', jid, what, who, now().toISOString())

  const book = (b) => tx(() => { const bags = int(b.bags, 'Bags', 1, 5); const s = slots().find((x) => x.round === b.round && x.date === b.date); must(s, 'That collection time has gone', 409); must(s.left >= bags, 'That round is full', 409); const jid = id(), token = id() + id(), tag = 'SC' + String(get('SELECT COUNT(*) n FROM jobs').n + 2001), to = email(b.email); run('INSERT INTO jobs(id,token,tag,round,date,street,house,name,email,phone,bags,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', jid, token, tag, s.round, s.date, str(b.street, 'Street', 80), str(b.house, 'House or flat', 20), str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), bags, text(b.notes, 200)); note(jid, 'booked', 'customer'); notify(to, `${tag}: collection ${s.date}, ${s.from}-${s.to}`, `/?bag=${token}`); emit('collection.booked', { tag, date: s.date }); return { token, tag } })
  // At the shop the bag is counted and priced; that count travels with it.
  const price = (j, lines) => { let total = 0; const out = []; for (const [pid, q] of Object.entries(lines ?? {})) { const qty = Number(q); if (!qty) continue; const p = get('SELECT * FROM prices WHERE id=?', pid); must(p, 'Unknown item'); must(qty > 0 && qty <= 200 && (p.unit === 'kg' || Number.isInteger(qty)), 'Check the quantity'); const amount = Math.round(qty * p.price); total += amount; out.push({ item: p.item, unit: p.unit, qty, amount }) } must(out.length, 'Count at least one thing'); return { out, total: Math.max(total, Number(setting('minimum'))) } }
  const advance = (jid, b, user) => tx(() => { const j = job(jid); const next = STAGES[STAGES.indexOf(j.state) + 1]; must(next, 'Nothing more to do', 409); must(b.to === next, `Next is ${next}`, 409); if (next === 'washing') { const p = price(j, b.lines); const pieces = int(b.pieces, 'Pieces counted', 1, 500); run('UPDATE jobs SET lines=?, pieces=?, total=?, back_date=? WHERE id=?', JSON.stringify(p.out), pieces, p.total, addDays(today(), Number(setting('turnaround'))), j.id); notify(j.email, `${j.tag}: ${pieces} pieces, ${(p.total / 100).toFixed(2)}`, `/?bag=${j.token}`) } if (next === 'ready') must(int(b.pieces, 'Pieces counted', 1, 500) === j.pieces, `Count again: ${j.pieces} went in`, 409); run('UPDATE jobs SET state=? WHERE id=?', next, j.id); note(j.id, next, user.name); if (next === 'delivered') notify(j.email, `${j.tag} is at your door`, ''); audit(user.name, `${j.tag} ${next}`) })
  const cancel = (j) => { must(j.state === 'booked' && j.date >= today(), 'Too late to cancel', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id); note(j.id, 'cancelled', 'customer') }
  const jobs = () => all("SELECT j.id FROM jobs j WHERE j.state NOT IN ('delivered','cancelled') OR (j.state='delivered' AND j.paid IS NULL) ORDER BY j.date, j.street, j.house").map((r) => { const { token, ...x } = job(r.id); return { ...x, lines: x.lines ? JSON.parse(x.lines) : [] } })
  // Collections and drop-offs for a day, street by street.
  const routeFor = (date) => jobs().filter((j) => (j.state === 'booked' && j.date === date) || (j.state === 'ready' && j.back_date <= date)).map((j) => ({ id: j.id, tag: j.tag, what: j.state === 'booked' ? 'collect' : 'deliver', street: j.street, house: j.house, name: j.name, phone: j.phone, bags: j.bags, notes: j.notes, round: j.round_name, from: j.from_hour })).sort((a, b) => a.from - b.from || a.street.localeCompare(b.street) || a.house.localeCompare(b.house, undefined, { numeric: true }))

  route('GET', '/api/shop', 'staff', ({ query }) => ({ today: today(), currency: setting('currency'), jobs: jobs(), route: routeFor(query.date ? day(query.date) : today()), prices: all('SELECT * FROM prices WHERE live=1 ORDER BY item'), rounds: all('SELECT * FROM rounds ORDER BY from_hour') }))
  route('POST', '/api/jobs/:id/advance', 'staff', ({ params, body, user }) => advance(params.id, body, user))
  route('POST', '/api/jobs/:id/paid', 'staff', ({ params, user }) => { const r = run('UPDATE jobs SET paid=? WHERE id=? AND paid IS NULL AND total IS NOT NULL', today(), params.id); must(r.changes, 'Nothing to pay', 409); audit(user.name, 'payment received') })
  route('POST', '/api/prices', 'owner', ({ body }) => { must(['kg', 'each'].includes(body.unit), 'By kg or each'); run('INSERT INTO prices(id,item,unit,price) VALUES(?,?,?,?) ON CONFLICT(item) DO UPDATE SET unit=excluded.unit, price=excluded.price, live=1', id(), str(body.item, 'Item', 60), body.unit, int(body.price, 'Price', 0, 1e7)) })
  route('POST', '/api/rounds', 'owner', ({ body }) => { const a = int(body.from_hour, 'From', 0, 23), b = int(body.to_hour, 'To', 1, 24); must(b > a, 'Ends after it starts'); run('INSERT INTO rounds VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET from_hour=excluded.from_hour, to_hour=excluded.to_hour, bags=excluded.bags', id(), str(body.name, 'Round', 30), a, b, int(body.bags, 'Bags', 0, 500)) })

  route('GET', '/api/public/book', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), minimum: Number(setting('minimum')), prices: all('SELECT item, unit, price FROM prices WHERE live=1 ORDER BY item'), slots: slots() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('wash:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const j = get('SELECT id FROM jobs WHERE token=?', t); must(j, 'That link does not work', 404); return job(j.id) }
  const view = (j) => ({ club: setting('club'), currency: setting('currency'), tag: j.tag, date: j.date, from: j.from_hour, to: j.to_hour, bags: j.bags, state: j.state, pieces: j.pieces, total: j.total, lines: j.lines ? JSON.parse(j.lines) : [], back: j.back_date, paid: !!j.paid, log: all('SELECT what, at FROM log WHERE job=? ORDER BY rowid', j.id) })
  route('GET', '/api/public/bag/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/bag/:token/cancel', 'anyone', ({ params }) => { const j = byToken(params.token); cancel(j); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'driver_route', description: 'Collections and deliveries for a day (YYYY-MM-DD)', inputSchema: object({ date: { type: 'string' } }), run: (a) => routeFor(a.date ? day(a.date) : today()).map(({ id: _, ...r }) => r) },
    { name: 'bags_in_shop', description: 'Bags being processed', inputSchema: object({}), run: () => jobs().filter((j) => ['collected', 'washing', 'ready'].includes(j.state)).map((j) => ({ tag: j.tag, state: j.state, pieces: j.pieces, due_back: j.back_date })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Scrubclub is running: http://localhost:${await build().listen()}`)
