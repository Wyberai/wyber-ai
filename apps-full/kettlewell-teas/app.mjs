// Kettlewell Teas: leaf tea with tasting notes. Stock held by weight in lots
// with best-before dates, sold oldest first in pouch sizes, a basket with free
// postage over a threshold, subscriptions, and buyers' brewing ratings.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS teas(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, origin TEXT NOT NULL, notes TEXT NOT NULL, temp INTEGER NOT NULL, secs INTEGER NOT NULL, per100 INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY, tea TEXT NOT NULL REFERENCES teas(id), code TEXT NOT NULL, grams INTEGER NOT NULL, left_ INTEGER NOT NULL, best_before TEXT NOT NULL, UNIQUE(tea, code));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, goods INTEGER NOT NULL, post INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new', every INTEGER NOT NULL DEFAULT 0, next TEXT, paid INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lines(ord TEXT NOT NULL, tea TEXT NOT NULL, grams INTEGER NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, lots TEXT NOT NULL, stars INTEGER);
`
const SIZES = [50, 100, 250]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kettlewell-teas', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3185), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Kettlewell Teas', currency: 'USD', postage: '450', freeOver: '4000', lowGrams: '300', subOff: '10' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM teas').length) for (const [n, k, o, notes, temp, secs, p, g] of [['Second flush Darjeeling', 'Black', 'India', 'Muscatel, stone fruit, a dry finish', 95, 180, 1600, 2000], ['Dragon Well', 'Green', 'China', 'Toasted chestnut, spring greens', 80, 120, 1900, 900], ['Charcoal oolong', 'Oolong', 'Taiwan', 'Roast, caramel, long sweetness', 95, 240, 2200, 250], ['Peppermint whole leaf', 'Herbal', 'Morocco', 'Cool, bright, no bitterness', 100, 300, 900, 1500]]) { const tid = id(); run('INSERT INTO teas(id,name,kind,origin,notes,temp,secs,per100) VALUES(?,?,?,?,?,?,?,?)', tid, n, k, o, notes, temp, secs, p); run('INSERT INTO lots VALUES(?,?,?,?,?,?)', id(), tid, 'L1', g, g, new Date(Date.now() + 300 * 864e5).toISOString().slice(0, 10)) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'postage', 'freeOver', 'lowGrams', 'subOff'] })
  const today = () => isoDay(now())
  const stock = (tid) => get('SELECT COALESCE(SUM(left_),0) n FROM lots WHERE tea=? AND best_before>?', tid, today()).n
  const stage = (tid) => { const g = stock(tid); return g < 50 ? 'sold out' : g <= Number(setting('lowGrams')) ? 'low' : 'in stock' }
  const price = (t, grams) => Math.round((t.per100 * grams * (grams === 250 ? 0.92 : grams === 50 ? 1.1 : 1)) / 100)
  const tea = (tid) => { const t = get('SELECT * FROM teas WHERE id=?', String(tid)); must(t, 'Tea not found', 404); return t }
  const card = (t) => { const r = get('SELECT AVG(stars) a, COUNT(stars) n FROM lines WHERE tea=?', t.id); return { id: t.id, name: t.name, kind: t.kind, origin: t.origin, notes: t.notes, temp: t.temp, secs: t.secs, stage: stage(t.id), stars: r.a ? Math.round(r.a * 10) / 10 : null, ratings: r.n, sizes: SIZES.map((g) => ({ grams: g, price: price(t, g), ok: stock(t.id) >= g })) } }
  const shelf = () => all('SELECT * FROM teas WHERE off=0 ORDER BY kind, name').map(card)
  // Take from the lot that expires first.
  const draw = (tid, grams) => { let need = grams; const used = []; for (const l of all('SELECT * FROM lots WHERE tea=? AND best_before>? AND left_>0 ORDER BY best_before', tid, today())) { const take = Math.min(need, l.left_); run('UPDATE lots SET left_=left_-? WHERE id=?', take, l.id); used.push(`${l.code}:${take}`); need -= take; if (!need) break } must(!need, 'Not enough of that tea', 409); return used.join(' ') }
  const make = (b, items, every, to) => { const oid = id(), token = id() + id(), ref = 'KT' + (1000 + get('SELECT COUNT(*) n FROM orders').n + 1); let goods = 0; const rows = items.map((x) => { const t = tea(x.tea), grams = int(x.grams, 'Pouch', 50, 250), qty = int(x.qty, 'Quantity', 1, 20); must(!t.off && SIZES.includes(grams), 'Choose a pouch size', 409); const each = Math.round((price(t, grams) * (every ? 100 - Number(setting('subOff')) : 100)) / 100); goods += each * qty; return { t, grams, qty, each } }); const post = goods >= Number(setting('freeOver')) ? 0 : Number(setting('postage')); run('INSERT INTO orders(id,token,ref,name,email,address,goods,post,every,next,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, str(b.name, 'Name', 60), to, str(b.address, 'Address', 300), goods, post, every, every ? addDays(today(), every * 7) : null, today()); for (const r of rows) run('INSERT INTO lines(ord,tea,grams,qty,price,lots) VALUES(?,?,?,?,?,?)', oid, r.t.id, r.grams, r.qty, r.each, draw(r.t.id, r.grams * r.qty)); notify(to, `${ref}: thank you`, `/?order=${token}`); emit('order.placed', { ref, goods }); return { token, ref, goods, post } }
  const checkout = (b) => tx(() => { must(Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 20, 'Your basket is empty'); const every = int(b.every || 0, 'Repeat', 0, 12); return make(b, b.items, every, email(b.email)) })
  // Each subscription that is due becomes a fresh order; short stock skips it and says so.
  const renew = () => { let made = 0; for (const o of all("SELECT * FROM orders WHERE every>0 AND next<=? AND state<>'cancelled'", today())) { const items = all('SELECT tea, grams, qty FROM lines WHERE ord=?', o.id); try { tx(() => { make(o, items, o.every, o.email); run('UPDATE orders SET every=0, next=NULL WHERE id=?', o.id) }); made++ } catch (e) { run('UPDATE orders SET next=? WHERE id=?', addDays(today(), 7), o.id); notify(o.email, `${o.ref}: your next box is delayed`, e.message) } } return made }
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const linesOf = (oid) => all('SELECT l.tea, t.name, l.grams, l.qty, l.price, l.lots, l.stars FROM lines l JOIN teas t ON t.id=l.tea WHERE l.ord=?', oid)
  const restore = (oid) => { for (const l of all('SELECT tea, lots FROM lines WHERE ord=?', oid)) for (const part of l.lots.split(' ')) { const [code, g] = part.split(':'); run('UPDATE lots SET left_=left_+? WHERE tea=? AND code=?', Number(g), l.tea, code) } }

  route('GET', '/api/counter', 'staff', () => { renew(); return { today: today(), currency: setting('currency'), orders: all('SELECT * FROM orders ORDER BY state<>\'new\', rowid DESC LIMIT 200').map(({ token, ...o }) => ({ ...o, lines: linesOf(o.id) })), teas: all('SELECT * FROM teas ORDER BY name').map((t) => ({ ...t, stock: stock(t.id), stage: stage(t.id), lots: all('SELECT code, left_, grams, best_before FROM lots WHERE tea=? AND left_>0 ORDER BY best_before', t.id) })) } })
  route('POST', '/api/orders/:id/:step', 'staff', ({ params, user }) => tx(() => { const o = one(params.id); if (params.step === 'paid') { must(!o.paid && o.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE orders SET paid=1 WHERE id=?', o.id) } else if (params.step === 'post') { must(o.state === 'new' && o.paid, 'Take payment first', 409); run("UPDATE orders SET state='posted' WHERE id=?", o.id); notify(o.email, `${o.ref} is on its way`, 'Enjoy the first cup.') } else { must(params.step === 'cancel' && o.state === 'new', 'Cannot do that', 409); restore(o.id); run("UPDATE orders SET state='cancelled', every=0, next=NULL WHERE id=?", o.id) } audit(user.name, `${o.ref} ${params.step}`) }))
  route('POST', '/api/lots', 'staff', ({ body, user }) => { const t = tea(body.tea), code = str(body.code, 'Lot code', 20), grams = int(body.grams, 'Grams', 1, 1e6), bb = day(body.best_before, 'Best before'); must(/^[\w-]+$/.test(code), 'Letters and numbers for the lot code'); must(bb > today(), 'That date has passed'); must(!get('SELECT 1 FROM lots WHERE tea=? AND code=?', t.id, code), 'That lot is already in', 409); run('INSERT INTO lots VALUES(?,?,?,?,?,?)', id(), t.id, code, grams, grams, bb); audit(user.name, `${t.name} lot ${code} in`) })
  route('POST', '/api/teas', 'owner', ({ body }) => { run('INSERT INTO teas(id,name,kind,origin,notes,temp,secs,per100,off) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET kind=excluded.kind, origin=excluded.origin, notes=excluded.notes, temp=excluded.temp, secs=excluded.secs, per100=excluded.per100, off=excluded.off', id(), str(body.name, 'Tea', 80), str(body.kind, 'Kind', 30), str(body.origin, 'Origin', 40), str(body.notes, 'Notes', 200), int(body.temp, 'Water °C', 50, 100), int(body.secs, 'Seconds', 30, 900), int(body.per100, 'Price per 100g', 100, 1e6), body.off ? 1 : 0) })

  route('GET', '/api/public/teas', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), postage: Number(setting('postage')), freeOver: Number(setting('freeOver')), subOff: Number(setting('subOff')), teas: shelf() }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('tea:' + req.socket.remoteAddress, 10); return checkout(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, state: o.state, goods: o.goods, post: o.post, every: o.every, next: o.next, lines: linesOf(o.id).map(({ lots, ...l }) => ({ ...l, ...(({ temp, secs }) => ({ temp, secs }))(tea(l.tea)) })) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('tea2:' + req.socket.remoteAddress, 30); const o = byToken(params.token); if (body.action === 'stop') { must(o.every, 'No subscription to stop', 409); run('UPDATE orders SET every=0, next=NULL WHERE id=?', o.id) } else { must(body.action === 'rate' && o.state === 'posted', 'Rate it once it arrives', 409); must(run('UPDATE lines SET stars=? WHERE ord=? AND tea=?', int(body.stars, 'Stars', 1, 5), o.id, String(body.tea)).changes, 'Not in this order', 404) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'teas', description: 'Teas with tasting notes, brewing and pouch prices', inputSchema: object({ kind: { type: 'string' } }), run: ({ kind }) => shelf().filter((t) => !kind || t.kind === kind).map(({ id: _, ...t }) => t) },
    { name: 'stock_to_watch', description: 'Teas low on stock and lots near best before', inputSchema: object({}), run: () => ({ low: all('SELECT * FROM teas WHERE off=0').filter((t) => stage(t.id) !== 'in stock').map((t) => ({ tea: t.name, grams: stock(t.id) })), expiring: all('SELECT t.name, l.code, l.left_, l.best_before FROM lots l JOIN teas t ON t.id=l.tea WHERE l.left_>0 AND l.best_before<=?', addDays(today(), 60)) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kettlewell Teas is running: http://localhost:${await build().listen()}`)
