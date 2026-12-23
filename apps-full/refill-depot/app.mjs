// Refill Depot: bring a jar, pay by weight. Containers carry their own empty
// weight (tare), sales are priced on the difference, bulk bins go down as they
// are dispensed, refills of bins keep a batch and best-before, and jars earn a
// reward.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS goods(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, per_kg INTEGER NOT NULL, capacity INTEGER NOT NULL, grams INTEGER NOT NULL DEFAULT 0, batch TEXT NOT NULL DEFAULT '', best_before TEXT, allergens TEXT NOT NULL DEFAULT 'none');
CREATE TABLE IF NOT EXISTS jars(code TEXT PRIMARY KEY, tare INTEGER NOT NULL, owner TEXT, fills INTEGER NOT NULL DEFAULT 0, saved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, credit INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, day TEXT NOT NULL, at TEXT NOT NULL, member TEXT, lines TEXT NOT NULL, total INTEGER NOT NULL, credit_used INTEGER NOT NULL, method TEXT NOT NULL, voided INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS intake(id TEXT PRIMARY KEY, goods TEXT NOT NULL, grams INTEGER NOT NULL, batch TEXT NOT NULL, best_before TEXT, supplier TEXT NOT NULL, day TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'refill-depot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3157), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Refill Depot', currency: 'USD', rewardEvery: '10', reward: '300' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM goods').length) for (const [n, k, p, c, g, a] of [['Porridge oats', 'Dry', 320, 20000, 16000, 'gluten'], ['Red lentils', 'Dry', 480, 15000, 3000, 'none'], ['Roasted almonds', 'Dry', 2400, 8000, 6000, 'nuts'], ['Olive oil', 'Liquid', 1600, 20000, 12000, 'none'], ['Laundry liquid', 'Household', 420, 25000, 0, 'none']]) run('INSERT INTO goods(id,name,kind,per_kg,capacity,grams,allergens) VALUES(?,?,?,?,?,?,?)', id(), n, k, p, c, g, a)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'rewardEvery', 'reward'] })
  const today = () => isoDay(now())
  const stage = (g) => (g.grams <= 0 ? 'empty' : g.grams <= g.capacity * 0.2 ? 'running low' : 'full')
  const goods = () => all('SELECT * FROM goods ORDER BY kind, name').map((g) => ({ ...g, stage: stage(g), expired: !!g.best_before && g.best_before < today() }))
  const one = (gid) => { const g = get('SELECT * FROM goods WHERE id=?', String(gid)); must(g, 'Item not found', 404); return g }
  const jar = (code) => get('SELECT * FROM jars WHERE code=?', String(code).trim().toUpperCase())

  // The customer pays for what is in the jar, never for the jar.
  const line = (l) => { const g = one(l.goods); const code = String(l.jar ?? '').trim().toUpperCase(); const known = code ? jar(code) : null; must(!code || known || l.tare !== undefined, 'New jar: weigh it empty first'); const tare = known ? known.tare : int(l.tare ?? 0, 'Empty weight', 0, 5000); const gross = int(l.gross, 'Full weight', 1, 30000); const net = gross - tare; must(net > 0, 'The full weight is less than the empty jar'); must(!g.best_before || g.best_before >= today(), `${g.name} is past its date: take it off`, 409); must(net <= g.grams, `The ${g.name} bin only shows ${g.grams} g: check the scale or take in the delivery`, 409); return { goods: g.id, name: g.name, batch: g.batch, jar: code, tare, net, price: Math.round((net * g.per_kg) / 1000) } }
  const sell = (b, user) => tx(() => { const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 30); must(lines.length, 'Nothing on the scale'); must(['cash', 'card', 'account'].includes(b.method), 'How are they paying?'); const out = []; for (const l of lines) { const x = line(l); run('UPDATE goods SET grams=grams-? WHERE id=?', x.net, x.goods); if (x.jar) run('INSERT INTO jars(code,tare,fills,saved) VALUES(?,?,1,?) ON CONFLICT(code) DO UPDATE SET fills=fills+1, saved=saved+excluded.saved', x.jar, x.tare, x.net); out.push(x) } const total = out.reduce((s, x) => s + x.price, 0); let member = null, used = 0; if (b.member) { member = get('SELECT * FROM members WHERE email=?', email(b.member)); must(member, 'Not a member yet', 404); used = Math.min(member.credit, total); let earned = 0; const every = Number(setting('rewardEvery')); for (const x of out.filter((y) => y.jar)) { const j = jar(x.jar); if (!j.owner) run('UPDATE jars SET owner=? WHERE code=?', member.id, x.jar); if (every && j.fills % every === 0) earned += Number(setting('reward')) } run('UPDATE members SET credit=credit-?+? WHERE id=?', used, earned, member.id); if (earned) notify(member.email, 'A thank you for bringing your jar', `You have ${earned} off next time.`) } const sid = id(); run('INSERT INTO sales(id,day,at,member,lines,total,credit_used,method) VALUES(?,?,?,?,?,?,?,?)', sid, today(), now().toISOString(), member?.id ?? null, JSON.stringify(out), total, used, b.method); audit(user.name, `sale ${total}`); emit('sale.made', { total }); for (const x of out) { const g = one(x.goods); if (stage(g) !== 'full') emit('bin.low', { name: g.name, grams: g.grams }) } return { id: sid, lines: out, total, due: total - used, used } })
  const undo = (sid, user) => tx(() => { const s = get('SELECT * FROM sales WHERE id=? AND voided=0', String(sid)); must(s && s.day === today(), 'Only today’s sales, once', 409); for (const l of JSON.parse(s.lines)) { run('UPDATE goods SET grams=grams+? WHERE id=?', l.net, l.goods); if (l.jar) run('UPDATE jars SET fills=fills-1, saved=saved-? WHERE code=?', l.net, l.jar) } if (s.member) run('UPDATE members SET credit=credit+? WHERE id=?', s.credit_used, s.member); run('UPDATE sales SET voided=1 WHERE id=?', s.id); audit(user.name, `sale voided ${s.total}`) })
  // Topping up keeps the batch and date so a recall can be traced.
  const receive = (b, user) => tx(() => { const g = one(b.goods), grams = int(b.grams, 'Grams', 1, 1000000), batch = str(b.batch, 'Batch', 40), bb = b.best_before ? day(b.best_before, 'Best before') : null; must(!bb || bb >= today(), 'That delivery is already out of date', 409); must(g.grams + grams <= g.capacity, `The bin takes ${g.capacity - g.grams} g more`, 409); const oldest = g.grams > 0 && g.best_before && (!bb || g.best_before < bb) ? g.best_before : bb; run('UPDATE goods SET grams=grams+?, batch=?, best_before=? WHERE id=?', grams, g.grams > 0 && g.batch ? `${g.batch}+${batch}`.slice(-60) : batch, oldest, g.id); run('INSERT INTO intake VALUES(?,?,?,?,?,?,?)', id(), g.id, grams, batch, bb, str(b.supplier, 'Supplier', 80), today()); audit(user.name, `${grams} g of ${g.name} in`) })

  route('GET', '/api/counter', 'staff', () => ({ today: today(), currency: setting('currency'), goods: goods(), jars: all('SELECT code, tare, fills FROM jars ORDER BY fills DESC LIMIT 200'), sales: all('SELECT s.*, m.name member_name FROM sales s LEFT JOIN members m ON m.id=s.member WHERE s.day=? ORDER BY s.at DESC', today()).map((s) => ({ ...s, lines: JSON.parse(s.lines) })), intake: all('SELECT i.*, g.name FROM intake i JOIN goods g ON g.id=i.goods ORDER BY i.rowid DESC LIMIT 30'), members: all('SELECT name, email, credit FROM members ORDER BY name LIMIT 500') }))
  route('POST', '/api/sales', 'staff', ({ body, user }) => sell(body, user))
  route('POST', '/api/sales/:id/void', 'staff', ({ params, user }) => undo(params.id, user))
  route('POST', '/api/intake', 'staff', ({ body, user }) => receive(body, user))
  route('POST', '/api/goods/:id/empty', 'staff', ({ params, user }) => { const g = one(params.id); run("UPDATE goods SET grams=0, batch='', best_before=NULL WHERE id=?", g.id); audit(user.name, `${g.name} bin cleared (${g.grams} g)`) })
  route('GET', '/api/recall', 'staff', ({ query }) => { const batch = str(query.batch, 'Batch', 40); return { sales: all('SELECT s.day, s.lines, m.email FROM sales s LEFT JOIN members m ON m.id=s.member WHERE s.voided=0').filter((s) => JSON.parse(s.lines).some((l) => l.batch.split('+').includes(batch))).map((s) => ({ day: s.day, member: s.email })) } })
  route('POST', '/api/goods', 'owner', ({ body }) => { must(['Dry', 'Liquid', 'Household'].includes(body.kind), 'Dry, Liquid or Household'); run('INSERT INTO goods(id,name,kind,per_kg,capacity,allergens) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET kind=excluded.kind, per_kg=excluded.per_kg, capacity=excluded.capacity, allergens=excluded.allergens', id(), str(body.name, 'Item', 80), body.kind, int(body.per_kg, 'Price a kilo', 1, 1e7), int(body.capacity, 'Bin size', 100, 1000000), str(body.allergens || 'none', 'Allergens', 100)) })

  route('GET', '/api/public/bins', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), rewardEvery: Number(setting('rewardEvery')), reward: Number(setting('reward')), goods: goods().map((g) => ({ name: g.name, kind: g.kind, per_kg: g.per_kg, allergens: g.allergens, stage: g.expired ? 'empty' : g.stage, level: Math.round((g.grams / g.capacity) * 100), best_before: g.best_before })) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('refill:' + req.socket.remoteAddress, 8); const to = email(body.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You are a member already', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email) VALUES(?,?,?,?)', id(), token, str(body.name, 'Name', 60), to); notify(to, `Welcome to ${setting('shop')}`, `/?me=${token}`); return { token } })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => { const m = get('SELECT * FROM members WHERE token=?', params.token); must(m, 'That link does not work', 404); const sales = all('SELECT day, total, lines FROM sales WHERE member=? AND voided=0 ORDER BY at DESC', m.id); return { shop: setting('shop'), currency: setting('currency'), name: m.name, credit: m.credit, jars: all('SELECT code, fills, saved FROM jars WHERE owner=?', m.id), visits: sales.slice(0, 10).map((s) => ({ day: s.day, total: s.total, what: JSON.parse(s.lines).map((l) => `${l.net} g ${l.name}`).join(', ') })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'bin_levels', description: 'How full each bin is, with best-before dates', inputSchema: object({}), run: () => goods().map((g) => ({ name: g.name, grams: g.grams, capacity: g.capacity, stage: g.stage, best_before: g.best_before })) },
    { name: 'today_takings', description: 'Sales count, value and weight today', inputSchema: object({}), run: () => { const s = all('SELECT total, lines FROM sales WHERE day=? AND voided=0', today()); return { sales: s.length, total: s.reduce((n, x) => n + x.total, 0), grams: s.flatMap((x) => JSON.parse(x.lines)).reduce((n, l) => n + l.net, 0) } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Refill Depot is running: http://localhost:${await build().listen()}`)
