// Keycut Express: copies posted tomorrow. Keys are cut from a code and blank,
// restricted blanks need proof of the right to copy, the bench has a daily
// limit that sets the honest dispatch day, and codes are never kept in the clear
// after dispatch.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS blanks(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, restricted INTEGER NOT NULL DEFAULT 0, pattern TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, blank TEXT NOT NULL, key_code TEXT NOT NULL, qty INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, proof TEXT NOT NULL DEFAULT '', proof_ok TEXT, total INTEGER NOT NULL, state TEXT NOT NULL, dispatch_on TEXT NOT NULL, tracking TEXT, at TEXT NOT NULL, spoiled INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'keycut-express', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3166), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Keycut Express', currency: 'USD', perDay: '40', cutoff: '15:00', postage: '250' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM blanks').length) for (const [c, n, p, s, r, pat] of [['FR-100', 'Front door, five pin', 650, 120, 0, '^[0-9]{5}$'], ['PL-22', 'Padlock', 480, 80, 0, '^[A-Z][0-9]{3}$'], ['FC-9', 'Filing cabinet', 550, 4, 0, '^[0-9]{4}$'], ['SEC-7', 'Security cylinder (card required)', 1900, 25, 1, '^[A-Z0-9]{8}$']]) run('INSERT INTO blanks(id,code,name,price,stock,restricted,pattern) VALUES(?,?,?,?,?,?,?)', id(), c, n, p, s, r, pat)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'perDay', 'cutoff', 'postage'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const weekend = (d) => [0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())
  const mask = (c) => c.slice(0, 1) + '•'.repeat(Math.max(0, c.length - 1))
  const queued = (date) => get("SELECT COALESCE(SUM(qty),0) n FROM orders WHERE dispatch_on=? AND state<>'cancelled'", date).n
  // Keys go out the next working day with room on the bench; after the cut-off, a day later.
  const slot = (qty) => { let d = addDays(today(), clock() < setting('cutoff') ? 1 : 2); for (let i = 0; i < 200; i++, d = addDays(d, 1)) if (!weekend(d) && queued(d) + qty <= Number(setting('perDay'))) return d; return d }
  const pace = () => { const d = slot(1); const first = (() => { let x = addDays(today(), clock() < setting('cutoff') ? 1 : 2); while (weekend(x)) x = addDays(x, 1); return x })(); return d === first ? 'cutting' : 'backlog' }
  const blanks = () => all('SELECT * FROM blanks WHERE off=0 ORDER BY code').map((b) => ({ ...b, stage: b.stock <= 0 ? 'unavailable' : pace() }))
  const blank = (bid) => { const b = get('SELECT * FROM blanks WHERE id=?', String(bid)); must(b, 'Key type not found', 404); return b }

  const order = (b) => tx(() => { const k = blank(b.blank); must(!k.off && k.stock > 0, 'We cannot cut that just now', 409); const code = str(b.key_code, 'Key code', 20).toUpperCase().replace(/\s+/g, ''); must(new RegExp(k.pattern).test(code), 'That code does not look right for this key'); const qty = int(b.qty, 'Copies', 1, 10); must(qty <= k.stock, `Only ${k.stock} blank(s) left`, 409); const proof = text(b.proof, 200); must(!k.restricted || proof, 'This key needs the number from your security card'); const total = k.price * qty + Number(setting('postage')); const token = id() + id(), ref = 'KC' + String(get('SELECT COUNT(*) n FROM orders').n + 1001), to = email(b.email), date = slot(qty); run('UPDATE blanks SET stock=stock-? WHERE id=?', qty, k.id); run('INSERT INTO orders(id,token,ref,blank,key_code,qty,name,email,address,proof,total,state,dispatch_on,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, k.id, code, qty, str(b.name, 'Name', 60), to, str(b.address, 'Address', 200), proof, total, k.restricted ? 'checking' : 'to cut', date, today()); notify(to, `${ref}: posting ${date}`, `/?order=${token}`); emit('order.placed', { ref }); return { token, ref, total, dispatch_on: date } })
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const check = (oid, b, user) => tx(() => { const o = one(oid); must(o.state === 'checking', 'Nothing to check', 409); if (b.ok) { run("UPDATE orders SET state='to cut', proof_ok=? WHERE id=?", user.name, o.id) } else { const why = str(b.why, 'Why', 200); run('UPDATE blanks SET stock=stock+? WHERE id=?', o.qty, o.blank); run("UPDATE orders SET state='cancelled', key_code=? WHERE id=?", mask(o.key_code), o.id); notify(o.email, `${o.ref}: we could not verify it`, why) } audit(user.name, `${o.ref} proof ${b.ok ? 'accepted' : 'refused'}`) })
  const cut = (oid, b, user) => tx(() => { const o = one(oid); must(o.state === 'to cut', `It is ${o.state}`, 409); const k = blank(o.blank); const spoiled = int(b.spoiled || 0, 'Spoiled', 0, 20); must(spoiled <= k.stock, 'Not enough blanks', 409); run('UPDATE blanks SET stock=stock-? WHERE id=?', spoiled, k.id); run("UPDATE orders SET state='to post', spoiled=spoiled+? WHERE id=?", spoiled, o.id); audit(user.name, `${o.ref} cut${spoiled ? `, ${spoiled} spoiled` : ''}`) })
  // Once posted, the key code is masked: we have no reason to keep it.
  const post = (oid, b, user) => tx(() => { const o = one(oid); must(o.state === 'to post', `It is ${o.state}`, 409); const tracking = str(b.tracking, 'Tracking number', 60); run("UPDATE orders SET state='posted', tracking=?, key_code=?, proof='' WHERE id=?", tracking, mask(o.key_code), o.id); notify(o.email, `${o.ref} posted`, `Tracking ${tracking}. /?order=${o.token}`); audit(user.name, `${o.ref} posted`); emit('order.posted', { ref: o.ref }) })
  const cancel = (o, who) => tx(() => { must(['checking', 'to cut'].includes(o.state), 'It has been cut', 409); run('UPDATE blanks SET stock=stock+? WHERE id=?', o.qty, o.blank); run("UPDATE orders SET state='cancelled', key_code=?, proof='' WHERE id=?", mask(o.key_code), o.id); audit(who, `${o.ref} cancelled`) })

  const full = (o) => { const { token, ...rest } = o; const k = blank(o.blank); return { ...rest, blank_code: k.code, blank_name: k.name } }
  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), perDay: Number(setting('perDay')), due: queued(today()), orders: all("SELECT * FROM orders WHERE state IN ('checking','to cut','to post') OR at>=? ORDER BY state IN ('posted','cancelled'), dispatch_on, ref", addDays(today(), -14)).map(full), blanks: all('SELECT * FROM blanks ORDER BY code') }))
  route('POST', '/api/orders/:id/check', 'staff', ({ params, body, user }) => check(params.id, body, user))
  route('POST', '/api/orders/:id/cut', 'staff', ({ params, body, user }) => cut(params.id, body, user))
  route('POST', '/api/orders/:id/post', 'staff', ({ params, body, user }) => post(params.id, body, user))
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => cancel(one(params.id), user.name))
  route('POST', '/api/blanks/:id/stock', 'staff', ({ params, body, user }) => { const k = blank(params.id); const n = k.stock + int(body.add, 'Change', -10000, 10000); must(n >= 0, 'Cannot go below nothing', 409); run('UPDATE blanks SET stock=? WHERE id=?', n, k.id); audit(user.name, `${k.code} stock ${n}`) })
  route('POST', '/api/blanks', 'owner', ({ body }) => { const pattern = str(body.pattern, 'Code pattern', 60); try { new RegExp(pattern) } catch { must(false, 'That pattern is not valid') } run('INSERT INTO blanks(id,code,name,price,stock,restricted,pattern,off) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name, price=excluded.price, restricted=excluded.restricted, pattern=excluded.pattern, off=excluded.off', id(), str(body.code, 'Blank', 20).toUpperCase(), str(body.name, 'Name', 80), int(body.price, 'Price', 0, 1e6), int(body.stock || 0, 'Stock', 0, 1e5), body.restricted ? 1 : 0, pattern, body.off ? 1 : 0) })

  route('GET', '/api/public/keys', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), postage: Number(setting('postage')), next: slot(1), cutoff: setting('cutoff'), keys: blanks().map((b) => ({ id: b.id, code: b.code, name: b.name, price: b.price, restricted: !!b.restricted, stage: b.stage })) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('key:' + req.socket.remoteAddress, 20); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => { const x = full(o); return { shop: setting('shop'), currency: setting('currency'), ref: x.ref, key: `${x.blank_name} (${x.blank_code})`, code: mask(x.key_code), qty: x.qty, total: x.total, state: x.state, dispatch_on: x.dispatch_on, tracking: x.tracking, canCancel: ['checking', 'to cut'].includes(x.state) } }
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'next_dispatch', description: 'The next day an order for keys would be posted', inputSchema: object({ copies: { type: 'number' } }), run: (a) => ({ dispatch_on: slot(int(a.copies ?? 1, 'Copies', 1, 10)) }) },
    { name: 'low_blanks', description: 'Blanks with ten or fewer left', inputSchema: object({}), run: () => all('SELECT code, name, stock FROM blanks WHERE stock<=10 AND off=0 ORDER BY stock') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Keycut Express is running: http://localhost:${await build().listen()}`)
