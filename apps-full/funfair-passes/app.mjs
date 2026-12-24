// Funfair Passes: skip the ticket window. Dated passes with a daily cap, a
// signed code per pass so it cannot be forged, a gate that admits once, ride
// credits that are spent at each ride, and refunds only for unused passes.
import { createHmac, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kinds(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, credits INTEGER NOT NULL, per_day INTEGER NOT NULL, ends TEXT);
CREATE TABLE IF NOT EXISTS rides(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, cost INTEGER NOT NULL, min_cm INTEGER NOT NULL DEFAULT 0, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'reserved', at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS passes(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), code TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, credits INTEGER NOT NULL, price INTEGER NOT NULL, entered TEXT, void INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS taps(id TEXT PRIMARY KEY, pass TEXT NOT NULL, ride TEXT NOT NULL, cost INTEGER NOT NULL, at TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'funfair-passes', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3154), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { fair: 'Funfair Passes', currency: 'USD', secret: randomBytes(24).toString('hex') })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM kinds').length) {
        for (const [n, p, c, d] of [['Entry only', 800, 0, 500], ['Ten rides', 2400, 10, 300], ['All day', 3900, 30, 150]]) run('INSERT INTO kinds(id,name,price,credits,per_day) VALUES(?,?,?,?,?)', id(), n, p, c, d)
        for (const [n, c, h] of [['Carousel', 1, 0], ['Waltzer', 2, 110], ['Big wheel', 2, 0], ['Drop tower', 3, 140]]) run('INSERT INTO rides(id,name,cost,min_cm) VALUES(?,?,?,?)', id(), n, c, h)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['fair', 'currency'] })
  const today = () => isoDay(now())
  const sign = (s) => createHmac('sha256', setting('secret')).update(s).digest('hex').slice(0, 6).toUpperCase()
  const newCode = () => { const body = randomBytes(4).toString('hex').toUpperCase(); return `${body}-${sign(body)}` }
  const read = (raw) => { const code = String(raw ?? '').trim().toUpperCase(); const [body, mac] = code.split('-'); must(body && mac === sign(body), 'Not one of our passes', 404); const p = get('SELECT p.*, k.name kind_name, o.state order_state FROM passes p JOIN kinds k ON k.id=p.kind JOIN orders o ON o.id=p.order_id WHERE p.code=?', code); must(p, 'Not one of our passes', 404); return p }

  const sold = (kind, date) => get('SELECT COUNT(*) n FROM passes WHERE kind=? AND date=? AND void=0', kind, date).n
  const kinds = (date) => all('SELECT * FROM kinds ORDER BY price').map((k) => { const ended = !!k.ends && date > k.ends; const left = ended ? 0 : Math.max(0, k.per_day - sold(k.id, date)); return { id: k.id, name: k.name, price: k.price, credits: k.credits, per_day: k.per_day, ends: k.ends, left, stage: ended ? 'ended' : left === 0 ? 'sold out' : left <= k.per_day * 0.1 ? 'limited' : 'on sale' } })
  const buy = (b) => tx(() => { const date = day(b.date); must(date >= today() && date <= addDays(today(), 120), 'Choose a day in the next four months'); const want = Object.entries(b.passes ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose a pass'); const list = kinds(date); const lines = want.map(([kid, q]) => { const k = list.find((x) => x.id === kid); must(k, 'Unknown pass', 404); const qty = int(q, 'How many', 1, 12); must(qty <= k.left, k.left ? `Only ${k.left} ${k.name} left that day` : `${k.name} is ${k.stage} that day`, 409); return { k, qty } }); const oid = id(), token = id() + id(), to = email(b.email), total = lines.reduce((s, l) => s + l.qty * l.k.price, 0); run('INSERT INTO orders(id,token,name,email,date,total,at) VALUES(?,?,?,?,?,?,?)', oid, token, str(b.name, 'Name', 60), to, date, total, today()); for (const { k, qty } of lines) for (let i = 0; i < qty; i++) run('INSERT INTO passes(id,order_id,code,kind,date,credits,price) VALUES(?,?,?,?,?,?,?)', id(), oid, newCode(), k.id, date, k.credits, k.price); notify(to, `Your passes for ${date}`, `/?order=${token}`); emit('passes.reserved', { date, count: lines.reduce((s, l) => s + l.qty, 0) }); return { token, total } })
  const pay = (oid, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state === 'reserved', 'Nothing to take', 409); run("UPDATE orders SET state='paid' WHERE id=?", o.id); audit(user.name, `payment ${o.total}`) })
  // One pass, one entry.
  const enter = (b, user) => tx(() => { const p = read(b.code); must(!p.void, 'This pass was cancelled', 409); must(p.date === today(), `This pass is for ${p.date}`, 409); must(p.order_state === 'paid', 'Not paid: send them to the window', 402); must(!p.entered, `Already used to get in at ${p.entered?.slice(11, 16)}`, 409); run('UPDATE passes SET entered=? WHERE id=?', `${today()}T${now().toTimeString().slice(0, 8)}`, p.id); audit(user.name, 'gate entry'); return { kind: p.kind_name, credits: p.credits } })
  const tap = (b, user) => tx(() => { const p = read(b.code); const r = get('SELECT * FROM rides WHERE id=?', String(b.ride)); must(r, 'Ride not found', 404); must(!r.closed, `${r.name} is closed`, 409); must(p.entered && p.date === today() && !p.void, 'Not checked in today', 409); must(p.credits >= r.cost, `Needs ${r.cost} credits, has ${p.credits}`, 402); must(!r.min_cm || Number(b.height) >= r.min_cm, `Riders must be ${r.min_cm} cm or taller: measure them`, 409); run('UPDATE passes SET credits=credits-? WHERE id=?', r.cost, p.id); const tid = id(); run('INSERT INTO taps(id,pass,ride,cost,at) VALUES(?,?,?,?,?)', tid, p.id, r.id, r.cost, `${today()} ${now().toTimeString().slice(0, 8)}`); audit(user.name, `ride ${r.name}`); return { tap: tid, left: p.credits - r.cost } })
  const undo = (tid, user) => tx(() => { const t = get('SELECT * FROM taps WHERE id=? AND undone=0', String(tid)); must(t, 'Nothing to undo', 404); run('UPDATE taps SET undone=1 WHERE id=?', t.id); run('UPDATE passes SET credits=credits+? WHERE id=?', t.cost, t.pass); audit(user.name, 'ride refunded') })
  const refund = (o) => tx(() => { must(o.state !== 'refunded' && o.state !== 'cancelled', 'Already cancelled', 409); must(!get('SELECT 1 FROM passes WHERE order_id=? AND entered IS NOT NULL', o.id), 'A pass has been used', 409); must(o.date > today(), 'Too late on the day', 409); run('UPDATE orders SET state=? WHERE id=?', o.state === 'paid' ? 'refunded' : 'cancelled', o.id); run('UPDATE passes SET void=1 WHERE order_id=?', o.id); notify(o.email, 'Your passes are cancelled', o.state === 'paid' ? 'Your money is on its way back.' : 'Nothing was taken.'); emit('passes.cancelled', { date: o.date }) })

  const summary = () => { const t = today(); return { date: t, inside: get('SELECT COUNT(*) n FROM passes WHERE date=? AND entered IS NOT NULL', t).n, expected: get('SELECT COUNT(*) n FROM passes WHERE date=? AND void=0', t).n, takings: get("SELECT COALESCE(SUM(total),0) n FROM orders WHERE date=? AND state='paid'", t).n, rides: all('SELECT r.id, r.name, r.cost, r.min_cm, r.closed, (SELECT COUNT(*) FROM taps x WHERE x.ride=r.id AND x.undone=0 AND x.at LIKE ?) rode FROM rides r ORDER BY r.name', t + '%') } }
  route('GET', '/api/gate', 'staff', ({ query }) => ({ ...summary(), currency: setting('currency'), kinds: kinds(query.date ? day(query.date) : today()), orders: all("SELECT o.id, o.name, o.email, o.date, o.total, o.state, (SELECT COUNT(*) FROM passes p WHERE p.order_id=o.id) passes FROM orders o WHERE o.date>=? ORDER BY o.date, o.rowid DESC LIMIT 200", today()) }))
  route('POST', '/api/gate/enter', 'staff', ({ body, user }) => enter(body, user))
  route('POST', '/api/gate/ride', 'staff', ({ body, user }) => tap(body, user))
  route('POST', '/api/taps/:id/undo', 'staff', ({ params, user }) => undo(params.id, user))
  route('POST', '/api/orders/:id/paid', 'staff', ({ params, user }) => pay(params.id, user))
  route('POST', '/api/rides/:id/closed', 'staff', ({ params, body, user }) => { const r = run('UPDATE rides SET closed=? WHERE id=?', body.closed ? 1 : 0, params.id); must(r.changes, 'Ride not found', 404); audit(user.name, body.closed ? 'ride closed' : 'ride reopened') })
  route('POST', '/api/kinds', 'owner', ({ body }) => { run('INSERT INTO kinds(id,name,price,credits,per_day,ends) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, credits=excluded.credits, per_day=excluded.per_day, ends=excluded.ends', id(), str(body.name, 'Pass', 60), int(body.price, 'Price', 0, 1e7), int(body.credits, 'Ride credits', 0, 200), int(body.per_day, 'A day', 0, 1e5), body.ends ? day(body.ends, 'Ends') : null) })
  route('POST', '/api/rides', 'owner', ({ body }) => { run('INSERT INTO rides(id,name,cost,min_cm) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET cost=excluded.cost, min_cm=excluded.min_cm', id(), str(body.name, 'Ride', 60), int(body.cost, 'Credits', 1, 20), int(body.min_cm || 0, 'Height', 0, 220)) })

  route('GET', '/api/public/passes', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : today(); return { fair: setting('fair'), currency: setting('currency'), today: today(), date, kinds: kinds(date).filter((k) => k.stage !== 'ended').map(({ per_day, ends, left, ...k }) => ({ ...k, left: Math.min(left, 12) })), rides: all('SELECT name, cost, min_cm, closed FROM rides ORDER BY cost') } })
  route('POST', '/api/public/buy', 'anyone', ({ body, req }) => { limit('fair:' + req.socket.remoteAddress, 10); return buy(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ fair: setting('fair'), currency: setting('currency'), name: o.name, date: o.date, total: o.total, state: o.state, canCancel: ['reserved', 'paid'].includes(o.state) && o.date > today() && !get('SELECT 1 FROM passes WHERE order_id=? AND entered IS NOT NULL', o.id), passes: all('SELECT p.code, p.credits, p.entered, p.void, k.name kind FROM passes p JOIN kinds k ON k.id=p.kind WHERE p.order_id=?', o.id) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { const o = byToken(params.token); refund(o); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'availability', description: 'Passes on sale for a date, with how many are left', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => kinds(day(a.date)).map(({ id: _, ...k }) => k) },
    { name: 'today', description: 'People inside, expected and rides taken today', inputSchema: object({}), run: () => { const s = summary(); return { inside: s.inside, expected: s.expected, rides: s.rides.map((r) => ({ name: r.name, rode: r.rode, closed: !!r.closed })) } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Funfair Passes is running: http://localhost:${await build().listen()}`)
