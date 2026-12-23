// Seedpost: seeds matched to your window. Varieties carry their sowing months,
// light and space; a grower's window picks what will actually grow now; packets
// come from dated lots with germination tests, and old or poor lots are not sold.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS varieties(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, months TEXT NOT NULL, sun INTEGER NOT NULL, depth_cm INTEGER NOT NULL, days INTEGER NOT NULL, price INTEGER NOT NULL, sowing TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY, variety TEXT NOT NULL, code TEXT UNIQUE NOT NULL, year INTEGER NOT NULL, packets INTEGER NOT NULL, germination INTEGER, tested TEXT);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, lines TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'to post', posted TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS waiting(variety TEXT NOT NULL, email TEXT NOT NULL, PRIMARY KEY(variety, email));
`
export const sowNow = (months, month) => months.split(',').map(Number).includes(month)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'seedpost', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3165), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Seedpost', currency: 'USD', minGermination: '70', maxAge: '3', postage: '150', freeOver: '1500' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM varieties').length) for (const [n, k, m, s, d, days, p, how, code, packets, g] of [['Cut-and-come lettuce', 'Salad', '3,4,5,6,7,8,9', 3, 15, 45, 275, 'Sprinkle thinly, barely cover, keep damp.', 'LET25', 40, 92], ['Windowsill basil', 'Herb', '4,5,6', 6, 15, 60, 295, 'Press onto warm compost; do not bury.', 'BAS25', 30, 85], ['Tumbling tomato', 'Fruit', '2,3,4', 6, 25, 110, 350, 'Sow indoors, pot on twice.', 'TOM25', 6, 88], ['Spring onion', 'Veg', '3,4,5,6,7', 4, 15, 60, 250, 'Short rows every three weeks.', 'ONI24', 25, 64], ['Winter purslane', 'Salad', '9,10,11', 2, 15, 50, 265, 'Likes the cold; a north window is fine.', 'PUR25', 18, 81]]) { const vid = id(); run('INSERT INTO varieties VALUES(?,?,?,?,?,?,?,?,?)', vid, n, k, m, s, d, days, p, how); run('INSERT INTO lots VALUES(?,?,?,?,?,?,?)', id(), vid, code, 2026, packets, g, '2026-12-01') }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'minGermination', 'maxAge', 'postage', 'freeOver'] })
  const today = () => isoDay(now())
  const year = () => now().getFullYear()
  const month = () => now().getMonth() + 1
  const good = (l) => l.germination !== null && l.germination >= Number(setting('minGermination')) && year() - l.year <= Number(setting('maxAge'))
  const lotsOf = (vid) => all('SELECT * FROM lots WHERE variety=? ORDER BY year, code', vid)
  const stock = (vid) => lotsOf(vid).filter(good).reduce((n, l) => n + l.packets, 0)
  const stage = (vid) => { const n = stock(vid); return n === 0 ? 'next season' : n <= 10 ? 'low' : 'stocked' }
  const card = (v) => ({ id: v.id, name: v.name, kind: v.kind, months: v.months.split(',').map(Number), sun: v.sun, depth_cm: v.depth_cm, days: v.days, price: v.price, sowing: v.sowing, stage: stage(v.id), sow_now: sowNow(v.months, month()) })
  // What will grow: in season, enough light for it, and a pot deep enough.
  const match = (sun, depth, m = month()) => all('SELECT * FROM varieties ORDER BY name').filter((v) => sowNow(v.months, m) && sun >= v.sun && depth >= v.depth_cm).map(card)

  const variety = (vid) => { const v = get('SELECT * FROM varieties WHERE id=?', String(vid)); must(v, 'Variety not found', 404); return v }
  // Oldest good lot goes out first.
  const order = (b) => tx(() => { const want = Object.entries(b.items ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose some seeds'); const lines = []; let goods = 0; for (const [vid, q] of want) { const v = variety(vid); let need = int(q, v.name, 1, 10); must(stock(v.id) >= need, stock(v.id) ? `Only ${stock(v.id)} packet(s) of ${v.name}` : `${v.name} is back next season`, 409); goods += need * v.price; for (const l of lotsOf(v.id).filter(good)) { const take = Math.min(need, l.packets); if (!take) continue; run('UPDATE lots SET packets=packets-? WHERE id=?', take, l.id); lines.push({ variety: v.id, name: v.name, lot: l.id, code: l.code, qty: take, germination: l.germination }); need -= take; if (!need) break } } const post = goods >= Number(setting('freeOver')) ? 0 : Number(setting('postage')); const token = id() + id(), ref = 'SP' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('INSERT INTO orders(id,token,ref,name,email,address,lines,total,at) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, ref, str(b.name, 'Name', 60), to, str(b.address, 'Address', 200), JSON.stringify(lines), goods + post, today()); notify(to, `${ref}: your seeds`, `/?order=${token}`); emit('order.placed', { ref }); return { token, ref, total: goods + post } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const post = (oid, user) => tx(() => { const o = one(oid); must(o.state === 'to post', `It is ${o.state}`, 409); run("UPDATE orders SET state='posted', posted=? WHERE id=?", today(), o.id); notify(o.email, `${o.ref} is in the post`, `/?order=${o.token}`); audit(user.name, `${o.ref} posted`) })
  const cancel = (o, who) => tx(() => { must(o.state === 'to post', 'It has gone', 409); for (const l of JSON.parse(o.lines)) run('UPDATE lots SET packets=packets+? WHERE id=?', l.qty, l.lot); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); audit(who, `${o.ref} cancelled`) })
  const tellWaiting = (vid) => { if (!stock(vid)) return 0; const v = variety(vid), list = all('SELECT email FROM waiting WHERE variety=?', vid); for (const w of list) notify(w.email, `${v.name} is back`, '/?seeds'); run('DELETE FROM waiting WHERE variety=?', vid); return list.length }
  // A new germination result can take a lot off sale or put it back.
  const test_ = (lid, b, user) => tx(() => { const l = get('SELECT * FROM lots WHERE id=?', String(lid)); must(l, 'Lot not found', 404); const sown = int(b.sown, 'Seeds sown', 20, 1000), up = int(b.up, 'Came up', 0, sown); const g = Math.round((up / sown) * 100); run('UPDATE lots SET germination=?, tested=? WHERE id=?', g, today(), l.id); audit(user.name, `${l.code} ${g}%`); return { germination: g, told: tellWaiting(l.variety), on_sale: good({ ...l, germination: g }) } })

  route('GET', '/api/shed', 'staff', () => ({ today: today(), currency: setting('currency'), minGermination: Number(setting('minGermination')), orders: all("SELECT * FROM orders WHERE state='to post' OR at>=date(?, '-14 day') ORDER BY state<>'to post', at", today()).map(({ token, lines, ...o }) => ({ ...o, lines: JSON.parse(lines) })), varieties: all('SELECT * FROM varieties ORDER BY name').map((v) => ({ ...card(v), waiting: get('SELECT COUNT(*) n FROM waiting WHERE variety=?', v.id).n, lots: lotsOf(v.id).map((l) => ({ ...l, sellable: good(l) })) })) }))
  route('POST', '/api/orders/:id/post', 'staff', ({ params, user }) => post(params.id, user))
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => cancel(one(params.id), user.name))
  route('POST', '/api/lots/:id/test', 'staff', ({ params, body, user }) => test_(params.id, body, user))
  route('POST', '/api/lots', 'staff', ({ body }) => { const v = variety(body.variety), code = str(body.code, 'Lot code', 20).toUpperCase(); must(!get('SELECT 1 FROM lots WHERE code=?', code), 'That code is used', 409); run('INSERT INTO lots(id,variety,code,year,packets) VALUES(?,?,?,?,?)', id(), v.id, code, int(body.year, 'Harvest year', 2000, year()), int(body.packets, 'Packets', 1, 100000)) })
  route('POST', '/api/varieties', 'owner', ({ body }) => { const months = [...new Set(String(body.months).split(',').map((m) => Number(m.trim())).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))]; must(months.length, 'Sowing months as numbers, like 3,4,5'); run('INSERT INTO varieties VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET kind=excluded.kind, months=excluded.months, sun=excluded.sun, depth_cm=excluded.depth_cm, days=excluded.days, price=excluded.price, sowing=excluded.sowing', id(), str(body.name, 'Variety', 80), str(body.kind, 'Kind', 30), months.join(','), int(body.sun, 'Hours of sun', 0, 12), int(body.depth_cm, 'Pot depth', 5, 60), int(body.days, 'Days to crop', 7, 400), int(body.price, 'Price', 1, 1e6), str(body.sowing, 'How to sow', 300)) })

  route('GET', '/api/public/seeds', 'anyone', ({ query }) => ({ shop: setting('shop'), currency: setting('currency'), month: month(), postage: Number(setting('postage')), freeOver: Number(setting('freeOver')), matched: query.sun !== undefined, seeds: query.sun !== undefined ? match(int(query.sun, 'Sun', 0, 12), int(query.depth, 'Depth', 1, 100)) : all('SELECT * FROM varieties ORDER BY name').map(card) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('seed:' + req.socket.remoteAddress, 10); return order(body) })
  route('POST', '/api/public/wait', 'anyone', ({ body, req }) => { limit('wait:' + req.socket.remoteAddress, 10); const v = variety(body.variety); must(!stock(v.id), 'It is in stock now', 409); run('INSERT OR IGNORE INTO waiting VALUES(?,?)', v.id, email(body.email)) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, state: o.state, posted: o.posted, total: o.total, address: o.address, packets: JSON.parse(o.lines).map((l) => { const v = variety(l.variety); return { name: l.name, qty: l.qty, lot: l.code, germination: l.germination, sowing: v.sowing, days: v.days, months: v.months.split(',').map(Number) } }) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'what_can_i_sow', description: 'Varieties to sow in a month for a window with these hours of sun and pot depth', inputSchema: object({ sun_hours: { type: 'number' }, pot_depth_cm: { type: 'number' }, month: { type: 'number' } }, ['sun_hours', 'pot_depth_cm']), run: (a) => match(int(a.sun_hours, 'Sun', 0, 12), int(a.pot_depth_cm, 'Depth', 1, 100), a.month ? int(a.month, 'Month', 1, 12) : month()).map(({ id: _, ...v }) => v) },
    { name: 'lots_to_test', description: 'Lots untested or not fit to sell', inputSchema: object({}), run: () => all('SELECT l.*, v.name FROM lots l JOIN varieties v ON v.id=l.variety').filter((l) => !good(l) && l.packets > 0).map((l) => ({ lot: l.code, variety: l.name, germination: l.germination, year: l.year })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Seedpost is running: http://localhost:${await build().listen()}`)
