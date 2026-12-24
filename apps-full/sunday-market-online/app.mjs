// Sunday Market Online: stalls you can order from midweek. One basket across
// stalls, orders close before market day, each stall packs its own part, the
// collection tent sees what has arrived, and stalls are settled after commission.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stalls(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, email TEXT NOT NULL, closed_week TEXT);
CREATE TABLE IF NOT EXISTS goods(id TEXT PRIMARY KEY, stall TEXT NOT NULL REFERENCES stalls(id), name TEXT NOT NULL, unit TEXT NOT NULL, price INTEGER NOT NULL, weekly INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, UNIQUE(stall, name));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, market TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', paid TEXT);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, ord TEXT NOT NULL REFERENCES orders(id), good TEXT NOT NULL, stall TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', settled TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sunday-market-online', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3176), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { market: 'Sunday Market Online', currency: 'USD', marketDay: '0', closeDaysBefore: '2', closeTime: '18:00', commission: '8' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM stalls').length) for (const [n, a, goods] of [['Greenacre Veg', 'Picked on Saturday', [['Veg box', 'box', 1400, 30], ['New potatoes', 'kg', 350, 50], ['Salad bag', 'bag', 300, 40]]], ['Loaf and Crumb', 'Sourdough and buns', [['Country sourdough', 'loaf', 600, 25], ['Cinnamon buns', 'four', 900, 18]]], ['The Honey Cart', 'From hives two miles off', [['Set honey', 'jar', 750, 40], ['Comb honey', 'piece', 1100, 8]]]]) { const sid = id(); run('INSERT INTO stalls(id,token,name,about,email) VALUES(?,?,?,?,?)', sid, id() + id(), n, a, n.split(' ')[0].toLowerCase() + '@example.test'); for (const [g, u, p, w] of goods) run('INSERT INTO goods(id,stall,name,unit,price,weekly) VALUES(?,?,?,?,?,?)', id(), sid, g, u, p, w) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['market', 'currency', 'marketDay', 'closeDaysBefore', 'closeTime', 'commission'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const nextMarket = () => { let d = today(); while (String(new Date(d + 'T12:00:00Z').getUTCDay()) !== setting('marketDay')) d = addDays(d, 1); return d }
  const closes = (m) => addDays(m, -Number(setting('closeDaysBefore')))
  const open = (m) => today() < closes(m) || (today() === closes(m) && clock() < setting('closeTime'))
  // Orders go to the next market that is still open for them.
  const market = () => { const m = nextMarket(); return open(m) ? m : addDays(m, 7) }
  const ordered = (gid, m) => get("SELECT COALESCE(SUM(l.qty),0) n FROM lines l JOIN orders o ON o.id=l.ord WHERE l.good=? AND o.market=? AND o.state<>'cancelled' AND l.state<>'short'", gid, m).n
  const stallStage = (s, m) => { if (s.closed_week === m) return 'closed'; const g = all('SELECT * FROM goods WHERE stall=? AND off=0', s.id); const left = g.map((x) => x.weekly - ordered(x.id, m)); return !left.some((n) => n > 0) ? 'closed' : left.some((n) => n <= 5) ? 'low' : 'taking orders' }
  const shelf = (m = market()) => all('SELECT * FROM stalls ORDER BY name').map((s) => ({ id: s.id, name: s.name, about: s.about, stage: stallStage(s, m), goods: all('SELECT * FROM goods WHERE stall=? AND off=0 ORDER BY price', s.id).map((g) => ({ id: g.id, name: g.name, unit: g.unit, price: g.price, left: s.closed_week === m ? 0 : Math.max(0, g.weekly - ordered(g.id, m)) })) }))

  const order = (b) => tx(() => { const want = Object.entries(b.items ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Your basket is empty'); const m = market(); const picked = want.map(([gid, q]) => { const g = get('SELECT g.*, s.closed_week FROM goods g JOIN stalls s ON s.id=g.stall WHERE g.id=? AND g.off=0', gid); must(g && g.closed_week !== m, 'That stall is not taking orders', 409); const qty = int(q, g.name, 1, 50), left = g.weekly - ordered(g.id, m); must(qty <= left, left > 0 ? `Only ${left} ${g.name} left` : `${g.name} is sold out`, 409); return [g, qty] }); const oid = id(), token = id() + id(), ref = 'SM' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email); run('INSERT INTO orders(id,token,ref,market,name,email) VALUES(?,?,?,?,?,?)', oid, token, ref, m, str(b.name, 'Name', 60), to); for (const [g, qty] of picked) run('INSERT INTO lines(id,ord,good,stall,name,qty,price) VALUES(?,?,?,?,?,?,?)', id(), oid, g.id, g.stall, g.name, qty, g.price); notify(to, `${ref}: collect on ${m}`, `/?order=${token}`); emit('order.placed', { ref, market: m }); return { token, ref, market: m, total: total(oid) } })
  const lines = (oid) => all('SELECT l.*, s.name stall_name FROM lines l JOIN stalls s ON s.id=l.stall WHERE l.ord=? ORDER BY s.name, l.name', oid)
  const total = (oid) => get("SELECT COALESCE(SUM(qty*price),0) n FROM lines WHERE ord=? AND state<>'short'", oid).n
  const stallBy = (t) => { const s = get('SELECT * FROM stalls WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const saveGood = (s, b) => run('INSERT INTO goods(id,stall,name,unit,price,weekly,off) VALUES(?,?,?,?,?,?,?) ON CONFLICT(stall,name) DO UPDATE SET unit=excluded.unit, price=excluded.price, weekly=excluded.weekly, off=excluded.off', id(), s.id, str(b.name, 'Item', 60), str(b.unit, 'Unit', 20), int(b.price, 'Price', 1, 1e6), int(b.weekly, 'A week', 0, 10000), b.off ? 1 : 0)
  const stallAct = (s, b) => tx(() => { if (b.action === 'packed' || b.action === 'short') { const l = get("SELECT l.*, o.email, o.ref, o.market, o.state ostate, o.token FROM lines l JOIN orders o ON o.id=l.ord WHERE l.id=? AND l.stall=?", String(b.line), s.id); must(l && l.state === 'ordered' && l.ostate === 'ordered', 'Nothing to pack', 404); run('UPDATE lines SET state=? WHERE id=?', b.action, l.id); if (b.action === 'short') notify(l.email, `${l.ref}: ${s.name} cannot supply ${l.name}`, `It has been taken off your total. /?order=${l.token}`) } else if (b.action === 'away') { run('UPDATE stalls SET closed_week=? WHERE id=?', b.on ? market() : null, s.id) } else { must(b.action === 'good', 'Unknown action'); saveGood(s, b) } })
  const hand = (oid, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state === 'ordered', 'Nothing to hand over', 404); must(o.market === today(), `That order is for ${o.market}`, 409); must(!lines(o.id).some((l) => l.state === 'ordered'), 'A stall has not dropped their part off yet', 409); run("UPDATE orders SET state='collected', paid=? WHERE id=?", today(), o.id); audit(user.name, `${o.ref} collected, took ${total(o.id)}`) })
  const settlement = () => { const c = Number(setting('commission')); return all("SELECT s.id, s.name, SUM(l.qty*l.price) sales FROM lines l JOIN orders o ON o.id=l.ord JOIN stalls s ON s.id=l.stall WHERE o.state='collected' AND l.state='packed' AND l.settled IS NULL GROUP BY s.id ORDER BY s.name").map((x) => ({ ...x, commission: Math.round((x.sales * c) / 100), payable: x.sales - Math.round((x.sales * c) / 100) })) }

  route('GET', '/api/tent', 'staff', () => ({ today: today(), currency: setting('currency'), market: market(), orders: all("SELECT * FROM orders WHERE state='ordered' ORDER BY market, ref").map(({ token, ...o }) => ({ ...o, lines: lines(o.id), total: total(o.id) })), stalls: all('SELECT * FROM stalls ORDER BY name').map((s) => ({ id: s.id, name: s.name, about: s.about, email: s.email, token: s.token, stage: stallStage(s, market()) })), settlement: settlement() }))
  route('POST', '/api/orders/:id/collect', 'staff', ({ params, user }) => hand(params.id, user))
  route('POST', '/api/stalls', 'owner', ({ body }) => tx(() => { const name = str(body.name, 'Stall', 60), to = email(body.email); const old = get('SELECT * FROM stalls WHERE name=?', name); const token = old?.token ?? id() + id(); run('INSERT INTO stalls(id,token,name,about,email) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, email=excluded.email', id(), token, name, str(body.about, 'About', 160), to); notify(to, `Your stall page for ${setting('market')}`, `/?stall=${token}`); return { token } }))
  route('POST', '/api/stalls/:id/settle', 'owner', ({ params, user }) => tx(() => { const due = settlement().find((x) => x.id === params.id); must(due, 'Nothing to settle', 409); run("UPDATE lines SET settled=? WHERE stall=? AND state='packed' AND settled IS NULL AND ord IN (SELECT id FROM orders WHERE state='collected')", today(), params.id); audit(user.name, `paid ${due.name} ${due.payable}`); return due }))

  route('GET', '/api/public/market', 'anyone', () => ({ name: setting('market'), currency: setting('currency'), market: market(), closes: `${closes(market())} ${setting('closeTime')}`, stalls: shelf() }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('mkt:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ market_name: setting('market'), currency: setting('currency'), ref: o.ref, state: o.state, market: o.market, total: total(o.id), canCancel: o.state === 'ordered' && open(o.market), lines: lines(o.id).map((l) => ({ name: l.name, qty: l.qty, price: l.price, stall: l.stall_name, state: l.state })) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { const o = byToken(params.token); must(view(o).canCancel, 'Orders have closed: the stalls are preparing it', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); return view(byToken(params.token)) })
  const stallView = (s) => ({ market_name: setting('market'), currency: setting('currency'), market: market(), today: today(), name: s.name, away: s.closed_week === market(), goods: all('SELECT id, name, unit, price, weekly, off FROM goods WHERE stall=? ORDER BY name', s.id), to_pack: all("SELECT l.id, l.name, l.qty, l.state, o.ref, o.market, o.name customer FROM lines l JOIN orders o ON o.id=l.ord WHERE l.stall=? AND o.state='ordered' ORDER BY o.market, l.name, o.ref", s.id), owed: settlement().find((x) => x.id === s.id)?.payable ?? 0 })
  route('GET', '/api/public/stall/:token', 'anyone', ({ params }) => stallView(stallBy(params.token)))
  route('POST', '/api/public/stall/:token', 'anyone', ({ params, body, req }) => { limit('stall:' + req.socket.remoteAddress, 120); stallAct(stallBy(params.token), body); return stallView(stallBy(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'this_week', description: 'What stalls have left for the next open market', inputSchema: object({}), run: () => ({ market: market(), stalls: shelf().map(({ id: _, ...s }) => ({ ...s, goods: s.goods.map(({ id: __, ...g }) => g) })) }) },
    { name: 'picking_totals', description: 'How much of each item each stall must bring', inputSchema: object({}), run: () => all("SELECT o.market, s.name stall, l.name item, SUM(l.qty) qty FROM lines l JOIN orders o ON o.id=l.ord JOIN stalls s ON s.id=l.stall WHERE o.state='ordered' AND l.state<>'short' GROUP BY o.market, s.id, l.name ORDER BY o.market, s.name") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sunday Market Online is running: http://localhost:${await build().listen()}`)
