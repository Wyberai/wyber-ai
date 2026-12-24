// Cellar Door: wines chosen by the person pouring. Bottles with pourer's
// notes, stock and allocations for members, age checked at order, cases with a
// discount, and a monthly club pick.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS wines(id TEXT PRIMARY KEY, name TEXT NOT NULL, grower TEXT NOT NULL, vintage INTEGER NOT NULL, style TEXT NOT NULL, grape TEXT NOT NULL, note TEXT NOT NULL, pourer TEXT NOT NULL, goes_with TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, allocation INTEGER NOT NULL DEFAULT 0, UNIQUE(name, vintage));
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, born TEXT NOT NULL, bottles INTEGER NOT NULL, style TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, member TEXT, name TEXT NOT NULL, email TEXT NOT NULL, lines TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'to pack', kind TEXT NOT NULL, at TEXT NOT NULL, id_checked TEXT);
`
export const STYLES = ['red', 'white', 'rose', 'orange', 'sparkling']
export function age(born, on) { const a = Number(on.slice(0, 4)) - Number(born.slice(0, 4)); return on.slice(5) < born.slice(5) ? a - 1 : a }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cellar-door', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3134), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Cellar Door', currency: 'USD', legalAge: '21', caseOff: '10' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'legalAge', 'caseOff'] })
  const today = () => isoDay(now())
  const month = () => today().slice(0, 7)

  const wine = (w) => { const x = get('SELECT * FROM wines WHERE id=?', String(w)); must(x, 'Wine not found', 404); return x }
  const stage = (w) => (w.stock === 0 ? 'gone' : w.allocation ? 'allocated' : w.stock <= 12 ? 'last case' : 'stocked')
  const wines = () => all('SELECT * FROM wines ORDER BY style, price').map((w) => ({ ...w, stage: stage(w) }))
  const oldEnough = (born) => { const b = day(born, 'Date of birth'); must(age(b, today()) >= Number(setting('legalAge')), `You must be ${setting('legalAge')} or over`, 403); return b }

  // Allocated wines: members only, a few each. Twelve bottles or more earn the case discount.
  const place = (b, member, kind = 'shop') => { const want = Object.entries(b.lines ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Nothing chosen'); const lines = []; let total = 0, bottles = 0; for (const [wid, q] of want) { const w = wine(wid), qty = int(q, 'Bottles', 1, 60); if (w.allocation && kind === 'shop') { must(member, `${w.name} is for members only`, 403); const had = all("SELECT lines FROM orders WHERE member=? AND state<>'cancelled'", member.id).flatMap((o) => JSON.parse(o.lines)).filter((l) => l.wine === w.id).reduce((s, l) => s + l.qty, 0); must(had + qty <= w.allocation, `${w.name}: ${w.allocation} bottles per member`, 409) } must(run('UPDATE wines SET stock=stock-? WHERE id=? AND stock>=?', qty, w.id, qty).changes, `Only ${w.stock} of ${w.name}`, 409); lines.push({ wine: w.id, name: `${w.name} ${w.vintage}`, qty, price: w.price }); total += qty * w.price; bottles += qty } if (bottles >= 12) total = Math.round(total * (100 - Number(setting('caseOff'))) / 100); const oid = id(), token = id() + id(), ref = 'CD' + String(get('SELECT COUNT(*) n FROM orders').n + 501); const name = member?.name ?? str(b.name, 'Name', 60), to = member?.email ?? email(b.email); run('INSERT INTO orders(id,token,ref,member,name,email,lines,total,kind,at) VALUES(?,?,?,?,?,?,?,?,?,?)', oid, token, ref, member?.id ?? null, name, to, JSON.stringify(lines), total, kind, today()); notify(to, `${ref} at ${setting('shop')}`, `Bring photo ID when you collect. /?order=${token}`); emit('order.placed', { ref }); return { ref, token, total } }
  const memberBy = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const join_ = (b) => { const born = oldEnough(b.born), to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You are a member already', 409); must(b.style === 'any' || STYLES.includes(b.style), 'Choose a style'); const token = id() + id(); run('INSERT INTO members(id,token,name,email,born,bottles,style) VALUES(?,?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, born, int(b.bottles, 'Bottles a month', 2, 6), b.style); notify(to, `Welcome to ${setting('shop')}`, `/?me=${token}`); return { token } }
  // The monthly pick: each member gets bottles in their style that they have not had lately.
  const clubRun = (user) => tx(() => { let made = 0, missed = 0; for (const m of all("SELECT * FROM members WHERE state='active'")) { if (get("SELECT 1 FROM orders WHERE member=? AND kind='club' AND at LIKE ?", m.id, month() + '%')) continue; const had = all("SELECT lines FROM orders WHERE member=? AND kind='club' ORDER BY rowid DESC LIMIT 3", m.id).flatMap((o) => JSON.parse(o.lines)).map((l) => l.wine); const pool = wines().filter((w) => w.stock > 0 && !w.allocation && (m.style === 'any' || w.style === m.style)).sort((a, b) => had.filter((x) => x === a.id).length - had.filter((x) => x === b.id).length || b.stock - a.stock); const lines = {}; let need = m.bottles; for (let i = 0; need && pool.length && i < 60; i++) { const w = pool[i % pool.length]; if ((lines[w.id] ?? 0) < w.stock) { lines[w.id] = (lines[w.id] ?? 0) + 1; need-- } } if (need) { missed++; continue } place({ lines }, m, 'club'); made++ } audit(user.name, `club run: ${made}`); return { made, missed } })
  const orders = () => all("SELECT * FROM orders WHERE state='to pack' OR state='ready' OR at=? ORDER BY state<>'to pack', ref DESC", today()).map(({ token, lines, ...o }) => ({ ...o, lines: JSON.parse(lines) }))
  // Nothing is handed over until photo ID has been seen.
  const move = (oid, b, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); if (b.to === 'ready') { must(o.state === 'to pack', 'Not waiting', 409); run("UPDATE orders SET state='ready' WHERE id=?", o.id); notify(o.email, `${o.ref} is ready`, 'Bring photo ID.') } else if (b.to === 'collected') { must(o.state === 'ready', 'Pack it first', 409); must(b.idSeen === true, 'Check photo ID before handing over', 409); run("UPDATE orders SET state='collected', id_checked=? WHERE id=?", `${today()} ${user.name}`, o.id) } else { must(b.to === 'cancelled' && ['to pack', 'ready'].includes(o.state), 'Cannot do that', 409); for (const l of JSON.parse(o.lines)) run('UPDATE wines SET stock=stock+? WHERE id=?', l.qty, l.wine); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) } audit(user.name, `${o.ref} ${b.to}`) })

  route('GET', '/api/cellar', 'staff', () => ({ today: today(), currency: setting('currency'), wines: wines(), orders: orders(), members: all('SELECT id, name, email, bottles, style, state FROM members ORDER BY name') }))
  route('POST', '/api/wines', 'owner', ({ body }) => { must(STYLES.includes(body.style), 'Style'); run('INSERT INTO wines(id,name,grower,vintage,style,grape,note,pourer,goes_with,price,stock,allocation) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name,vintage) DO UPDATE SET grower=excluded.grower, style=excluded.style, grape=excluded.grape, note=excluded.note, pourer=excluded.pourer, goes_with=excluded.goes_with, price=excluded.price, stock=stock+excluded.stock, allocation=excluded.allocation', id(), str(body.name, 'Wine', 80), str(body.grower, 'Grower', 80), int(body.vintage, 'Vintage', 1900, 2100), body.style, str(body.grape, 'Grape', 60), str(body.note, 'Note', 300), str(body.pourer, 'Poured by', 40), text(body.goes_with, 100), int(body.price, 'Price', 0, 1e7), int(body.stock ?? 0, 'Bottles received', 0, 10000), int(body.allocation ?? 0, 'Per member', 0, 24)) })
  route('POST', '/api/club', 'owner', ({ user }) => clubRun(user))
  route('POST', '/api/orders/:id/move', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const publicWines = () => wines().map(({ stock, ...w }) => w)
  route('GET', '/api/public/wines', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), legalAge: Number(setting('legalAge')), caseOff: Number(setting('caseOff')), wines: publicWines() }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('wine:' + req.socket.remoteAddress, 10); oldEnough(body.born); return tx(() => place(body, null)) })
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 8); return join_(body) })
  const view = (m) => ({ shop: setting('shop'), currency: setting('currency'), name: m.name, state: m.state, bottles: m.bottles, style: m.style, wines: publicWines().filter((w) => w.allocation && w.stage !== 'gone'), orders: all('SELECT ref, kind, total, state, at, lines FROM orders WHERE member=? ORDER BY rowid DESC LIMIT 12', m.id).map((o) => ({ ...o, lines: JSON.parse(o.lines) })) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(memberBy(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const m = memberBy(params.token); if (body.action === 'order') { must(m.state === 'active', 'Your membership is paused', 409); tx(() => place(body, m)) } else { must(['pause', 'resume'].includes(body.action), 'Unknown action'); run('UPDATE members SET state=? WHERE id=?', body.action === 'pause' ? 'paused' : 'active', m.id) } return view(memberBy(params.token)) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { const o = get('SELECT * FROM orders WHERE token=?', params.token); must(o, 'Order not found', 404); return { shop: setting('shop'), currency: setting('currency'), ref: o.ref, state: o.state, total: o.total, lines: JSON.parse(o.lines).map(({ name, qty, price }) => ({ name, qty, price })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'wine_list', description: 'Wines with pourer notes and pairings', inputSchema: object({ style: { type: 'string' } }), run: (a) => publicWines().filter((w) => !a.style || w.style === a.style).map(({ id: _, ...w }) => w) },
    { name: 'cellar_stock', description: 'Bottles in stock and orders waiting', inputSchema: object({}), run: () => ({ wines: wines().map((w) => ({ name: w.name, vintage: w.vintage, bottles: w.stock })), waiting: orders().filter((o) => o.state !== 'collected').map((o) => ({ ref: o.ref, state: o.state })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cellar Door is running: http://localhost:${await build().listen()}`)
