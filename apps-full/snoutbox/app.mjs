// Snoutbox: a monthly box for dogs and cats. Plans with a subscriber limit,
// each pet's size and allergies, a monthly run that picks safe items, billing
// state, and a packing list.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, treats INTEGER NOT NULL, toys INTEGER NOT NULL, cap INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, type TEXT NOT NULL, animal TEXT NOT NULL, size TEXT NOT NULL, contains TEXT NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, plan TEXT NOT NULL REFERENCES plans(id), pet TEXT NOT NULL, animal TEXT NOT NULL, size TEXT NOT NULL, avoid TEXT NOT NULL, owner TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active', since TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS boxes(id TEXT PRIMARY KEY, sub TEXT NOT NULL REFERENCES subs(id), month TEXT NOT NULL, price INTEGER NOT NULL, items TEXT NOT NULL, short INTEGER NOT NULL DEFAULT 0, paid TEXT, sent TEXT, loved TEXT, UNIQUE(sub, month));
`
export const ANIMALS = ['dog', 'cat']
export const SIZES = ['small', 'medium', 'large']
export const words = (s) => [...new Set(String(s ?? '').toLowerCase().split(/[,;]/).map((w) => w.trim()).filter((w) => w && w !== 'none'))].slice(0, 10)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'snoutbox', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3115), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { club: 'Snoutbox', currency: 'USD' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM plans').length) return
      run('INSERT INTO plans(id,name,about,price,treats,toys,cap) VALUES(?,?,?,?,?,?,?)', id(), 'Nibble', 'Two treats and a toy', 1800, 2, 1, 100)
      run('INSERT INTO plans(id,name,about,price,treats,toys,cap) VALUES(?,?,?,?,?,?,?)', id(), 'Feast', 'Four treats and two toys', 3200, 4, 2, 60)
      for (const [n, t, a, s, c, q] of [['Sweet potato chews', 'treat', 'dog', 'any', '', 80], ['Chicken twists', 'treat', 'dog', 'any', 'chicken', 80], ['Salmon bites', 'treat', 'dog', 'any', 'fish', 60], ['Peanut biscuits', 'treat', 'dog', 'any', 'peanut, wheat', 60], ['Lamb strips', 'treat', 'dog', 'any', 'lamb', 40], ['Tuna flakes', 'treat', 'cat', 'any', 'fish', 60], ['Duck morsels', 'treat', 'cat', 'any', 'duck', 60], ['Cat grass pot', 'treat', 'cat', 'any', '', 30], ['Rope knot', 'toy', 'dog', 'any', '', 50], ['Squeaky fox', 'toy', 'dog', 'small', '', 25], ['Tug ring', 'toy', 'dog', 'large', '', 25], ['Feather wand', 'toy', 'cat', 'any', '', 40], ['Crinkle ball', 'toy', 'cat', 'any', '', 40]]) run('INSERT INTO items VALUES(?,?,?,?,?,?,?)', id(), n, t, a, s, c, q)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency'] })
  const month = () => isoDay(now()).slice(0, 7)

  const plan = (p) => { const x = get('SELECT * FROM plans WHERE id=?', String(p)); must(x, 'Plan not found', 404); return x }
  const members = (pid) => get("SELECT COUNT(*) n FROM subs WHERE plan=? AND state<>'ended'", pid).n
  const stage = (p) => (p.state === 'paused' ? 'paused' : members(p.id) >= p.cap ? 'limited' : 'open')
  const plans = () => all('SELECT * FROM plans ORDER BY price').map((p) => ({ ...p, members: members(p.id), stage: stage(p) }))

  const join_ = (b) => tx(() => { const p = plan(b.plan); must(stage(p) === 'open', 'That plan is not taking new pets', 409); must(ANIMALS.includes(b.animal), 'Dog or cat'); must(SIZES.includes(b.size), 'Small, medium or large'); const token = id() + id(), to = email(b.email); run('INSERT INTO subs(id,token,plan,pet,animal,size,avoid,owner,email,address,since) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, p.id, str(b.pet, "Pet's name", 40), b.animal, b.size, JSON.stringify(words(b.avoid)), str(b.owner, 'Your name', 60), to, str(b.address, 'Address', 300), isoDay(now())); notify(to, `Welcome to ${setting('club')}`, `/?me=${token}`); emit('pet.joined', { plan: p.name, animal: b.animal }); return { token } })
  // Nothing containing something the pet avoids; prefer what they have not had lately.
  const pick = (s, type, n) => { const avoid = JSON.parse(s.avoid); const recent = all('SELECT items FROM boxes WHERE sub=? ORDER BY month DESC LIMIT 3', s.id).flatMap((b) => JSON.parse(b.items)); const safe = all('SELECT * FROM items WHERE type=? AND animal=? AND stock>0 AND (size=? OR size=?)', type, s.animal, 'any', s.size).filter((i) => !words(i.contains).some((c) => avoid.some((a) => c.includes(a) || a.includes(c)))); safe.sort((a, b) => recent.filter((r) => r === a.name).length - recent.filter((r) => r === b.name).length || b.stock - a.stock || a.name.localeCompare(b.name)); return safe.slice(0, n) }
  const runMonth = (user) => tx(() => { const m = month(); let made = 0, short = 0; for (const s of all("SELECT * FROM subs WHERE state='active' ORDER BY since, rowid")) { if (get('SELECT 1 FROM boxes WHERE sub=? AND month=?', s.id, m)) continue; const p = plan(s.plan); const chosen = [...pick(s, 'treat', p.treats), ...pick(s, 'toy', p.toys)]; for (const i of chosen) run('UPDATE items SET stock=stock-1 WHERE id=?', i.id); const missing = p.treats + p.toys - chosen.length; if (missing) short++; run('INSERT INTO boxes(id,sub,month,price,items,short) VALUES(?,?,?,?,?,?)', id(), s.id, m, p.price, JSON.stringify(chosen.map((i) => i.name)), missing); made++ } audit(user.name, `made ${made} box(es) for ${m}`); return { made, short } })
  const boxes = (m) => all('SELECT b.*, s.pet, s.animal, s.size, s.avoid, s.owner, s.address FROM boxes b JOIN subs s ON s.id=b.sub WHERE b.month=? ORDER BY b.sent IS NOT NULL, s.owner', m).map((b) => ({ ...b, items: JSON.parse(b.items), avoid: JSON.parse(b.avoid) }))
  const send = (bid, user) => { const b = get('SELECT * FROM boxes WHERE id=?', String(bid)); must(b, 'Box not found', 404); must(b.paid, 'Not paid yet', 409); must(!b.sent, 'Already sent', 409); must(!b.short, 'The box is short: fill it first', 409); run('UPDATE boxes SET sent=? WHERE id=?', isoDay(now()), b.id); const s = get('SELECT * FROM subs WHERE id=?', b.sub); notify(s.email, `${s.pet}'s box is on its way`, `/?me=${s.token}`); audit(user.name, 'sent a box') }
  const refill = (bid, user) => tx(() => { const b = get('SELECT * FROM boxes WHERE id=?', String(bid)); must(b && b.short, 'Nothing missing', 409); const s = get('SELECT * FROM subs WHERE id=?', b.sub), p = plan(s.plan); const have = JSON.parse(b.items); const want = [['treat', p.treats], ['toy', p.toys]].flatMap(([t, n]) => { const got = have.filter((name) => get('SELECT type FROM items WHERE name=?', name)?.type === t).length; return got >= n ? [] : pick(s, t, 20).filter((i) => !have.includes(i.name)).slice(0, n - got) }); must(want.length, `Nothing safe in stock for ${s.pet}`, 409); for (const i of want) run('UPDATE items SET stock=stock-1 WHERE id=?', i.id); run('UPDATE boxes SET items=?, short=? WHERE id=?', JSON.stringify([...have, ...want.map((i) => i.name)]), Math.max(0, b.short - want.length), b.id); audit(user.name, 'filled a short box') })

  route('GET', '/api/club', 'staff', () => ({ month: month(), currency: setting('currency'), plans: plans(), items: all('SELECT * FROM items ORDER BY animal, type, name'), boxes: boxes(month()), subs: all('SELECT s.id, s.pet, s.animal, s.owner, s.email, s.state, s.since, p.name plan FROM subs s JOIN plans p ON p.id=s.plan ORDER BY s.state, s.owner') }))
  route('POST', '/api/run', 'owner', ({ user }) => runMonth(user))
  route('POST', '/api/boxes/:id/paid', 'staff', ({ params, user }) => { const r = run('UPDATE boxes SET paid=? WHERE id=? AND paid IS NULL', isoDay(now()), params.id); must(r.changes, 'Already paid', 409); audit(user.name, 'payment received') })
  route('POST', '/api/boxes/:id/fill', 'staff', ({ params, user }) => refill(params.id, user))
  route('POST', '/api/boxes/:id/sent', 'staff', ({ params, user }) => send(params.id, user))
  route('POST', '/api/items', 'staff', ({ body }) => { must(['treat', 'toy'].includes(body.type), 'Treat or toy'); must(ANIMALS.includes(body.animal), 'Dog or cat'); must(body.size === 'any' || SIZES.includes(body.size), 'Size'); run('INSERT INTO items VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET type=excluded.type, animal=excluded.animal, size=excluded.size, contains=excluded.contains, stock=stock+excluded.stock', id(), str(body.name, 'Item', 60), body.type, body.animal, body.size, words(body.contains).join(', '), int(body.stock ?? 0, 'Stock received', 0, 100000)) })
  route('POST', '/api/plans', 'owner', ({ body }) => { must(['open', 'paused'].includes(body.state), 'Open or paused'); run('INSERT INTO plans VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, treats=excluded.treats, toys=excluded.toys, cap=excluded.cap, state=excluded.state', id(), str(body.name, 'Plan', 40), str(body.about, 'Description', 120), int(body.price, 'Price', 0, 1e7), int(body.treats, 'Treats', 0, 12), int(body.toys, 'Toys', 0, 6), int(body.cap, 'Places', 1, 100000), body.state) })

  route('GET', '/api/public/plans', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), plans: plans().map(({ cap, members: _, state, ...p }) => p) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 8); return join_(body) })
  const byToken = (t) => { const s = get('SELECT * FROM subs WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const view = (s) => ({ club: setting('club'), currency: setting('currency'), pet: s.pet, animal: s.animal, state: s.state, avoid: JSON.parse(s.avoid), address: s.address, plan: plan(s.plan).name, boxes: all('SELECT id, month, price, items, paid, sent, loved FROM boxes WHERE sub=? ORDER BY month DESC', s.id).map((b) => ({ ...b, items: JSON.parse(b.items) })) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const s = byToken(params.token); must(s.state !== 'ended', 'This subscription has ended', 409); if (body.action === 'update') run('UPDATE subs SET avoid=?, address=? WHERE id=?', JSON.stringify(words(body.avoid)), str(body.address, 'Address', 300), s.id); else if (body.action === 'loved') { const b = get('SELECT * FROM boxes WHERE id=? AND sub=? AND sent IS NOT NULL', String(body.box), s.id); must(b, 'That box has not arrived', 409); must(JSON.parse(b.items).includes(body.item), 'Not in that box'); run('UPDATE boxes SET loved=? WHERE id=?', body.item, b.id) } else { must(['pause', 'resume', 'end'].includes(body.action), 'Unknown action'); run('UPDATE subs SET state=? WHERE id=?', { pause: 'paused', resume: 'active', end: 'ended' }[body.action], s.id) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'packing_list', description: 'This month\'s boxes not yet sent', inputSchema: object({}), run: () => boxes(month()).filter((b) => !b.sent).map((b) => ({ pet: b.pet, animal: b.animal, items: b.items, avoid: b.avoid, paid: !!b.paid, short: b.short })) },
    { name: 'stock_and_plans', description: 'Item stock and places taken per plan', inputSchema: object({}), run: () => ({ items: all('SELECT name, type, animal, stock FROM items ORDER BY stock'), plans: plans().map((p) => ({ name: p.name, members: p.members, cap: p.cap })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Snoutbox is running: http://localhost:${await build().listen()}`)
