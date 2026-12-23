// Greyfield Accountants: books done before the deadline panic. A free call, a
// fixed monthly fee, the filing dates each client actually has, the records still
// missing for each one, and a plain figure for what to set aside.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, monthly INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, kind TEXT NOT NULL, plan TEXT REFERENCES plans(id), call TEXT, state TEXT NOT NULL DEFAULT 'call', rate INTEGER NOT NULL DEFAULT 25);
CREATE TABLE IF NOT EXISTS filings(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, what TEXT NOT NULL, due TEXT NOT NULL, every INTEGER NOT NULL DEFAULT 0, needs TEXT NOT NULL, filed TEXT);
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, filing TEXT NOT NULL REFERENCES filings(id) ON DELETE CASCADE, label TEXT NOT NULL, got TEXT);
CREATE TABLE IF NOT EXISTS income(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, month TEXT NOT NULL, profit INTEGER NOT NULL, UNIQUE(client, month));
`
export const KINDS = ['Sole trader', 'Company', 'Landlord']
const PLANS = [['Self assessment', 'Sole trader', 3000], ['Company accounts', 'Company', 9500], ['Payroll', 'Company', 3500], ['VAT returns', 'Company', 6000], ['Bookkeeping', 'Sole trader', 12000], ['Start up pack', 'Company', 4500], ['Rental income', 'Landlord', 3500], ['Tax review', 'Sole trader', 42000]]
const plusMonths = (d, n) => { const x = new Date(d + 'T12:00:00'); const dd = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n); x.setDate(Math.min(dd, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return isoDay(x) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'greyfield-accountants', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3315), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { firm: 'Greyfield Accountants', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM plans LIMIT 1')) for (const p of PLANS) run('INSERT INTO plans VALUES(?,?,?,?)', id(), ...p) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const calls = () => { const out = []; for (let i = 1; out.length < 20 && i < 21; i++) { const d = addDays(today(), i); if ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue; for (const t of ['09:00', '12:30', '16:30']) if (!get('SELECT 1 FROM clients WHERE call=?', `${d} ${t}`)) out.push(`${d} ${t}`) } return out }
  const client = (cid) => { const c = get('SELECT * FROM clients WHERE id=?', String(cid)); must(c, 'Client not found', 404); return c }
  const filings = (cid) => all('SELECT * FROM filings WHERE client=? ORDER BY filed IS NOT NULL, due', cid).map((f) => ({ ...f, records: all('SELECT * FROM records WHERE filing=? ORDER BY rowid', f.id) }))
  // What to put by: the client's rate on the profit recorded so far this tax year
  // (which starts on 6 April), for them to check against a real calculation.
  const taxYearStart = () => { const t = today(); const y = Number(t.slice(0, 4)); return t >= `${y}-04-06` ? `${y}-04` : `${y - 1}-04` }
  const aside = (c) => { const rows = all('SELECT month, profit FROM income WHERE client=? AND month>=? ORDER BY month', c.id, taxYearStart()); const total = rows.reduce((n, r) => n + r.profit, 0); return { months: rows, profit: total, rate: c.rate, set_aside: Math.round((Math.max(0, total) * c.rate) / 100) } }
  const enquire = (b) => tx(() => { must(KINDS.includes(b.kind), 'What kind of business?'); must(calls().includes(b.call), 'That call time has gone', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO clients(id,token,name,email,phone,kind,call) VALUES(?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.kind, b.call); notify(mail, `We will ring ${b.call}`, 'No charge, no jargon.'); emit('call.booked', { at: b.call }); return { token } })
  const addFiling = (c, b) => { const needs = str(b.needs, 'Records needed, one a line', 1000); const fid = id(); run('INSERT INTO filings(id,client,what,due,every,needs) VALUES(?,?,?,?,?,?)', fid, c.id, str(b.what, 'What is due', 120), day(b.due), int(b.every || 0, 'Repeat months', 0, 24), needs); for (const l of needs.split('\n').map((x) => x.trim()).filter(Boolean)) run('INSERT INTO records VALUES(?,?,?,NULL)', id(), fid, l.slice(0, 160)) }
  // Filing a repeating date sets up the next one straight away.
  const file = (fid, user) => tx(() => { const f = get('SELECT * FROM filings WHERE id=?', String(fid)); must(f && !f.filed, 'Already filed', 409); must(!get('SELECT 1 FROM records WHERE filing=? AND got IS NULL', f.id), 'Records are still missing', 409); run('UPDATE filings SET filed=? WHERE id=?', today(), f.id); if (f.every) addFiling({ id: f.client }, { what: f.what, due: plusMonths(f.due, f.every), every: f.every, needs: f.needs }); audit(user.name, `filed ${f.what}`) })
  const late = () => all("SELECT f.id, f.what, f.due, c.name, c.email, (SELECT COUNT(*) FROM records r WHERE r.filing=f.id AND r.got IS NULL) missing FROM filings f JOIN clients c ON c.id=f.client WHERE f.filed IS NULL AND f.due<=? AND c.state='client' ORDER BY f.due", addDays(today(), 45))
  const own = (token) => { const c = get('SELECT * FROM clients WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), today: today(), name: c.name, state: c.state, call: c.call, plan: c.plan && get('SELECT name, monthly FROM plans WHERE id=?', c.plan), filings: filings(c.id), aside: aside(c) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), kinds: KINDS, plans: all('SELECT * FROM plans ORDER BY rowid'), calls: calls() }))
  route('POST', '/api/public/clients', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 8); return enquire(body) })
  route('GET', '/api/public/client/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/client/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 60); const c = own(params.token); must(c.state === 'client', 'Not yet a client', 409); if (body.what === 'profit') { must(/^\d{4}-(0[1-9]|1[0-2])$/.test(body.month) && body.month <= today().slice(0, 7), 'Month as 2027-03'); const n = Number(body.profit); must(Number.isInteger(n) && Math.abs(n) <= 1e10, 'Profit'); run('INSERT INTO income VALUES(?,?,?,?) ON CONFLICT(client,month) DO UPDATE SET profit=excluded.profit', id(), c.id, body.month, n) } else { must(body.what === 'sent', 'Unknown action'); const r = get('SELECT r.id, r.got FROM records r JOIN filings f ON f.id=r.filing WHERE r.id=? AND f.client=? AND f.filed IS NULL', String(body.record), c.id); must(r, 'Not found', 404); run('UPDATE records SET got=? WHERE id=?', r.got ? null : today(), r.id) } return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), plans: all('SELECT * FROM plans ORDER BY rowid'), clients: all("SELECT c.id, c.name, c.email, c.phone, c.kind, c.state, c.call, c.rate, p.name plan, p.monthly FROM clients c LEFT JOIN plans p ON p.id=c.plan WHERE c.state<>'left' ORDER BY c.call"), due: late() }))
  route('GET', '/api/clients/:id', 'staff', ({ params }) => { const c = client(params.id); return { name: c.name, filings: filings(c.id), aside: aside(c), link: `/?client=${c.token}` } })
  route('POST', '/api/clients/:id/plan', 'owner', ({ params, body, user }) => { const c = client(params.id); const p = get('SELECT * FROM plans WHERE id=?', String(body.plan)); must(p, 'Choose a plan', 404); run("UPDATE clients SET plan=?, state='client', rate=? WHERE id=?", p.id, int(body.rate, 'Set aside percent', 0, 60), c.id); notify(c.email, `${p.name}: your fixed fee`, 'Your dates are on your client page.'); audit(user.name, `signed up ${c.name}`) })
  route('POST', '/api/clients/:id/leave', 'owner', ({ params }) => { run("UPDATE clients SET state='left', call=NULL WHERE id=?", client(params.id).id) })
  route('POST', '/api/clients/:id/filings', 'staff', ({ params, body }) => tx(() => { const c = client(params.id); must(c.state === 'client', 'Sign them up first', 409); addFiling(c, body) }))
  route('POST', '/api/filings/:id/file', 'staff', ({ params, user }) => file(params.id, user))
  route('POST', '/api/remind', 'staff', ({ user }) => { const list = late().filter((f) => f.missing); for (const f of list) notify(f.email, `${f.what} is due ${f.due}`, `${f.missing} thing(s) still needed. Tick them off on your page.`); audit(user.name, `sent ${list.length} reminders`); return { sent: list.length } })
  route('POST', '/api/plans/:id', 'owner', ({ params, body }) => { must(run('UPDATE plans SET monthly=? WHERE id=?', int(body.monthly, 'Fee', 0, 1e8), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'filing_dates', description: 'Filings due in the next 45 days with how many records are missing. No contact details.', inputSchema: object({}), run: () => late().map(({ email, id, ...f }) => f) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Greyfield Accountants is running: http://localhost:${await build().listen()}`)
