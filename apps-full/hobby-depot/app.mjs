// Hobby Depot: kits for a rainy weekend. Kits carry an age, skill, hours and a
// contents list; stock drives in stock / back order / retired; back orders queue
// and are filled first-come when boxes arrive; missing parts are sent free.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kits(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, craft TEXT NOT NULL, age INTEGER NOT NULL, skill INTEGER NOT NULL, hours INTEGER NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0, parts TEXT NOT NULL, retired INTEGER NOT NULL DEFAULT 0, due TEXT);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, total INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, ord TEXT NOT NULL REFERENCES orders(id), kit TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL, seq INTEGER NOT NULL, sent TEXT);
CREATE TABLE IF NOT EXISTS missing(id TEXT PRIMARY KEY, line TEXT NOT NULL, part TEXT NOT NULL, opened TEXT NOT NULL, sent TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'hobby-depot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3168), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Hobby Depot', currency: 'USD', maxBack: '10' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM kits').length) for (const [n, c, a, s, hrs, p, st, parts] of [['Balsa glider', 'Models', 8, 1, 3, 1400, 18, 'Wing, Fuselage, Tail set, Glue, Sandpaper'], ['Candle pouring', 'Craft', 14, 2, 4, 2800, 7, 'Wax, Wicks, Two tins, Thermometer, Scent'], ['Cross-stitch fox', 'Needlework', 10, 1, 8, 1800, 0, 'Aida cloth, Thread card, Two needles, Chart, Hoop'], ['Clockwork orrery', 'Models', 14, 3, 12, 5400, 4, 'Gear set, Brass rods, Base, Planets, Screws']]) run('INSERT INTO kits(id,name,craft,age,skill,hours,price,stock,parts) VALUES(?,?,?,?,?,?,?,?,?)', id(), n, c, a, s, hrs, p, st, parts)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'maxBack'] })
  const today = () => isoDay(now())
  const kit = (kid) => { const k = get('SELECT * FROM kits WHERE id=?', String(kid)); must(k, 'Kit not found', 404); return k }
  const parts = (k) => k.parts.split(',').map((p) => p.trim()).filter(Boolean)
  const waiting = (kid) => get("SELECT COALESCE(SUM(qty),0) n FROM lines WHERE kit=? AND state='waiting'", kid).n
  const stage = (k) => (k.retired ? 'retired' : k.stock > 0 ? 'in stock' : 'back order')
  const card = (k) => ({ id: k.id, name: k.name, craft: k.craft, age: k.age, skill: k.skill, hours: k.hours, price: k.price, parts: parts(k), due: k.stock ? null : k.due, stage: stage(k) })
  const shelf = (q = {}) => all('SELECT * FROM kits WHERE retired=0 OR stock>0 ORDER BY craft, price').filter((k) => (!q.age || k.age <= Number(q.age)) && (!q.hours || k.hours <= Number(q.hours)) && (!q.skill || k.skill <= Number(q.skill))).map(card)

  // A line ships if there is stock and nobody is already queued for that kit.
  const order = (b) => tx(() => { const want = Object.entries(b.items ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose a kit'); let total = 0; const made = want.map(([kid, q]) => { const k = kit(kid), qty = int(q, k.name, 1, 10); const queue = waiting(k.id); const now_ = k.stock >= qty && !queue; if (!now_) { must(!k.retired, `${k.name} is retired and cannot be back ordered`, 409); must(queue + qty <= Number(setting('maxBack')), `The back order list for ${k.name} is full`, 409) } else run('UPDATE kits SET stock=stock-? WHERE id=?', qty, k.id); total += k.price * qty; return [k, qty, now_ ? 'to send' : 'waiting'] }); const oid = id(), token = id() + id(), ref = 'HD' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Name', 60), to, str(b.address, 'Address', 200), total, today()); for (const [k, qty, state] of made) run('INSERT INTO lines(id,ord,kit,qty,price,state,seq) VALUES(?,?,?,?,?,?,?)', id(), oid, k.id, qty, k.price, state, get('SELECT COALESCE(MAX(seq),0)+1 n FROM lines').n); notify(to, `${ref}: thanks`, `/?order=${token}`); emit('order.placed', { ref }); return { token, ref, total, waiting: made.filter((m) => m[2] === 'waiting').length } })
  const fill = (kid) => { let k = kit(kid), filled = 0; for (const l of all("SELECT l.*, o.email, o.ref, o.token FROM lines l JOIN orders o ON o.id=l.ord WHERE l.kit=? AND l.state='waiting' ORDER BY l.seq", kid)) { if (l.qty > k.stock) break; run('UPDATE kits SET stock=stock-? WHERE id=?', l.qty, kid); run("UPDATE lines SET state='to send' WHERE id=?", l.id); notify(l.email, `${k.name} has arrived`, `It is being packed for ${l.ref}. /?order=${l.token}`); k = kit(kid); filled++ } return filled }
  const arrive = (kid, b, user) => tx(() => { const k = kit(kid); run('UPDATE kits SET stock=stock+?, due=NULL WHERE id=?', int(b.qty, 'Boxes', 1, 10000), k.id); audit(user.name, `${b.qty} of ${k.name} in`); return { filled: fill(k.id) } })
  const line = (lid) => { const l = get('SELECT * FROM lines WHERE id=?', String(lid)); must(l, 'Line not found', 404); return l }
  const send = (lid, user) => tx(() => { const l = line(lid); must(l.state === 'to send', `It is ${l.state}`, 409); run("UPDATE lines SET state='sent', sent=? WHERE id=?", today(), l.id); const o = get('SELECT * FROM orders WHERE id=?', l.ord); notify(o.email, `${o.ref}: on its way`, `/?order=${o.token}`); audit(user.name, `${o.ref} sent`) })
  const cancelLine = (o, lid) => tx(() => { const l = line(lid); must(l.ord === o.id && ['waiting', 'to send'].includes(l.state), 'Too late to cancel', 409); run("UPDATE lines SET state='cancelled' WHERE id=?", l.id); if (l.state === 'to send') { run('UPDATE kits SET stock=stock+? WHERE id=?', l.qty, l.kit); fill(l.kit) } run('UPDATE orders SET total=total-? WHERE id=?', l.price * l.qty, o.id) })
  const report = (o, b) => tx(() => { const l = line(b.line); must(l.ord === o.id && l.state === 'sent', 'That kit has not been sent', 409); const part = str(b.part, 'Which part', 60); must(parts(kit(l.kit)).includes(part), 'That is not on the contents list'); must(!get('SELECT 1 FROM missing WHERE line=? AND part=? AND sent IS NULL', l.id, part), 'We already have that one', 409); run('INSERT INTO missing(id,line,part,opened) VALUES(?,?,?,?)', id(), l.id, part, today()); emit('part.missing', { ref: o.ref, part }) })

  const lines = (oid) => all('SELECT l.*, k.name FROM lines l JOIN kits k ON k.id=l.kit WHERE l.ord=? ORDER BY l.seq', oid)
  route('GET', '/api/depot', 'staff', () => ({ today: today(), currency: setting('currency'), kits: all('SELECT * FROM kits ORDER BY craft, name').map((k) => ({ ...k, stage: stage(k), waiting: waiting(k.id) })), pick: all("SELECT l.id, l.qty, k.name, o.ref, o.name customer, o.address FROM lines l JOIN orders o ON o.id=l.ord JOIN kits k ON k.id=l.kit WHERE l.state='to send' ORDER BY l.seq"), missing: all('SELECT m.id, m.part, m.opened, k.name, o.ref, o.name customer, o.address FROM missing m JOIN lines l ON l.id=m.line JOIN orders o ON o.id=l.ord JOIN kits k ON k.id=l.kit WHERE m.sent IS NULL ORDER BY m.opened') }))
  route('POST', '/api/kits/:id/arrive', 'staff', ({ params, body, user }) => arrive(params.id, body, user))
  route('POST', '/api/lines/:id/send', 'staff', ({ params, user }) => send(params.id, user))
  route('POST', '/api/missing/:id/sent', 'staff', ({ params, user }) => { must(run('UPDATE missing SET sent=? WHERE id=? AND sent IS NULL', today(), params.id).changes, 'Nothing to send', 409); audit(user.name, 'spare part sent') })
  route('POST', '/api/kits', 'owner', ({ body }) => { const list = String(body.parts).split(',').map((p) => p.trim()).filter(Boolean); must(list.length, 'List the parts'); run('INSERT INTO kits(id,name,craft,age,skill,hours,price,parts,retired,due) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET craft=excluded.craft, age=excluded.age, skill=excluded.skill, hours=excluded.hours, price=excluded.price, parts=excluded.parts, retired=excluded.retired, due=excluded.due', id(), str(body.name, 'Kit', 80), str(body.craft, 'Craft', 40), int(body.age, 'Age', 3, 18), int(body.skill, 'Skill', 1, 3), int(body.hours, 'Hours', 1, 200), int(body.price, 'Price', 0, 1e6), list.join(', '), body.retired ? 1 : 0, body.due ? day(body.due, 'Due') : null) })

  route('GET', '/api/public/kits', 'anyone', ({ query }) => ({ shop: setting('shop'), currency: setting('currency'), kits: shelf(query) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('kit:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, total: o.total, lines: lines(o.id).map((l) => ({ id: l.id, name: l.name, qty: l.qty, price: l.price, state: l.state, sent: l.sent, due: l.state === 'waiting' ? kit(l.kit).due : null, parts: parts(kit(l.kit)), missing: all('SELECT part, sent FROM missing WHERE line=?', l.id) })) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('kit2:' + req.socket.remoteAddress, 30); const o = byToken(params.token); if (body.action === 'cancel') cancelLine(o, body.line); else { must(body.action === 'missing', 'Unknown action'); report(o, body) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'find_kits', description: 'Kits suited to an age, free hours and skill level', inputSchema: object({ age: { type: 'number' }, hours: { type: 'number' }, skill: { type: 'number' } }), run: (a) => shelf(a).map(({ id: _, ...k }) => k) },
    { name: 'back_orders', description: 'How many of each kit people are waiting for', inputSchema: object({}), run: () => all("SELECT k.name, SUM(l.qty) waiting, k.due FROM lines l JOIN kits k ON k.id=l.kit WHERE l.state='waiting' GROUP BY k.id") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Hobby Depot is running: http://localhost:${await build().listen()}`)
