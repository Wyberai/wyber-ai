// Ramp Ready: line maintenance. Aircraft, defects with a deferral limit, work
// orders, parts, independent certification and a go or no-go per aircraft.
// A record-keeping aid only; it is not an approved maintenance system.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS aircraft(reg TEXT PRIMARY KEY, type TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS parts(pn TEXT PRIMARY KEY, name TEXT NOT NULL, stock INTEGER NOT NULL, min INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(n INTEGER PRIMARY KEY AUTOINCREMENT, reg TEXT NOT NULL REFERENCES aircraft(reg), defect TEXT NOT NULL, category TEXT NOT NULL, due TEXT, stage TEXT NOT NULL DEFAULT 'raised', raised TEXT NOT NULL, mechanic_id TEXT, mechanic TEXT, action TEXT NOT NULL DEFAULT '', certifier TEXT, closed TEXT);
CREATE TABLE IF NOT EXISTS used(id TEXT PRIMARY KEY, order_n INTEGER NOT NULL REFERENCES orders(n), pn TEXT NOT NULL REFERENCES parts(pn), qty INTEGER NOT NULL, serial TEXT NOT NULL DEFAULT '', state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS log(id TEXT PRIMARY KEY, order_n INTEGER NOT NULL REFERENCES orders(n), what TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
// AOG grounds the aircraft now; the rest may be flown with until the date.
export const CATEGORIES = { AOG: 0, A: 3, B: 10, C: 30 }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ramp-ready', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3055), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { station: 'North Apron Maintenance' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['station'] })
  const today = () => isoDay(now())

  const order = (n) => { const o = get('SELECT * FROM orders WHERE n=?', Number(n)); must(o, 'Work order not found', 404); return o }
  const part = (pn) => { const p = get('SELECT * FROM parts WHERE pn=?', String(pn)); must(p, 'Part not found', 404); return p }
  const note = (n, what, who) => run('INSERT INTO log VALUES(?,?,?,?,?)', id(), n, what, who, now().getTime())
  const waiting = (n) => all("SELECT u.*, p.name, p.stock FROM used u JOIN parts p ON p.pn=u.pn WHERE order_n=? AND state='wanted'", n)
  const status = (reg) => {
    const open = all("SELECT category, due FROM orders WHERE reg=? AND stage<>'certified'", reg)
    const bad = open.filter((o) => o.category === 'AOG' || o.due < today())
    return { open: open.length, status: bad.length ? 'no-go' : open.length ? 'go with deferrals' : 'go', nextDue: open.map((o) => o.due).filter(Boolean).sort()[0] ?? null }
  }
  const fleet = () => all('SELECT * FROM aircraft ORDER BY reg').map((a) => ({ ...a, ...status(a.reg) }))
  const shape = (o) => ({ ...o, overdue: o.stage !== 'certified' && !!o.due && o.due < today(), waiting: waiting(o.n).length })
  const orders = () => all("SELECT * FROM orders ORDER BY stage='certified', category<>'AOG', due, n DESC LIMIT 300").map(shape)
  const full = (n) => { const o = order(n); return { ...shape(o), parts: all('SELECT u.id, u.pn, u.qty, u.serial, u.state, p.name, p.stock FROM used u JOIN parts p ON p.pn=u.pn WHERE order_n=? ORDER BY u.rowid', o.n), log: all('SELECT what, who, at FROM log WHERE order_n=? ORDER BY at, rowid', o.n) } }

  const raise = (b, who) => tx(() => {
    must(get('SELECT 1 FROM aircraft WHERE reg=?', String(b.reg)), 'Unknown aircraft', 404)
    must(Object.hasOwn(CATEGORIES, b.category), 'Choose a category')
    const due = b.category === 'AOG' ? today() : addDays(today(), CATEGORIES[b.category])
    const n = Number(run('INSERT INTO orders(reg,defect,category,due,raised) VALUES(?,?,?,?,?)', String(b.reg), str(b.defect, 'The defect', 2000), b.category, due, today()).lastInsertRowid)
    note(n, `Raised, category ${b.category}`, who)
    if (b.category === 'AOG') emit('aircraft.aog', { reg: b.reg, order: n })
    return { number: n }
  })
  const open = (n) => { const o = order(n); must(o.stage !== 'certified', 'This work order is certified and closed', 409); return o }
  const want = (n, b, user) => tx(() => { const o = open(n); const p = part(b.pn); const qty = int(b.qty, 'Quantity', 1, 1000); run("INSERT INTO used VALUES(?,?,?,?,?,'wanted')", id(), o.n, p.pn, qty, ''); run("UPDATE orders SET stage=?, certifier=NULL WHERE n=?", p.stock >= qty ? o.stage : 'parts wait', o.n); note(o.n, `Requested ${qty} × ${p.pn}`, user.name) })
  const fit = (uid, serial, user) => tx(() => {
    const u = get("SELECT * FROM used WHERE id=? AND state='wanted'", String(uid))
    must(u, 'Nothing to fit', 404)
    const o = open(u.order_n), p = part(u.pn)
    must(p.stock >= u.qty, `Only ${p.stock} in stores`, 409)
    run('UPDATE parts SET stock=stock-? WHERE pn=?', u.qty, p.pn)
    run("UPDATE used SET state='fitted', serial=? WHERE id=?", str(serial, 'Serial or batch number', 80), u.id)
    note(o.n, `Fitted ${u.qty} × ${p.pn}, serial ${serial}`, user.name)
    if (o.stage === 'parts wait' && !waiting(o.n).length) run("UPDATE orders SET stage='raised' WHERE n=?", o.n)
    if (p.stock - u.qty < p.min) emit('part.low', { pn: p.pn, stock: p.stock - u.qty })
  })
  const work = (n, action, user) => tx(() => {
    const o = open(n)
    must(!waiting(o.n).length, 'Parts are still outstanding', 409)
    const done = str(action, 'What was done', 2000)
    run("UPDATE orders SET stage='in work', action=?, mechanic_id=?, mechanic=?, certifier=NULL WHERE n=?", done, user.id, user.name, o.n)
    note(o.n, 'Work recorded: ' + done, user.name)
  })
  // The person who did the work cannot release it.
  const certify = (n, user) => tx(() => {
    const o = open(n)
    must(o.stage === 'in work', 'Record the work first', 409)
    must(!waiting(o.n).length, 'Parts are still outstanding', 409)
    must(user.role === 'owner', 'Only a certifying engineer releases work', 403)
    must(!user.viaKey, 'A person certifies', 403)
    must(o.mechanic_id !== user.id, 'Someone other than the mechanic must certify', 403)
    run("UPDATE orders SET stage='certified', certifier=?, closed=? WHERE n=?", user.name, today(), o.n)
    note(o.n, 'Certified for release', user.name)
    audit(user.name, `certified work order ${o.n} on ${o.reg}`)
    emit('order.certified', { order: o.n, reg: o.reg })
  })

  route('GET', '/api/fleet', 'staff', fleet)
  route('POST', '/api/fleet', 'owner', ({ body }) => { const reg = str(body.reg, 'Registration', 12).toUpperCase(); must(!get('SELECT 1 FROM aircraft WHERE reg=?', reg), 'Already on the fleet', 409); run('INSERT INTO aircraft VALUES(?,?)', reg, str(body.type, 'Type', 60)) })
  route('GET', '/api/orders', 'staff', orders)
  route('GET', '/api/orders/:n', 'staff', ({ params }) => full(params.n))
  route('POST', '/api/orders', 'staff', ({ body, user }) => raise(body, user.name))
  route('POST', '/api/orders/:n/parts', 'staff', ({ params, body, user }) => want(params.n, body, user))
  route('POST', '/api/used/:id/fit', 'staff', ({ params, body, user }) => fit(params.id, body.serial, user))
  route('POST', '/api/orders/:n/work', 'staff', ({ params, body, user }) => work(params.n, body.action, user))
  route('POST', '/api/orders/:n/certify', 'staff', ({ params, user }) => certify(params.n, user))
  route('GET', '/api/parts', 'staff', () => all('SELECT * FROM parts ORDER BY pn'))
  route('POST', '/api/parts', 'owner', ({ body }) => { run('INSERT INTO parts VALUES(?,?,?,?) ON CONFLICT(pn) DO UPDATE SET name=excluded.name, min=excluded.min, stock=excluded.stock', str(body.pn, 'Part number', 40).toUpperCase(), str(body.name, 'Name', 120), int(body.stock, 'Stock', 0, 1e6), int(body.min, 'Minimum', 0, 1e6)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'fleet_status', description: 'Each aircraft: go, go with deferrals or no-go', inputSchema: object({}), run: () => fleet() },
    { name: 'work_orders', description: 'Work orders with category, due date and stage', inputSchema: object({}), run: () => orders() },
    { name: 'raise_defect', description: 'Raise a defect (category AOG, A, B or C)', inputSchema: object({ reg: s, defect: s, category: s }, ['reg', 'defect', 'category']), run: (a, _c, user) => raise(a, user.name) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ramp Ready is running: http://localhost:${await build().listen()}`)
