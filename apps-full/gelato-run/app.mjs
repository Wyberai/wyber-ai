// Gelato Run: scoops delivered still frozen. Flavours are churned in batches
// with a use-by date, orders are tubs on a timed run with a limit on each run,
// delivery areas have their own fee, and stock comes from the oldest batch.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS flavours(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, allergens TEXT NOT NULL, colour TEXT NOT NULL, price INTEGER NOT NULL, season TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY, flavour TEXT NOT NULL REFERENCES flavours(id), made TEXT NOT NULL, use_by TEXT NOT NULL, tubs INTEGER NOT NULL, left INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS areas(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, fee INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, date TEXT NOT NULL, hour INTEGER NOT NULL, area TEXT NOT NULL REFERENCES areas(id), address TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, lines TEXT NOT NULL, tubs INTEGER NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'placed');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gelato-run', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3131), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Gelato Run', currency: 'USD', runs: '14, 17, 20', capacity: '24', life: '28' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM flavours').length) return
      for (const [n, a, al, c, p, s] of [['Fior di latte', 'Just milk, done properly', 'milk', '#f6eedc', 700, ''], ['Pistachio', 'Roasted, a little salt', 'milk, nuts', '#9dbb6a', 900, ''], ['Dark chocolate sorbet', '70% and water', 'soya', '#4a2a1c', 800, ''], ['Lemon sorbet', 'Sharp', '', '#f6df5a', 700, ''], ['Damson', 'While the trees give it', 'milk', '#7a3560', 850, 'autumn']]) run('INSERT INTO flavours VALUES(?,?,?,?,?,?,?)', id(), n, a, al, c, p, s)
      run('INSERT INTO areas VALUES(?,?,?)', id(), 'Town centre', 200); run('INSERT INTO areas VALUES(?,?,?)', id(), 'Outer villages', 450)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'runs', 'capacity', 'life'] })
  const today = () => isoDay(now())
  const runHours = () => setting('runs').split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 24).sort((a, b) => a - b)

  const inStock = (fid, on = today()) => get('SELECT COALESCE(SUM(left),0) n FROM batches WHERE flavour=? AND use_by>=?', fid, on).n
  const flavours = () => all('SELECT * FROM flavours ORDER BY season, name').map((f) => { const n = inStock(f.id); return { ...f, left: n, stage: n === 0 ? (f.season ? 'seasonal' : 'gone') : n <= 4 ? 'low' : 'churned' } })
  const loaded = (date, hour) => get("SELECT COALESCE(SUM(tubs),0) n FROM orders WHERE date=? AND hour=? AND state<>'cancelled'", date, hour).n
  // Orders close an hour before the van leaves.
  const runs = () => [0, 1, 2].flatMap((i) => { const date = addDays(today(), i); return runHours().filter((hr) => i > 0 || now().getHours() < hr - 1).map((hour) => ({ date, hour, room: Math.max(0, Number(setting('capacity')) - loaded(date, hour)) })) })

  const order = (b) => tx(() => { const r = runs().find((x) => x.date === b.date && x.hour === Number(b.hour)); must(r, 'That run has left', 409); const area = get('SELECT * FROM areas WHERE id=?', String(b.area)); must(area, 'Choose your area'); const lines = []; let tubs = 0, total = area.fee; for (const [fid, q] of Object.entries(b.tubs ?? {})) { const n = int(q || 0, 'Tubs', 0, 20); if (!n) continue; const f = get('SELECT * FROM flavours WHERE id=?', fid); must(f, 'Unknown flavour'); must(inStock(f.id, r.date) >= n, `Only ${inStock(f.id, r.date)} tubs of ${f.name}`, 409); let need = n; const from = []; for (const x of all('SELECT * FROM batches WHERE flavour=? AND left>0 AND use_by>=? ORDER BY use_by, made', f.id, r.date)) { const take = Math.min(need, x.left); run('UPDATE batches SET left=left-? WHERE id=?', take, x.id); from.push([x.id, take]); need -= take; if (!need) break } lines.push({ flavour: f.name, qty: n, from }); tubs += n; total += n * f.price } must(tubs > 0, 'Choose some tubs'); must(tubs <= r.room, `That run has room for ${r.room} tubs`, 409); const oid = id(), token = id() + id(), ref = 'GR' + String(get('SELECT COUNT(*) n FROM orders').n + 301), to = email(b.email); run('INSERT INTO orders(id,token,ref,date,hour,area,address,name,email,phone,lines,tubs,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, r.date, r.hour, area.id, str(b.address, 'Address', 200), str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), JSON.stringify(lines), tubs, total); notify(to, `${ref}: ${r.date} at ${r.hour}:00`, `/?order=${token}`); emit('order.placed', { ref, tubs }); return { token, ref, total } })
  const cancel = (o) => tx(() => { must(o.state === 'placed', 'Too late to cancel', 409); for (const l of JSON.parse(o.lines)) for (const [bid, n] of l.from) run('UPDATE batches SET left=left+? WHERE id=?', n, bid); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) })
  const move = (oid, to, user) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); must((to === 'on the van' && o.state === 'placed') || (to === 'delivered' && o.state === 'on the van'), `This order is ${o.state}`, 409); run('UPDATE orders SET state=? WHERE id=?', to, o.id); if (to === 'on the van') notify(o.email, `${o.ref} is on its way`, 'Clear a space in the freezer.'); audit(user.name, `${o.ref} ${to}`) }
  const orders = () => all("SELECT o.*, a.name area_name FROM orders o JOIN areas a ON a.id=o.area WHERE o.date>=? AND o.state<>'cancelled' ORDER BY o.date, o.hour, a.name, o.address", addDays(today(), -1)).map(({ token, lines, ...o }) => ({ ...o, lines: JSON.parse(lines).map(({ from, ...l }) => l) }))

  route('GET', '/api/kitchen', 'staff', () => ({ today: today(), currency: setting('currency'), capacity: Number(setting('capacity')), flavours: flavours(), orders: orders(), batches: all('SELECT b.*, f.name flavour_name FROM batches b JOIN flavours f ON f.id=b.flavour WHERE b.left>0 ORDER BY b.use_by') }))
  route('POST', '/api/batches', 'staff', ({ body, user }) => { const f = get('SELECT * FROM flavours WHERE id=?', String(body.flavour)); must(f, 'Choose a flavour'); const tubs = int(body.tubs, 'Tubs', 1, 1000); run('INSERT INTO batches VALUES(?,?,?,?,?,?)', id(), f.id, today(), addDays(today(), Number(setting('life'))), tubs, tubs); audit(user.name, `churned ${tubs} ${f.name}`) })
  route('POST', '/api/batches/:id/bin', 'staff', ({ params, user }) => { const r = run('UPDATE batches SET left=0 WHERE id=? AND left>0', params.id); must(r.changes, 'Nothing left', 409); audit(user.name, 'binned a batch') })
  route('POST', '/api/orders/:id/move', 'staff', ({ params, body, user }) => move(params.id, body.to, user))
  route('POST', '/api/flavours', 'owner', ({ body }) => run('INSERT INTO flavours VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, allergens=excluded.allergens, colour=excluded.colour, price=excluded.price, season=excluded.season', id(), str(body.name, 'Flavour', 60), str(body.about, 'About', 120), String(body.allergens ?? '').slice(0, 80), /^#[0-9a-f]{6}$/i.test(body.colour) ? body.colour : '#eeddcc', int(body.price, 'Price', 0, 1e6), String(body.season ?? '').slice(0, 20)))
  route('POST', '/api/areas', 'owner', ({ body }) => run('INSERT INTO areas VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET fee=excluded.fee', id(), str(body.name, 'Area', 60), int(body.fee, 'Fee', 0, 1e6)))

  route('GET', '/api/public/menu', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), areas: all('SELECT * FROM areas ORDER BY fee'), runs: runs().filter((r) => r.room > 0), flavours: flavours().map(({ left, ...f }) => f) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('gelato:' + req.socket.remoteAddress, 12); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ shop: setting('shop'), currency: setting('currency'), ref: o.ref, date: o.date, hour: o.hour, state: o.state, total: o.total, lines: JSON.parse(o.lines).map(({ from, ...l }) => l) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'freezer', description: 'Tubs left per flavour and batches near use-by', inputSchema: object({}), run: () => ({ flavours: flavours().map((f) => ({ name: f.name, tubs: f.left, status: f.stage })), use_within_7_days: all('SELECT f.name, b.left, b.use_by FROM batches b JOIN flavours f ON f.id=b.flavour WHERE b.left>0 AND b.use_by<=?', addDays(today(), 7)) }) },
    { name: 'van_runs', description: 'Orders for upcoming runs', inputSchema: object({}), run: () => orders().map((o) => ({ ref: o.ref, date: o.date, hour: o.hour, area: o.area_name, tubs: o.tubs, state: o.state })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gelato Run is running: http://localhost:${await build().listen()}`)
