// Roundup Milk: the doorstep round without the clipboard. Customers in walking
// order with standing orders by weekday, holidays and one-off changes, today's
// loading list, tick off each doorstep, and the month's bill per house.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS goods(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS houses(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, address TEXT NOT NULL, name TEXT NOT NULL, note TEXT NOT NULL, pos INTEGER NOT NULL, orders TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS pauses(house TEXT NOT NULL, from_ TEXT NOT NULL, to_ TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS drops(house TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '', PRIMARY KEY(house, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'roundup-milk', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3229), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { dairy: 'Roundup Milk', currency: 'USD' }); if (!all('SELECT 1 FROM goods').length) for (const [n, p] of [['Whole milk', 120], ['Semi skimmed', 115], ['Eggs, six', 240], ['Orange juice', 180]]) run('INSERT INTO goods VALUES(?,?,?)', id(), n, p) } })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['dairy', 'currency'] })
  const today = () => isoDay(now())
  const goods = () => all('SELECT * FROM goods ORDER BY rowid')
  const house = (hid) => { const h_ = get('SELECT * FROM houses WHERE id=?', String(hid)); must(h_, 'House not found', 404); return h_ }
  const paused = (hid, date) => !!get('SELECT 1 FROM pauses WHERE house=? AND from_<=? AND to_>=?', hid, date, date)
  // What a house takes on a date: its standing order for that weekday unless away.
  const due = (h_, date) => { if (paused(h_.id, date)) return []; const orders = JSON.parse(h_.orders), dow = new Date(date + 'T12:00:00').getDay(); return goods().filter((g) => orders[g.id]?.days.includes(dow)).map((g) => ({ good: g.id, name: g.name, qty: orders[g.id].qty, price: g.price })) }
  const round = (date) => { const stops = all('SELECT * FROM houses ORDER BY pos').map((h_) => { const done = get('SELECT * FROM drops WHERE house=? AND date=?', h_.id, date); const items = done ? JSON.parse(done.items) : due(h_, date); return { id: h_.id, address: h_.address, name: h_.name, note: h_.note, items, stage: done ? done.state : 'loaded', reason: done?.reason ?? '' } }).filter((s) => s.items.length || s.stage !== 'loaded'); const load = new Map(); for (const s of stops) if (s.stage === 'loaded') for (const i of s.items) load.set(i.name, (load.get(i.name) || 0) + i.qty); return { date, stops, load: [...load].map(([name, qty]) => ({ name, qty })) } }
  const mark = (hid, state, b) => tx(() => { const h_ = house(hid); must(['delivered', 'skipped'].includes(state), 'Delivered or skipped'); const items = due(h_, today()); must(items.length, 'Nothing due there today', 409); const total = state === 'delivered' ? items.reduce((s, i) => s + i.qty * i.price, 0) : 0; const reason = state === 'skipped' ? str(b.reason, 'Why was it skipped', 80) : ''; run('INSERT INTO drops VALUES(?,?,?,?,?,?) ON CONFLICT(house,date) DO UPDATE SET state=excluded.state, total=excluded.total, reason=excluded.reason, items=excluded.items', h_.id, today(), state, JSON.stringify(items), total, reason) })
  const order = (hid, b) => { const h_ = house(hid); const g = get('SELECT * FROM goods WHERE id=?', String(b.good)); must(g, 'Unknown item', 404); const orders = JSON.parse(h_.orders), qty = int(b.qty, 'How many', 0, 50); const days = [...new Set((b.days ?? []).map(Number))].filter((d) => d >= 0 && d <= 6); if (!qty || !days.length) delete orders[g.id]; else orders[g.id] = { qty, days }; run('UPDATE houses SET orders=? WHERE id=?', JSON.stringify(orders), h_.id) }
  const pause = (hid, b) => { const h_ = house(hid), from = day(b.from), to = day(b.to); must(to >= from && from > today(), 'Choose dates from tomorrow'); run('INSERT INTO pauses VALUES(?,?,?)', h_.id, from, to) }
  const bill = (hid, month) => { const lines = all("SELECT * FROM drops WHERE house=? AND date LIKE ? AND state='delivered' ORDER BY date", hid, month + '-%'); return { month, deliveries: lines.length, total: lines.reduce((s, d) => s + d.total, 0), lines: lines.map((d) => ({ date: d.date, what: JSON.parse(d.items).map((i) => `${i.qty} × ${i.name}`).join(', '), total: d.total })) } }

  route('GET', '/api/round', 'staff', () => ({ currency: setting('currency'), ...round(today()), tomorrow: round(addDays(today(), 1)).load }))
  route('GET', '/api/houses', 'staff', () => ({ currency: setting('currency'), today: today(), goods: goods(), houses: all('SELECT * FROM houses ORDER BY pos').map((h_) => ({ ...h_, orders: JSON.parse(h_.orders), month: bill(h_.id, today().slice(0, 7)), away: all('SELECT from_, to_ FROM pauses WHERE house=? AND to_>=?', h_.id, today()) })) }))
  route('POST', '/api/houses', 'staff', ({ body }) => { const i = id(); run('INSERT INTO houses(id,token,address,name,note,pos) VALUES(?,?,?,?,?,?)', i, id() + id(), str(body.address, 'Address', 120), str(body.name, 'Name', 60), text(body.note, 120), get('SELECT COALESCE(MAX(pos),0)+1 n FROM houses').n); return { id: i } })
  route('POST', '/api/houses/:id/order', 'staff', ({ params, body }) => order(params.id, body))
  route('POST', '/api/houses/:id/pause', 'staff', ({ params, body }) => pause(params.id, body))
  route('POST', '/api/houses/:id/up', 'staff', ({ params }) => tx(() => { const h_ = house(params.id), prev = get('SELECT * FROM houses WHERE pos<? ORDER BY pos DESC', h_.pos); if (prev) { run('UPDATE houses SET pos=? WHERE id=?', prev.pos, h_.id); run('UPDATE houses SET pos=? WHERE id=?', h_.pos, prev.id) } }))
  route('POST', '/api/drops/:id/:state', 'staff', ({ params, body }) => mark(params.id, params.state, body))
  route('POST', '/api/goods', 'owner', ({ body, user }) => { run('INSERT INTO goods VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price', id(), str(body.name, 'Item', 60), int(body.price, 'Price', 0, 1e6)); audit(user.name, 'changed a price') })

  // A customer's link: what is coming, the bill so far, and pausing for a holiday.
  const customer = (token) => { const h_ = get('SELECT * FROM houses WHERE token=?', token); must(h_, 'Not found', 404); return h_ }
  const customerView = (h_) => ({ dairy: setting('dairy'), currency: setting('currency'), name: h_.name, address: h_.address, coming: Array.from({ length: 7 }, (_, i) => addDays(today(), i + 1)).map((date) => ({ date, items: due(h_, date).map(({ name, qty }) => ({ name, qty })) })).filter((d) => d.items.length), bill: bill(h_.id, today().slice(0, 7)) })
  route('GET', '/api/public/house/:token', 'anyone', ({ params, req }) => { limit('milk:' + req.socket.remoteAddress, 60); return customerView(customer(params.token)) })
  route('POST', '/api/public/house/:token/pause', 'anyone', ({ params, body, req }) => { limit('milkw:' + req.socket.remoteAddress, 20); const h_ = customer(params.token); pause(h_.id, body); return customerView(h_) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'todays_round', description: 'Today’s doorsteps, what each takes and what is still to deliver', inputSchema: object({}), run: () => { const r = round(today()); return { load: r.load, stops: r.stops.map(({ address, stage, items }) => ({ address, stage, items: items.map((i) => `${i.qty} × ${i.name}`) })) } } },
    { name: 'month_bills', description: 'This month’s bill for every house', inputSchema: object({}), run: () => all('SELECT * FROM houses ORDER BY pos').map((h_) => { const b = bill(h_.id, today().slice(0, 7)); return { address: h_.address, deliveries: b.deliveries, total: b.total / 100 } }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Roundup Milk is running: http://localhost:${await build().listen()}`)
