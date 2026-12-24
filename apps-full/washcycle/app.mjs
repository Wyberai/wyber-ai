// Washcycle: a laundry. Tickets by the kilo and by the item, machines with a
// capacity and cycle time, a promise date, and nothing handed back unpaid.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS prices(id TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS machines(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, kg INTEGER NOT NULL, minutes INTEGER NOT NULL, order_n INTEGER, until INTEGER);
CREATE TABLE IF NOT EXISTS orders(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, kg REAL NOT NULL, pieces INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL, express INTEGER NOT NULL DEFAULT 0, ready_by TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'received', paid INTEGER NOT NULL DEFAULT 0, method TEXT, shelf TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, collected INTEGER);
CREATE TABLE IF NOT EXISTS lines(order_n INTEGER NOT NULL REFERENCES orders(n), name TEXT NOT NULL, qty REAL NOT NULL, amount INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'washcycle', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3036), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { shop: 'Corner Suds', currency: 'USD', days: '2', express: '50' })
      if (process.env.SAMPLE === 'off') return
      for (const p of [['wash', 'Wash and fold', 'kg', 450], ['shirt', 'Shirt, pressed', 'item', 350], ['duvet', 'Duvet', 'item', 1800], ['suit', 'Suit, two piece', 'item', 1600]]) run('INSERT OR IGNORE INTO prices VALUES(?,?,?,?)', ...p)
      for (const m of [['w1', 'Washer 1', 'wash', 8, 45], ['w2', 'Washer 2', 'wash', 8, 45], ['w3', 'Big washer', 'wash', 18, 55], ['d1', 'Dryer 1', 'dry', 10, 40], ['d2', 'Dryer 2', 'dry', 20, 40]]) run('INSERT OR IGNORE INTO machines(id,name,kind,kg,minutes) VALUES(?,?,?,?,?)', ...m)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'days', 'express'] })
  const today = () => isoDay(now())

  const order = (n) => { const o = get('SELECT * FROM orders WHERE n=?', Number(n)); must(o, 'Order not found', 404); return o }
  const lines = (n) => all('SELECT name, qty, amount FROM lines WHERE order_n=?', n)
  const inMachine = (n) => get('SELECT * FROM machines WHERE order_n=?', n)
  function take(b) {
    return tx(() => {
      const picked = (Array.isArray(b.items) ? b.items : []).filter((x) => Number(x.qty) > 0)
      must(picked.length, 'Add at least one thing')
      let kg = 0, pieces = 0, total = 0
      const rows = picked.map((x) => {
        const p = get('SELECT * FROM prices WHERE id=?', String(x.id))
        must(p, 'Unknown price')
        const qty = p.unit === 'kg' ? Math.round(Number(x.qty) * 10) / 10 : int(x.qty, p.name, 1, 500)
        must(qty > 0 && qty <= 200, `Check the amount for ${p.name}`)
        if (p.unit === 'kg') kg += qty; else pieces += qty
        const amount = Math.round(qty * p.price)
        total += amount
        return [p.name, qty, amount]
      })
      const express = b.express && b.express !== 'false' ? 1 : 0
      if (express) total = Math.round(total * (1 + Number(setting('express')) / 100))
      const by = addDays(today(), express ? 0 : Number(setting('days')))
      const r = run('INSERT INTO orders(token,name,phone,kg,pieces,note,total,express,ready_by,created) VALUES(?,?,?,?,?,?,?,?,?,?)', id() + id(), str(b.name, 'Name', 100), str(b.phone, 'Phone', 30), kg, pieces, text(b.note, 300), total, express, by, now().getTime())
      const n = Number(r.lastInsertRowid)
      for (const l of rows) run('INSERT INTO lines VALUES(?,?,?,?)', n, ...l)
      return { number: n, total, readyBy: by }
    })
  }
  // A machine takes one order at a time, and only if the load fits.
  const load = (mid, n, user) => tx(() => {
    const m = get('SELECT * FROM machines WHERE id=?', String(mid))
    must(m, 'Machine not found', 404)
    must(!m.order_n, `${m.name} is in use`, 409)
    const o = order(n)
    const from = m.kind === 'wash' ? 'received' : 'washing'
    must(o.stage === from, `Order ${o.n} is ${o.stage}`, 409)
    must(m.kind === 'wash' || !inMachine(o.n), 'The wash has not been taken out yet', 409)
    must(!inMachine(o.n), 'It is already in a machine', 409)
    must(o.kg <= m.kg, `${o.kg} kg is too much for ${m.name} (${m.kg} kg)`, 409)
    run('UPDATE machines SET order_n=?, until=? WHERE id=?', o.n, now().getTime() + m.minutes * 60000, m.id)
    run('UPDATE orders SET stage=? WHERE n=?', m.kind === 'wash' ? 'washing' : 'drying', o.n)
    audit(user.name, `order ${o.n} into ${m.name}`)
  })
  const unload = (mid) => tx(() => {
    const m = get('SELECT * FROM machines WHERE id=?', String(mid))
    must(m?.order_n, 'The machine is empty', 409)
    must(now().getTime() >= m.until, 'The cycle is still running', 409)
    run('UPDATE machines SET order_n=NULL, until=NULL WHERE id=?', m.id)
  })
  const ready = (n, b, user) => tx(() => {
    const o = order(n)
    must(!inMachine(o.n), 'Take it out of the machine first', 409)
    // Item-only orders never go near the machines.
    must(o.stage === 'drying' || (o.stage === 'received' && !o.kg), `Order ${o.n} is ${o.stage}`, 409)
    run("UPDATE orders SET stage='ready', shelf=? WHERE n=?", str(b.shelf, 'Shelf', 20), o.n)
    notify(o.phone, `${setting('shop')}: order ${o.n} is ready`, `To pay: ${((o.paid ? 0 : o.total) / 100).toFixed(2)}`)
    audit(user.name, `order ${o.n} ready`)
    emit('order.ready', { number: o.n })
  })
  const pay = (n, method, user) => tx(() => { const o = order(n); must(!o.paid, 'Already paid', 409); must(['cash', 'card'].includes(method), 'Cash or card'); run('UPDATE orders SET paid=1, method=? WHERE n=?', method, o.n); audit(user.name, `order ${o.n} paid by ${method}`) })
  const collect = (n, user) => tx(() => {
    const o = order(n)
    must(o.stage === 'ready', 'It is not ready', 409)
    must(o.paid, 'Take payment first', 409)
    run("UPDATE orders SET stage='collected', collected=? WHERE n=?", now().getTime(), o.n)
    audit(user.name, `order ${o.n} collected`)
  })
  const shape = (o) => { const { token, ...rest } = o; const m = inMachine(o.n); return { ...rest, lines: lines(o.n), machine: m?.name ?? null, late: !['ready', 'collected'].includes(o.stage) && o.ready_by < today() } }
  const open = () => all("SELECT * FROM orders WHERE stage<>'collected' ORDER BY ready_by, express DESC, n").map(shape)
  const machines = () => all('SELECT * FROM machines ORDER BY kind DESC, id').map((m) => ({ ...m, left: m.order_n ? Math.max(0, Math.ceil((m.until - now().getTime()) / 60000)) : 0 }))

  route('GET', '/api/orders', 'staff', open)
  route('GET', '/api/orders/:n', 'staff', ({ params }) => { const o = order(params.n); return { ...shape(o), token: o.token } })
  route('POST', '/api/orders', 'staff', ({ body }) => take(body))
  route('GET', '/api/find', 'staff', ({ query }) => { const q = `%${text(query.q, 60)}%`; return all('SELECT * FROM orders WHERE name LIKE ? OR phone LIKE ? OR CAST(n AS TEXT)=? ORDER BY n DESC LIMIT 30', q, q, text(query.q, 60)).map(shape) })
  route('GET', '/api/machines', 'staff', machines)
  route('POST', '/api/machines/:id/load', 'staff', ({ params, body, user }) => load(params.id, body.order, user))
  route('POST', '/api/machines/:id/unload', 'staff', ({ params }) => unload(params.id))
  route('POST', '/api/orders/:n/ready', 'staff', ({ params, body, user }) => ready(params.n, body, user))
  route('POST', '/api/orders/:n/pay', 'staff', ({ params, body, user }) => pay(params.n, body.method, user))
  route('POST', '/api/orders/:n/collect', 'staff', ({ params, user }) => collect(params.n, user))
  route('GET', '/api/prices', 'staff', () => all('SELECT * FROM prices ORDER BY unit DESC, name'))
  route('POST', '/api/prices', 'owner', ({ body }) => { must(['kg', 'item'].includes(body.unit), 'Per kilo or per item'); run('INSERT INTO prices VALUES(?,?,?,?)', id(), str(body.name, 'Name', 80), body.unit, int(body.price, 'Price', 0, 1e7)) })
  route('GET', '/api/till', 'owner', () => ({ days: all("SELECT date(collected/1000,'unixepoch','localtime') day, COUNT(*) orders, SUM(total) total, SUM(CASE WHEN method='cash' THEN total ELSE 0 END) cash, ROUND(SUM(kg),1) kg FROM orders WHERE collected IS NOT NULL GROUP BY day ORDER BY day DESC LIMIT 30"), unpaid: get("SELECT COALESCE(SUM(total),0) n FROM orders WHERE paid=0").n }))
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { const o = get('SELECT * FROM orders WHERE token=?', params.token); must(o, 'That link does not work', 404); return { shop: setting('shop'), currency: setting('currency'), number: o.n, stage: o.stage, readyBy: o.ready_by, total: o.total, paid: !!o.paid, lines: lines(o.n) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_orders', description: 'Orders not yet collected, with promise date', inputSchema: object({}), run: () => open().map(({ phone, ...o }) => o) },
    { name: 'machines', description: 'Which machines are free and minutes left', inputSchema: object({}), run: () => machines() },
    { name: 'find_order', description: 'Find by ticket number or name', inputSchema: object({ query: { type: 'string' } }, ['query']), run: (a) => all('SELECT * FROM orders WHERE name LIKE ? OR CAST(n AS TEXT)=? ORDER BY n DESC LIMIT 10', `%${text(a.query, 60)}%`, text(a.query, 60)).map((o) => { const { phone, ...x } = shape(o); return x }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Washcycle is running: http://localhost:${await build().listen()}`)
