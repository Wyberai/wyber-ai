// Northgate Storage: your things, dry and yours to visit. Live unit
// availability, an agreement signed once, a personal gate code after the first
// payment, monthly invoices, and the code switched off when rent falls behind.
import { randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sizes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, sqft INTEGER NOT NULL, rent INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS units(code TEXT PRIMARY KEY, size TEXT NOT NULL REFERENCES sizes(id), out INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, unit TEXT NOT NULL REFERENCES units(code), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, rent INTEGER NOT NULL, start TEXT NOT NULL, signed TEXT NOT NULL, signature TEXT NOT NULL, pin TEXT, state TEXT NOT NULL DEFAULT 'reserved', ends TEXT);
CREATE TABLE IF NOT EXISTS bills(id TEXT PRIMARY KEY, let_ TEXT NOT NULL REFERENCES lets(id) ON DELETE CASCADE, period TEXT NOT NULL, amount INTEGER NOT NULL, due TEXT NOT NULL, paid TEXT, UNIQUE(let_, period));
CREATE TABLE IF NOT EXISTS gate(at INTEGER NOT NULL, let_ TEXT, ok INTEGER NOT NULL, why TEXT NOT NULL);
`
const SIZES = [['Small locker', 10, 2400, 'L', 6], ['Wardrobe unit', 25, 4800, 'W', 4], ['One room', 50, 8600, 'A', 4], ['Two rooms', 100, 14500, 'B', 3], ['Vehicle bay', 160, 18000, 'V', 2]]
const GRACE = 14, OPEN = 6, CLOSE = 24
export const monthAfter = (start, n) => { const [y, m, d] = start.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'northgate-storage', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3351), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { store: 'Northgate Storage', currency: 'GBP', phone: '01234 000000', gatekey: id() }); if (!get('SELECT 1 FROM sizes LIMIT 1')) for (const [name, sqft, rent, letter, n] of SIZES) { const sid = id(); run('INSERT INTO sizes VALUES(?,?,?,?)', sid, name, sqft, rent); for (let i = 1; i <= n; i++) run('INSERT INTO units(code,size) VALUES(?,?)', `${letter}${i}`, sid) } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['store', 'currency', 'phone', 'gatekey'] })
  const today = () => isoDay(now())
  const freeUnits = (sid) => all("SELECT code FROM units WHERE size=? AND out=0 AND code NOT IN (SELECT unit FROM lets WHERE state IN ('reserved','in')) ORDER BY length(code), code", sid)
  const bills = (l) => all('SELECT id, period, amount, due, paid FROM bills WHERE let_=? ORDER BY period', l)
  const overdue = (l) => !!get('SELECT 1 FROM bills WHERE let_=? AND paid IS NULL AND due<?', l, addDays(today(), -GRACE))
  // One bill a month from the start date, raised when its month begins.
  const raise = () => { for (const l of all("SELECT * FROM lets WHERE state='in'")) for (let n = 0; n < 120; n++) { const period = monthAfter(l.start, n); if (period > today() || (l.ends && period >= l.ends)) break; run('INSERT OR IGNORE INTO bills(id,let_,period,amount,due) VALUES(?,?,?,?,?)', id(), l.id, period, l.rent, period) } }
  const reserve = (b) => tx(() => { const s = get('SELECT * FROM sizes WHERE id=?', String(b.size)); must(s, 'Pick a size', 404); const unit = freeUnits(s.id)[0]; must(unit, 'None of that size free. Ring us.', 409); const start = day(b.start); must(start >= today() && start <= addDays(today(), 60), 'Start within 60 days'); must(b.agree === true || b.agree === 'on', 'Please agree to the terms'); const name = str(b.name, 'Your name', 80), signature = str(b.signature, 'Signature', 80); must(signature.toLowerCase() === name.toLowerCase(), 'Type your name exactly to sign'); const token = id() + id(), mail = email(b.email); run('INSERT INTO lets(id,token,unit,name,email,phone,rent,start,signed,signature) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, unit.code, name, mail, str(b.phone, 'Phone', 30), s.rent, start, today(), signature); notify(mail, `Unit ${unit.code} is reserved`, `Pay the first month and your gate code appears on your page: /?unit=${token}`); emit('unit.reserved', { unit: unit.code }); return { token } })
  const one = (lid) => { const l = get('SELECT * FROM lets WHERE id=?', String(lid)); must(l, 'Not found', 404); return l }
  const newPin = () => { for (let i = 0; i < 50; i++) { const p = String(randomInt(100000, 1000000)); if (!get("SELECT 1 FROM lets WHERE pin=? AND state='in'", p)) return p } throw new Error('No code free') }
  const move = (lid, b, user) => tx(() => {
    const l = one(lid)
    if (b.what === 'movein') { must(l.state === 'reserved', 'Not a reservation', 409); run("UPDATE lets SET state='in', pin=? WHERE id=?", newPin(), l.id); run('INSERT INTO bills(id,let_,period,amount,due,paid) VALUES(?,?,?,?,?,?)', id(), l.id, l.start, l.rent, today(), today()); notify(l.email, 'Your gate code is ready', 'See it on your page.') }
    else if (b.what === 'paid') { raise(); const bill = get('SELECT * FROM bills WHERE let_=? AND paid IS NULL ORDER BY period LIMIT 1', l.id); must(bill, 'Nothing owing', 409); run('UPDATE bills SET paid=? WHERE id=?', today(), bill.id) }
    else if (b.what === 'cancel') { must(l.state === 'reserved', 'Already moved in', 409); run("UPDATE lets SET state='gone' WHERE id=?", l.id) }
    else { must(b.what === 'moveout', 'Unknown action'); must(l.state === 'in', 'Not moved in', 409); raise(); must(!get('SELECT 1 FROM bills WHERE let_=? AND paid IS NULL', l.id), 'Settle the account first', 409); run("UPDATE lets SET state='gone', pin=NULL, ends=? WHERE id=?", today(), l.id) }
    audit(user.name, `${b.what} ${l.unit}`)
  })
  const own = (token) => { const l = get('SELECT * FROM lets WHERE token=?', token); must(l, 'Not found', 404); return l }
  const theirs = (l) => { raise(); const locked = l.state === 'in' && overdue(l.id); return { store: setting('store'), phone: setting('phone'), currency: setting('currency'), name: l.name, unit: l.unit, rent: l.rent, start: l.start, state: l.state, ends: l.ends, locked, pin: l.state === 'in' && !locked ? l.pin : null, bills: l.state === 'in' || l.state === 'gone' ? bills(l.id) : [] } }

  route('GET', '/api/public/store', 'anyone', () => ({ store: setting('store'), phone: setting('phone'), currency: setting('currency'), today: today(), sizes: all('SELECT * FROM sizes ORDER BY sqft').map((s) => ({ ...s, free: freeUnits(s.id).length })) }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 20); return reserve(body) })
  route('GET', '/api/public/unit/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  // The gate keypad calls this with its own key.
  route('POST', '/api/public/gate', 'anyone', ({ body, req }) => { limit('g:' + req.socket.remoteAddress, 30); must(body.key === setting('gatekey'), 'Unknown gate', 403); raise(); const l = get("SELECT * FROM lets WHERE pin=? AND state='in'", String(body.pin)); const hour = now().getHours(); const why = !l ? 'unknown code' : hour < OPEN || hour >= CLOSE ? 'closed' : overdue(l.id) ? 'rent overdue' : 'ok'; run('INSERT INTO gate VALUES(?,?,?,?)', now().getTime(), l?.id ?? null, why === 'ok' ? 1 : 0, why); return { open: why === 'ok' } })
  route('GET', '/api/office', 'staff', () => { raise(); return { currency: setting('currency'), gatekey: setting('gatekey'), units: all("SELECT u.code, u.out, s.name size, l.id lid, l.name who, l.state FROM units u JOIN sizes s ON s.id=u.size LEFT JOIN lets l ON l.unit=u.code AND l.state IN ('reserved','in') ORDER BY s.sqft, length(u.code), u.code"), lets: all("SELECT id, unit, name, email, phone, rent, start, state FROM lets WHERE state IN ('reserved','in') ORDER BY state DESC, unit").map((l) => ({ ...l, owing: get('SELECT COALESCE(SUM(amount),0) n FROM bills WHERE let_=? AND paid IS NULL', l.id).n, locked: overdue(l.id) })), gate: all('SELECT g.at, g.ok, g.why, l.unit FROM gate g LEFT JOIN lets l ON l.id=g.let_ ORDER BY g.at DESC, g.rowid DESC LIMIT 20') } })
  route('POST', '/api/lets/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_units', description: 'Unit sizes, rent and how many are free', inputSchema: object({}), run: () => all('SELECT * FROM sizes ORDER BY sqft').map((s) => ({ size: s.name, sqft: s.sqft, monthly_pence: s.rent, free: freeUnits(s.id).length })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Northgate Storage is running: http://localhost:${await build().listen()}`)
