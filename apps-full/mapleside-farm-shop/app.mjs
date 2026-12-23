// Mapleside Farm Shop: meat and dairy with a name on it. Each batch names the
// animal or herd and the farm, meat is sold by weight from a hanging batch with
// a ready date, shares are weighed at packing and priced by the real weight.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, animal TEXT NOT NULL, farm TEXT NOT NULL, story TEXT NOT NULL DEFAULT '', ready TEXT NOT NULL, use_by TEXT NOT NULL, recalled TEXT);
CREATE TABLE IF NOT EXISTS cuts(id TEXT PRIMARY KEY, batch TEXT NOT NULL REFERENCES batches(id), name TEXT NOT NULL, grams INTEGER NOT NULL, per_kilo INTEGER NOT NULL, packs INTEGER NOT NULL, UNIQUE(batch, name));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, collect TEXT NOT NULL, estimate INTEGER NOT NULL, total INTEGER, state TEXT NOT NULL DEFAULT 'ordered', paid TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, ord TEXT NOT NULL REFERENCES orders(id), cut TEXT NOT NULL REFERENCES cuts(id), qty INTEGER NOT NULL, weighed INTEGER);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'mapleside-farm-shop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3174), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Mapleside Farm Shop', currency: 'USD', openDays: '4,5,6', weekAhead: '21' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM batches').length) { const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); for (const [code, animal, farm, story, r, u, cuts] of [['BF-14', 'Hereford steer 14', 'Mapleside top field', 'Grass fed, hung 21 days.', 2, 20, [['Sirloin steak', 250, 3400, 16], ['Braising beef', 500, 1600, 22], ['Mince', 500, 1200, 30]]], ['LB-07', 'Spring lamb 07', 'Hollow Brook farm', 'Reared on herb leys.', 9, 24, [['Leg joint', 1800, 1900, 4], ['Chops', 400, 2200, 10]]], ['CH-31', 'Cheese from the Ayrshire herd, make 31', 'Mapleside dairy', 'Raw milk cheese, four months old.', 0, 60, [['Farmhouse wedge', 250, 2600, 40]]]]) { const bid = id(); run('INSERT INTO batches(id,code,animal,farm,story,ready,use_by) VALUES(?,?,?,?,?,?,?)', bid, code, animal, farm, story, d(r), d(u)); for (const [n, g, k, p] of cuts) run('INSERT INTO cuts VALUES(?,?,?,?,?,?)', id(), bid, n, g, k, p) } }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'openDays', 'weekAhead'] })
  const today = () => isoDay(now())
  const openDay = (d) => setting('openDays').split(',').map((x) => x.trim()).includes(String(new Date(d + 'T12:00:00Z').getUTCDay()))
  const price = (cut, grams) => Math.round((cut.per_kilo * grams) / 1000)
  const sold = (cid) => get("SELECT COALESCE(SUM(l.qty),0) n FROM lines l JOIN orders o ON o.id=l.ord WHERE l.cut=? AND o.state<>'cancelled'", cid).n
  const stage = (b) => (b.ready <= today() ? 'in' : b.ready <= addDays(today(), 7) ? 'next week' : 'hanging')
  const live = () => all('SELECT * FROM batches WHERE recalled IS NULL AND use_by>? ORDER BY ready, code', today())
  const counter = () => live().map((b) => ({ code: b.code, animal: b.animal, farm: b.farm, story: b.story, ready: b.ready, use_by: b.use_by, stage: stage(b), cuts: all('SELECT * FROM cuts WHERE batch=? ORDER BY per_kilo DESC', b.id).map((c) => ({ id: c.id, name: c.name, grams: c.grams, per_kilo: c.per_kilo, about: price(c, c.grams), left: c.packs - sold(c.id) })) }))
  const days = () => Array.from({ length: Number(setting('weekAhead')) }, (_, i) => addDays(today(), i + 1)).filter(openDay)

  // Collection must fall after every batch in the basket is ready and before any use-by date.
  const order = (b) => tx(() => { const want = Object.entries(b.items ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose something first'); const collect = day(b.collect, 'Collection day'); must(days().includes(collect), 'We are not open for collection that day', 409); let estimate = 0; const picked = want.map(([cid, q]) => { const c = get('SELECT c.*, b.ready, b.use_by, b.recalled, b.code FROM cuts c JOIN batches b ON b.id=c.batch WHERE c.id=?', cid); must(c && !c.recalled, 'That is no longer on sale', 409); const qty = int(q, c.name, 1, 20); must(qty <= c.packs - sold(c.id), `Only ${c.packs - sold(c.id)} of ${c.name} left`, 409); must(collect >= c.ready, `${c.name} is not ready until ${c.ready}`, 409); must(collect < c.use_by, `${c.name} must be collected before ${c.use_by}`, 409); estimate += price(c, c.grams) * qty; return [c, qty] }); const oid = id(), token = id() + id(), ref = 'MF' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('INSERT INTO orders(id,token,ref,name,email,collect,estimate,at) VALUES(?,?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Name', 60), to, collect, estimate, today()); for (const [c, qty] of picked) run('INSERT INTO lines(id,ord,cut,qty) VALUES(?,?,?,?)', id(), oid, c.id, qty); notify(to, `${ref}: collect ${collect}`, `/?order=${token}`); emit('order.placed', { ref }); return { token, ref, estimate } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const lines = (oid) => all('SELECT l.id, l.qty, l.weighed, c.name, c.grams, c.per_kilo, b.code, b.animal, b.farm, b.use_by, b.recalled FROM lines l JOIN cuts c ON c.id=l.cut JOIN batches b ON b.id=c.batch WHERE l.ord=? ORDER BY c.name', oid)
  const weigh = (oid, b, user) => tx(() => { const o = one(oid); must(o.state === 'ordered', `It is ${o.state}`, 409); let total = 0; for (const l of lines(o.id)) { must(!l.recalled, `${l.code} is recalled: do not pack it`, 409); const g = int(b.weights?.[l.id], `Weight of ${l.name}`, 1, 100000); const usual = l.grams * l.qty; must(g >= usual * 0.7 && g <= usual * 1.3, `${l.name}: ${g} g is far from ${usual} g. Check the scale`); run('UPDATE lines SET weighed=? WHERE id=?', g, l.id); total += price(l, g) } run("UPDATE orders SET state='packed', total=? WHERE id=?", total, o.id); notify(o.email, `${o.ref} is packed`, `By weight it comes to ${(total / 100).toFixed(2)}. /?order=${o.token}`); audit(user.name, `${o.ref} weighed`) })
  const collect = (oid, user) => { const o = one(oid); must(o.state === 'packed', 'Weigh and pack it first', 409); run("UPDATE orders SET state='collected', paid=? WHERE id=?", today(), o.id); audit(user.name, `${o.ref} collected and paid ${o.total}`) }
  const cancel = (o, who) => { must(o.state === 'ordered' && o.collect > addDays(today(), 2), 'Too late to cancel: it has been cut for you', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); audit(who, `${o.ref} cancelled`) }
  // A recall pulls the batch off sale and tells everyone who has any of it.
  const recall = (bid, b, user) => tx(() => { const batch = get('SELECT * FROM batches WHERE id=?', String(bid)); must(batch && !batch.recalled, 'Nothing to recall', 404); const why = str(b.why, 'Why', 300); run('UPDATE batches SET recalled=? WHERE id=?', why, batch.id); const hit = all("SELECT DISTINCT o.* FROM orders o JOIN lines l ON l.ord=o.id JOIN cuts c ON c.id=l.cut WHERE c.batch=? AND o.state<>'cancelled'", batch.id); for (const o of hit) notify(o.email, `Do not eat: batch ${batch.code}`, `${why}. Your order ${o.ref}. Bring it back or throw it away and we will refund you.`); audit(user.name, `recalled ${batch.code}`); emit('batch.recalled', { code: batch.code }); return { told: hit.length } })

  route('GET', '/api/shop', 'staff', () => ({ today: today(), currency: setting('currency'), orders: all("SELECT * FROM orders WHERE state IN ('ordered','packed') OR at>=? ORDER BY state IN ('collected','cancelled'), collect", addDays(today(), -14)).map(({ token, ...o }) => ({ ...o, lines: lines(o.id) })), batches: all('SELECT * FROM batches ORDER BY ready DESC, code').map((b) => ({ ...b, stage: b.recalled ? 'recalled' : stage(b), cuts: all('SELECT * FROM cuts WHERE batch=?', b.id).map((c) => ({ ...c, sold: sold(c.id) })) })) }))
  route('POST', '/api/orders/:id/weigh', 'staff', ({ params, body, user }) => weigh(params.id, body, user))
  route('POST', '/api/orders/:id/collect', 'staff', ({ params, user }) => collect(params.id, user))
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => { const o = one(params.id); must(o.state === 'ordered', 'It is packed', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); audit(user.name, `${o.ref} cancelled`) })
  route('POST', '/api/batches', 'staff', ({ body, user }) => { const code = str(body.code, 'Batch code', 20).toUpperCase(); must(!get('SELECT 1 FROM batches WHERE code=?', code), 'That batch code is used', 409); const ready = day(body.ready, 'Ready'), useBy = day(body.use_by, 'Use by'); must(useBy > ready, 'Use-by must be after the ready day'); run('INSERT INTO batches(id,code,animal,farm,story,ready,use_by) VALUES(?,?,?,?,?,?,?)', id(), code, str(body.animal, 'Animal or herd', 100), str(body.farm, 'Farm', 80), text(body.story, 300), ready, useBy); audit(user.name, `batch ${code}`) })
  route('POST', '/api/batches/:id/cuts', 'staff', ({ params, body }) => { const b = get('SELECT * FROM batches WHERE id=?', params.id); must(b && !b.recalled, 'Batch not found', 404); const name = str(body.name, 'Cut', 60), packs = int(body.packs, 'Packs', 0, 10000); const old = get('SELECT * FROM cuts WHERE batch=? AND name=?', b.id, name); must(!old || packs >= sold(old.id), 'More than that are already sold', 409); run('INSERT INTO cuts VALUES(?,?,?,?,?,?) ON CONFLICT(batch,name) DO UPDATE SET grams=excluded.grams, per_kilo=excluded.per_kilo, packs=excluded.packs', id(), b.id, name, int(body.grams, 'Grams a pack', 50, 20000), int(body.per_kilo, 'Price a kilo', 1, 1e7), packs) })
  route('POST', '/api/batches/:id/recall', 'owner', ({ params, body, user }) => recall(params.id, body, user))

  route('GET', '/api/public/counter', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), days: days(), batches: counter() }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('farm:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, state: o.state, collect: o.collect, estimate: o.estimate, total: o.total, canCancel: o.state === 'ordered' && o.collect > addDays(today(), 2), lines: lines(o.id).map(({ id: _, ...l }) => l) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'counter', description: 'What is on sale, with animal, farm, ready and use-by dates', inputSchema: object({}), run: () => counter().map((b) => ({ ...b, cuts: b.cuts.map(({ id: _, ...c }) => c) })) },
    { name: 'trace', description: 'Where a batch code went: cuts sold and order references', inputSchema: object({ code: { type: 'string' } }, ['code']), run: (a) => all("SELECT o.ref, o.collect, o.state, c.name cut, l.qty FROM lines l JOIN orders o ON o.id=l.ord JOIN cuts c ON c.id=l.cut JOIN batches b ON b.id=c.batch WHERE b.code=upper(?) AND o.state<>'cancelled' ORDER BY o.collect", String(a.code)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Mapleside Farm Shop is running: http://localhost:${await build().listen()}`)
