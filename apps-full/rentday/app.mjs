// Rentday: tenant's rent and repairs. Rent raised each month, payments the
// tenant records and the landlord confirms, arrears worked out, repairs with a
// photo and a timeline both sides can see.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS lets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, home TEXT UNIQUE NOT NULL, tenant TEXT NOT NULL, rent INTEGER NOT NULL, day INTEGER NOT NULL, start TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS charges(id TEXT PRIMARY KEY, let_ TEXT NOT NULL REFERENCES lets(id) ON DELETE CASCADE, date TEXT NOT NULL, amount INTEGER NOT NULL, UNIQUE(let_, date));
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, let_ TEXT NOT NULL REFERENCES lets(id) ON DELETE CASCADE, date TEXT NOT NULL, amount INTEGER NOT NULL, ref TEXT NOT NULL, state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS repairs(id TEXT PRIMARY KEY, let_ TEXT NOT NULL REFERENCES lets(id) ON DELETE CASCADE, date TEXT NOT NULL, what TEXT NOT NULL, urgent INTEGER NOT NULL, photo TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'raised');
CREATE TABLE IF NOT EXISTS updates(repair TEXT NOT NULL REFERENCES repairs(id) ON DELETE CASCADE, date TEXT NOT NULL, note TEXT NOT NULL, by_ TEXT NOT NULL);
`
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'rentday', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 600_000, port: options.port ?? Number(process.env.PORT || 3290), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { landlord: 'Rentday', currency: 'USD', howtopay: 'Pay by bank transfer and record it here.' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['landlord', 'currency', 'howtopay'] })
  const today = () => isoDay(now())
  // Rent is raised for every due day from the start of the let to a week ahead.
  const raise = (l) => { let d = new Date(l.start + 'T12:00:00'); d.setDate(l.day); if (isoDay(d) < l.start) d.setMonth(d.getMonth() + 1); while (isoDay(d) <= addDays(today(), 7)) { run('INSERT OR IGNORE INTO charges VALUES(?,?,?,?)', id(), l.id, isoDay(d), l.rent); d.setMonth(d.getMonth() + 1) } }
  // Confirmed payments settle the oldest charges first.
  const view = (l) => { raise(l); let paid = get("SELECT COALESCE(SUM(amount),0) n FROM payments WHERE let_=? AND state='confirmed'", l.id).n; const charges = all('SELECT * FROM charges WHERE let_=? ORDER BY date', l.id).map((c) => { const covered = Math.min(paid, c.amount); paid -= covered; const owed = c.amount - covered; return { ...c, owed, stage: !owed ? 'settled' : c.date > today() ? 'upcoming' : 'raised' } }); return { ...l, charges: charges.reverse(), arrears: charges.filter((c) => c.date <= today()).reduce((t, c) => t + c.owed, 0), credit: paid, payments: all('SELECT * FROM payments WHERE let_=? ORDER BY date DESC, rowid DESC LIMIT 24', l.id), repairs: all('SELECT * FROM repairs WHERE let_=? ORDER BY rowid DESC', l.id).map((r) => ({ ...r, updates: all('SELECT date, note, by_ FROM updates WHERE repair=? ORDER BY rowid', r.id) })) } }
  const lets = () => all('SELECT * FROM lets ORDER BY home').map(view)
  const one = (lid) => { const l = get('SELECT * FROM lets WHERE id=?', String(lid)); must(l, 'Let not found', 404); return l }
  const tenant = (token) => { const l = get('SELECT * FROM lets WHERE token=?', token); must(l, 'Not found', 404); return l }
  const theirs = (l) => { const v = view(l); const { token, ...rest } = v; return { landlord: setting('landlord'), currency: setting('currency'), howtopay: setting('howtopay'), today: today(), ...rest } }
  const act = (l, b) => tx(() => { if (b.what === 'paid') { run('INSERT INTO payments VALUES(?,?,?,?,?,?)', id(), l.id, today(), int(b.amount, 'Amount', 1, 1e8), text(b.ref, 60), 'claimed'); return } if (b.what === 'repair') { must(get("SELECT COUNT(*) n FROM repairs WHERE let_=? AND state<>'settled'", l.id).n < 20, 'Too many open repairs', 409); run('INSERT INTO repairs(id,let_,date,what,urgent,photo) VALUES(?,?,?,?,?,?)', id(), l.id, today(), str(b.text, 'What is wrong', 300), b.urgent ? 1 : 0, picture(b.photo)); const owner = get("SELECT email FROM users WHERE role='owner'"); notify(owner.email, `${b.urgent ? 'Urgent repair' : 'Repair'}: ${l.home}`, str(b.text, 'What is wrong', 300)); return } must(b.what === 'note', 'Unknown action'); const r = get('SELECT id FROM repairs WHERE id=? AND let_=?', String(b.repair), l.id); must(r, 'Not found', 404); run('INSERT INTO updates VALUES(?,?,?,?)', r.id, today(), str(b.text, 'Note', 300), l.tenant) })

  route('GET', '/api/book', 'staff', () => ({ today: today(), currency: setting('currency'), lets: lets() }))
  route('POST', '/api/lets', 'owner', ({ body }) => { const home = str(body.home, 'Address or room', 80); must(!get('SELECT 1 FROM lets WHERE home=?', home), 'Already let', 409); run('INSERT INTO lets VALUES(?,?,?,?,?,?,?)', id(), id() + id(), home, str(body.tenant, 'Tenant', 60), int(body.rent, 'Rent', 1, 1e8), int(body.day, 'Day of month', 1, 28), day(body.start)) })
  route('DELETE', '/api/lets/:id', 'owner', ({ params, user }) => { run('DELETE FROM lets WHERE id=?', one(params.id).id); audit(user.name, 'ended a let') })
  route('POST', '/api/lets/:id/payments', 'owner', ({ params, body, user }) => { run('INSERT INTO payments VALUES(?,?,?,?,?,?)', id(), one(params.id).id, today(), int(body.amount, 'Amount', 1, 1e8), text(body.ref, 60), 'confirmed'); audit(user.name, 'recorded a payment') })
  route('POST', '/api/payments/:id/answer', 'owner', ({ params, body, user }) => { must(run("UPDATE payments SET state=? WHERE id=? AND state='claimed'", body.ok ? 'confirmed' : 'rejected', params.id).changes, 'Nothing to answer', 409); audit(user.name, body.ok ? 'confirmed a payment' : 'rejected a payment') })
  route('POST', '/api/repairs/:id', 'staff', ({ params, body, user }) => tx(() => { const r = get('SELECT * FROM repairs WHERE id=?', String(params.id)); must(r, 'Not found', 404); if (body.settled) run("UPDATE repairs SET state='settled' WHERE id=?", r.id); run('INSERT INTO updates VALUES(?,?,?,?)', r.id, today(), body.settled ? text(body.note, 300) || 'Marked fixed' : str(body.note, 'Note', 300), user.name) }))
  route('GET', '/api/public/tenant/:token', 'anyone', ({ params, req }) => { limit('t:' + req.socket.remoteAddress, 120); return theirs(tenant(params.token)) })
  route('POST', '/api/public/tenant/:token', 'anyone', ({ params, body, req }) => { limit('tw:' + req.socket.remoteAddress, 30); const l = tenant(params.token); act(l, body); return theirs(l) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'rent_position', description: 'Arrears, payments waiting to be confirmed and open repairs for each let', inputSchema: object({}), run: () => lets().map((l) => ({ home: l.home, tenant: l.tenant, arrears: l.arrears / 100, to_confirm: l.payments.filter((p) => p.state === 'claimed').map((p) => p.amount / 100), open_repairs: l.repairs.filter((r) => r.state !== 'settled').map((r) => ({ what: r.what, urgent: !!r.urgent, since: r.date })) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Rentday is running: http://localhost:${await build().listen()}`)
