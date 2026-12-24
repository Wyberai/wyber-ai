// Screenfix Now: phone repairs with a clear price. A price per model and fault,
// parts counted so same day is only promised when the part is here, the phone's
// condition noted at the counter, a no-fix no-fee outcome and a warranty.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS prices(id TEXT PRIMARY KEY, model TEXT NOT NULL, fault TEXT NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0, offered INTEGER NOT NULL DEFAULT 1, UNIQUE(model, fault));
CREATE TABLE IF NOT EXISTS repairs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, price_id TEXT NOT NULL REFERENCES prices(id), name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, quoted INTEGER NOT NULL, state TEXT NOT NULL, condition TEXT NOT NULL DEFAULT '', imei TEXT NOT NULL DEFAULT '', part_held INTEGER NOT NULL DEFAULT 0, booked TEXT NOT NULL, fixed TEXT, collected TEXT, warranty_until TEXT, again_of TEXT, outcome TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'screenfix-now', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3175), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Screenfix Now', currency: 'USD', lastDrop: '15:00', warrantyDays: '90' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM prices').length) for (const [m, f, p, mins, st] of [['Pixel 8', 'Cracked screen', 13900, 60, 3], ['Pixel 8', 'Battery', 6900, 40, 0], ['iPhone 14', 'Cracked screen', 17900, 60, 4], ['iPhone 14', 'Battery', 7900, 40, 6], ['iPhone 14', 'Charging port', 8900, 75, 0], ['Galaxy S23', 'Cracked screen', 16900, 75, 2], ['Galaxy S23', 'Back glass', 7500, 60, 5]]) run('INSERT INTO prices(id,model,fault,price,minutes,stock) VALUES(?,?,?,?,?,?)', id(), m, f, p, mins, st)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'lastDrop', 'warrantyDays'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const speed = (p) => (!p.offered ? 'not offered' : p.stock > 0 ? 'same day' : 'parts needed')
  const list = () => all('SELECT * FROM prices ORDER BY model, fault').map((p) => ({ id: p.id, model: p.model, fault: p.fault, price: p.price, minutes: p.minutes, stage: speed(p), today: speed(p) === 'same day' && clock() < setting('lastDrop') }))
  const item = (pid) => { const p = get('SELECT * FROM prices WHERE id=?', String(pid)); must(p, 'Repair not found', 404); return p }
  // A part is set aside for the job as soon as there is one.
  const hold = (rid) => { const r = get('SELECT * FROM repairs WHERE id=?', rid), p = item(r.price_id); if (r.part_held || p.stock < 1) return false; run('UPDATE prices SET stock=stock-1 WHERE id=?', p.id); run('UPDATE repairs SET part_held=1 WHERE id=?', rid); return true }
  const open = (b, state, extra = {}) => { const p = item(b.price); must(p.offered, 'We do not offer that repair', 409); const rid = id(), token = id() + id(), ref = 'SF' + String(get('SELECT COUNT(*) n FROM repairs').n + 101), to = email(b.email); run('INSERT INTO repairs(id,token,ref,price_id,name,phone,email,quoted,state,booked,again_of) VALUES(?,?,?,?,?,?,?,?,?,?,?)', rid, token, ref, p.id, str(b.name, 'Name', 60), str(b.phone, 'Phone', 30), to, extra.quoted ?? p.price, state, today(), extra.again ?? null); hold(rid); notify(to, `${ref}: ${p.model}, ${p.fault}`, `/?repair=${token}`); emit('repair.booked', { ref }); return { id: rid, ref, token, part: speed(item(p.id)) } }
  const one = (rid) => { const r = get('SELECT * FROM repairs WHERE id=?', String(rid)); must(r, 'Repair not found', 404); return r }
  const checkIn = (rid, b, user) => tx(() => { const r = one(rid); must(r.state === 'booked', `It is ${r.state}`, 409); const imei = text(b.imei, 20).replace(/\s/g, ''); must(!imei || /^\d{15}$/.test(imei), 'An IMEI is 15 digits'); run("UPDATE repairs SET condition=?, imei=?, state=? WHERE id=?", str(b.condition, 'Condition on arrival', 300), imei, r.part_held ? 'on the bench' : 'waiting for part', r.id); audit(user.name, `${r.ref} checked in`) })
  const delivery = (pid, b, user) => tx(() => { const p = item(pid); run('UPDATE prices SET stock=stock+? WHERE id=?', int(b.qty, 'Parts', 1, 1000), p.id); let n = 0; for (const r of all("SELECT * FROM repairs WHERE price_id=? AND part_held=0 AND state IN ('booked','waiting for part') ORDER BY booked, ref", p.id)) { if (!hold(r.id)) break; n++; if (r.state === 'waiting for part') { run("UPDATE repairs SET state='on the bench' WHERE id=?", r.id) } notify(r.email, `${r.ref}: your part is here`, `/?repair=${r.token}`) } audit(user.name, `${p.model} ${p.fault} parts +${b.qty}`); return { jobs: n } })
  const freePart = (r) => { if (r.part_held) { run('UPDATE prices SET stock=stock+1 WHERE id=?', r.price_id); run('UPDATE repairs SET part_held=0 WHERE id=?', r.id) } }
  const finish = (rid, b, user) => tx(() => { const r = one(rid); must(r.state === 'on the bench', `It is ${r.state}`, 409); const fixed = !!b.fixed; const note = fixed ? text(b.note, 300) : str(b.note, 'What happened', 300); if (!fixed && !b.partSpoiled) freePart(r); run('UPDATE repairs SET state=?, fixed=?, outcome=? WHERE id=?', fixed ? 'ready' : 'not fixable', today(), note, r.id); notify(r.email, fixed ? `${r.ref} is ready` : `${r.ref}: we could not fix it`, fixed ? `Collect any time. /?repair=${r.token}` : `No charge. ${note}`); audit(user.name, `${r.ref} ${fixed ? 'fixed' : 'not fixable'}`) })
  const collect = (rid, user) => tx(() => { const r = one(rid); must(['ready', 'not fixable'].includes(r.state), 'Not ready', 409); const ok = r.state === 'ready'; run("UPDATE repairs SET state='collected', collected=?, quoted=?, warranty_until=? WHERE id=?", today(), ok ? r.quoted : 0, ok ? addDays(today(), Number(setting('warrantyDays'))) : null, r.id); audit(user.name, `${r.ref} collected, took ${ok ? r.quoted : 0}`) })
  const comeBack = (r) => tx(() => { must(r.state === 'collected' && r.warranty_until && r.warranty_until >= today(), 'The warranty has ended', 409); must(!get("SELECT 1 FROM repairs WHERE again_of=? AND state<>'collected' AND state<>'cancelled'", r.id), 'That is already booked in', 409); return open({ price: r.price_id, name: r.name, phone: r.phone, email: r.email }, 'booked', { quoted: 0, again: r.id }) })
  const cancel = (r) => tx(() => { must(['booked', 'waiting for part'].includes(r.state), 'Work has started', 409); freePart(r); run("UPDATE repairs SET state='cancelled' WHERE id=?", r.id) })

  const full = (r) => { const { token, ...rest } = r; const p = item(r.price_id); return { ...rest, model: p.model, fault: p.fault } }
  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), repairs: all("SELECT * FROM repairs WHERE state NOT IN ('collected','cancelled') OR collected>=? ORDER BY state IN ('collected','cancelled'), booked, ref", addDays(today(), -14)).map(full), prices: all('SELECT * FROM prices ORDER BY model, fault').map((p) => ({ ...p, stage: speed(p), waiting: get("SELECT COUNT(*) n FROM repairs WHERE price_id=? AND part_held=0 AND state IN ('booked','waiting for part')", p.id).n })), takings: get("SELECT COALESCE(SUM(quoted),0) n FROM repairs WHERE collected=?", today()).n }))
  route('POST', '/api/repairs', 'staff', ({ body }) => tx(() => open(body, 'booked')))
  route('POST', '/api/repairs/:id/checkin', 'staff', ({ params, body, user }) => checkIn(params.id, body, user))
  route('POST', '/api/repairs/:id/finish', 'staff', ({ params, body, user }) => finish(params.id, body, user))
  route('POST', '/api/repairs/:id/collect', 'staff', ({ params, user }) => collect(params.id, user))
  route('POST', '/api/repairs/:id/cancel', 'staff', ({ params }) => cancel(one(params.id)))
  route('POST', '/api/prices/:id/parts', 'staff', ({ params, body, user }) => delivery(params.id, body, user))
  route('POST', '/api/prices', 'owner', ({ body }) => { run('INSERT INTO prices(id,model,fault,price,minutes,offered) VALUES(?,?,?,?,?,?) ON CONFLICT(model,fault) DO UPDATE SET price=excluded.price, minutes=excluded.minutes, offered=excluded.offered', id(), str(body.model, 'Model', 60), str(body.fault, 'Fault', 60), int(body.price, 'Price', 0, 1e7), int(body.minutes, 'Minutes', 5, 2000), body.offered === false ? 0 : 1) })

  route('GET', '/api/public/prices', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), lastDrop: setting('lastDrop'), warrantyDays: Number(setting('warrantyDays')), repairs: list() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('fix:' + req.socket.remoteAddress, 8); const r = tx(() => open(body, 'booked')); return { token: r.token, ref: r.ref } })
  const byToken = (t) => { const r = get('SELECT * FROM repairs WHERE token=?', t); must(r, 'Repair not found', 404); return r }
  const view = (r) => { const x = full(r); return { shop: setting('shop'), currency: setting('currency'), ref: x.ref, state: x.state, model: x.model, fault: x.fault, price: x.quoted, condition: x.condition, outcome: x.outcome, part: !!x.part_held, warranty_until: x.warranty_until, underWarranty: x.state === 'collected' && !!x.warranty_until && x.warranty_until >= today(), canCancel: ['booked', 'waiting for part'].includes(x.state) } }
  route('GET', '/api/public/repair/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/repair/:token', 'anyone', ({ params, body, req }) => { limit('fix2:' + req.socket.remoteAddress, 20); const r = byToken(params.token); if (body.action === 'warranty') { const made = comeBack(r); return { ...view(r), newToken: made.token } } must(body.action === 'cancel', 'Unknown action'); cancel(r); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'repair_price', description: 'Price and whether same day is possible for a phone model', inputSchema: object({ model: { type: 'string' } }, ['model']), run: (a) => list().filter((p) => p.model.toLowerCase().includes(String(a.model).toLowerCase())).map(({ id: _, ...p }) => p) },
    { name: 'parts_to_order', description: 'Repairs waiting on a part', inputSchema: object({}), run: () => all("SELECT p.model, p.fault, COUNT(*) waiting FROM repairs r JOIN prices p ON p.id=r.price_id WHERE r.part_held=0 AND r.state IN ('booked','waiting for part') GROUP BY p.id") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Screenfix Now is running: http://localhost:${await build().listen()}`)
