// Kettle and Crumb: a bakery that takes reservations for tomorrow's bake. A
// batch per day, an evening cut-off, pickup by code, and waste recorded so the
// next batch can be sized.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS bakes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, batch INTEGER NOT NULL, days TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS plan(date TEXT NOT NULL, bake TEXT NOT NULL, qty INTEGER NOT NULL, sold_walkin INTEGER NOT NULL DEFAULT 0, wasted INTEGER, PRIMARY KEY(date, bake));
CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, code TEXT NOT NULL, token TEXT UNIQUE NOT NULL, date TEXT NOT NULL, bake TEXT NOT NULL REFERENCES bakes(id), qty INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held');
`
export const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kettle-and-crumb', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3102), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { bakery: 'Kettle & Crumb', currency: 'USD', cutoff: '20', most: '4' })
      if (process.env.SAMPLE !== 'off') for (const [n, a, p, q, d] of [['Country sourdough', '48 hour ferment', 700, 20, '0123456'], ['Seeded rye', 'Dense and dark', 750, 8, '135'], ['Cardamom buns', 'Box of four', 1100, 10, '56'], ['Butter croissant', 'Laminated overnight', 380, 30, '0123456'], ['Focaccia slab', 'Rosemary, sea salt', 900, 6, '24']]) run('INSERT OR IGNORE INTO bakes VALUES(?,?,?,?,?,?)', id(), n, a, p, q, d)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['bakery', 'currency', 'cutoff', 'most'] })
  const today = () => isoDay(now())
  // Reservations for tomorrow close in the evening, then the next open day is the day after.
  const bakeDay = () => addDays(today(), now().getHours() >= Number(setting('cutoff')) ? 2 : 1)

  const bake = (b) => { const x = get('SELECT * FROM bakes WHERE id=?', String(b)); must(x, 'Bake not found', 404); return x }
  const planned = (date, b) => get('SELECT * FROM plan WHERE date=? AND bake=?', date, b.id) ?? { qty: b.days.includes(String(weekday(date))) ? b.batch : 0, sold_walkin: 0, wasted: null }
  const held = (date, bid) => get("SELECT COALESCE(SUM(qty),0) n FROM holds WHERE date=? AND bake=? AND state<>'cancelled'", date, bid).n
  const sheet = (date) => all('SELECT * FROM bakes ORDER BY name').map((b) => { const p = planned(date, b), h = held(date, b.id); const left = Math.max(0, p.qty - h - p.sold_walkin); return { id: b.id, name: b.name, about: b.about, price: b.price, baking: p.qty, held: h, walkin: p.sold_walkin, wasted: p.wasted, left, stage: left === 0 ? 'sold out' : left <= Math.max(2, p.qty / 4) ? 'selling fast' : 'fresh' } })
  const ensure = (date, b) => { const p = planned(date, b); run('INSERT OR IGNORE INTO plan(date,bake,qty) VALUES(?,?,?)', date, b.id, p.qty) }

  const reserve = (body) => tx(() => {
    const date = bakeDay(), b = bake(body.bake), qty = int(body.qty, 'How many', 1, Number(setting('most'))), to = email(body.email)
    const row = sheet(date).find((x) => x.id === b.id)
    must(row.baking > 0, `No ${b.name} that day`, 409); must(row.left >= qty, row.left ? `Only ${row.left} left` : 'Sold out', 409)
    const mine = get("SELECT COALESCE(SUM(qty),0) n FROM holds WHERE date=? AND bake=? AND email=? AND state<>'cancelled'", date, b.id, to).n
    must(mine + qty <= Number(setting('most')), `Up to ${setting('most')} of each per person`, 409)
    const code = id().replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase(), token = id() + id()
    run('INSERT INTO holds(id,code,token,date,bake,qty,name,email) VALUES(?,?,?,?,?,?,?,?)', id(), code, token, date, b.id, qty, str(body.name, 'Name', 60), to)
    notify(to, `Reserved: ${qty} × ${b.name} for ${date}`, `Code ${code}\n/?hold=${token}`); emit('bread.reserved', { date, bake: b.name, qty })
    return { token, code, date }
  })
  const setQty = (date, bid, qty) => tx(() => { const b = bake(bid); const n = int(qty, 'How many to bake', 0, 2000); const taken = held(date, b.id); must(n >= taken, `${taken} are already reserved`, 409); ensure(date, b); run('UPDATE plan SET qty=? WHERE date=? AND bake=?', n, date, b.id) })
  const count = (bid, body) => tx(() => { const b = bake(bid), date = today(); ensure(date, b); const row = sheet(date).find((x) => x.id === b.id); if (body.walkin != null) { const n = int(body.walkin, 'Sold over the counter', 1, 500); must(row.left >= n, `Only ${row.left} not reserved`, 409); run('UPDATE plan SET sold_walkin=sold_walkin+? WHERE date=? AND bake=?', n, date, b.id) } else run('UPDATE plan SET wasted=? WHERE date=? AND bake=?', int(body.wasted, 'Left over', 0, 2000), date, b.id) })
  // Suggest a batch from the last four same weekdays: what sold, plus a little more if it sold out.
  const suggest = (b, date) => { const past = []; for (let k = 1; k <= 4; k++) { const d = addDays(date, -7 * k); const p = get('SELECT * FROM plan WHERE date=? AND bake=?', d, b.id); if (p && p.wasted != null) past.push({ sold: p.qty - p.wasted, out: p.wasted === 0 }) } return past.length ? Math.ceil(past.reduce((a, x) => a + x.sold * (x.out ? 1.15 : 1), 0) / past.length) : null }

  route('GET', '/api/bakery', 'staff', () => { const next = bakeDay(); return { today: today(), next, currency: setting('currency'), counter: sheet(today()), tomorrow: sheet(next).map((x) => ({ ...x, suggest: suggest(bake(x.id), next) })), holds: all("SELECT h.id, h.code, h.date, h.qty, h.name, h.state, b.name bake FROM holds h JOIN bakes b ON b.id=h.bake WHERE h.date>=? AND h.state<>'cancelled' ORDER BY h.date, h.name", today()) } })
  route('POST', '/api/plan', 'staff', ({ body }) => setQty(day(body.date), body.bake, body.qty))
  route('POST', '/api/bakes/:id/count', 'staff', ({ params, body }) => count(params.id, body))
  route('POST', '/api/holds/:id/collected', 'staff', ({ params, user }) => { const r = run("UPDATE holds SET state='collected' WHERE id=? AND state='held' AND date<=?", params.id, today()); must(r.changes, 'Not waiting for collection today', 409); audit(user.name, 'handed over a reservation') })
  route('POST', '/api/bakes', 'owner', ({ body }) => { const days = [...new Set(String(body.days ?? '').replace(/[^0-6]/g, ''))].sort().join(''); must(days, 'Which weekdays? 0 is Sunday'); run('INSERT INTO bakes VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, batch=excluded.batch, days=excluded.days', id(), str(body.name, 'Name', 60), str(body.about, 'Description', 120), int(body.price, 'Price', 0, 1e7), int(body.batch, 'Usual batch', 1, 2000), days) })

  route('GET', '/api/public/bread', 'anyone', () => { const date = bakeDay(); return { bakery: setting('bakery'), currency: setting('currency'), date, cutoff: Number(setting('cutoff')), most: Number(setting('most')), bakes: sheet(date).filter((x) => x.baking > 0).map(({ id, name, about, price, left, stage }) => ({ id, name, about, price, left, stage })) } })
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('hold:' + req.socket.remoteAddress, 20); return reserve(body) })
  const byToken = (t) => { const x = get('SELECT h.*, b.name bake_name, b.price FROM holds h JOIN bakes b ON b.id=h.bake WHERE h.token=?', t); must(x, 'Reservation not found', 404); return x }
  const view = (x) => ({ bakery: setting('bakery'), currency: setting('currency'), code: x.code, date: x.date, qty: x.qty, bake: x.bake_name, total: x.qty * x.price, state: x.state, canCancel: x.state === 'held' && x.date >= bakeDay() })
  route('GET', '/api/public/hold/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/hold/:token/cancel', 'anyone', ({ params, req }) => { limit('uncancel:' + req.socket.remoteAddress, 10); const x = byToken(params.token); must(view(x).canCancel, 'Baking has started: it is yours to collect', 409); run("UPDATE holds SET state='cancelled' WHERE id=?", x.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'bake_sheet', description: 'What to bake for the next open day, with reservations', inputSchema: object({}), run: () => ({ date: bakeDay(), bakes: sheet(bakeDay()).map((x) => ({ name: x.name, baking: x.baking, reserved: x.held, suggested: suggest(bake(x.id), bakeDay()) })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kettle and Crumb is running: http://localhost:${await build().listen()}`)
