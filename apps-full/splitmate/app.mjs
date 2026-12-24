// Splitmate: who owes who on the trip. Trips with friends who need no account,
// costs split evenly or by shares, each person agreeing their part by a private
// link, and the fewest payments that settle it up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, name TEXT NOT NULL, currency TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mates(id TEXT PRIMARY KEY, trip TEXT NOT NULL REFERENCES trips(id), token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, UNIQUE(trip, name));
CREATE TABLE IF NOT EXISTS costs(id TEXT PRIMARY KEY, trip TEXT NOT NULL, what TEXT NOT NULL, cents INTEGER NOT NULL, paid_by TEXT NOT NULL, date TEXT NOT NULL, shares TEXT NOT NULL, agreed TEXT NOT NULL DEFAULT '[]', query TEXT NOT NULL DEFAULT '', settled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, trip TEXT NOT NULL, from_ TEXT NOT NULL, to_ TEXT NOT NULL, cents INTEGER NOT NULL, date TEXT NOT NULL);
`
// Splits an amount by whole-number shares; leftover pennies go one each in order.
export function split(cents, shares) {
  const ids = Object.keys(shares).filter((k) => shares[k] > 0), total = ids.reduce((s, k) => s + shares[k], 0)
  const out = Object.fromEntries(ids.map((k) => [k, Math.floor((cents * shares[k]) / total)]))
  let left = cents - Object.values(out).reduce((a, b) => a + b, 0)
  for (const k of ids) { if (!left) break; out[k]++; left-- }
  return out
}
// Largest debtor pays largest creditor until everyone is square.
export function settle(balances) {
  const owe = Object.entries(balances).filter(([, v]) => v < 0).map(([k, v]) => [k, -v]).sort((a, b) => b[1] - a[1])
  const due = Object.entries(balances).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const out = []
  for (let i = 0, j = 0; i < owe.length && j < due.length;) { const n = Math.min(owe[i][1], due[j][1]); out.push({ from: owe[i][0], to: due[j][0], cents: n }); owe[i][1] -= n; due[j] = [due[j][0], due[j][1] - n]; if (!owe[i][1]) i++; if (!due[j][1]) j++ }
  return out
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'splitmate', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3220), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Splitmate', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['home', 'currency'] })
  const today = () => isoDay(now())
  const trip = (tid) => { const t = get('SELECT * FROM trips WHERE id=?', String(tid)); must(t, 'Trip not found', 404); return t }
  const view = (t) => { const mates = all('SELECT id, name, token FROM mates WHERE trip=? ORDER BY rowid', t.id); const balance = Object.fromEntries(mates.map((m) => [m.id, 0])); const costs = all('SELECT * FROM costs WHERE trip=? ORDER BY rowid DESC', t.id).map((c) => { const parts = split(c.cents, JSON.parse(c.shares)); balance[c.paid_by] += c.cents; for (const [k, v] of Object.entries(parts)) balance[k] -= v; const agreed = JSON.parse(c.agreed); const stage = c.settled ? 'settled' : Object.keys(parts).every((k) => k === c.paid_by || agreed.includes(k)) ? 'agreed' : 'added'; return { id: c.id, what: c.what, cents: c.cents, paid_by: c.paid_by, date: c.date, parts, agreed, query: c.query, stage } }); for (const p of all('SELECT * FROM payments WHERE trip=?', t.id)) { balance[p.from_] += p.cents; balance[p.to_] -= p.cents } return { ...t, mates, costs, balance, total: costs.reduce((s, c) => s + c.cents, 0), transfers: settle(balance) } }
  const trips = () => all('SELECT * FROM trips ORDER BY rowid DESC').map(view)
  const shares = (t, b) => { const ids = new Set(all('SELECT id FROM mates WHERE trip=?', t.id).map((m) => m.id)); const given = b.shares && typeof b.shares === 'object' ? b.shares : {}; const out = {}; for (const [k, v] of Object.entries(given)) { must(ids.has(k), 'Unknown person'); const n = int(v, 'Shares', 0, 100); if (n) out[k] = n } must(Object.keys(out).length, 'Pick who it is for'); return out }
  const addCost = (tid, b) => tx(() => { const t = trip(tid); must(get('SELECT 1 FROM mates WHERE id=? AND trip=?', String(b.paid_by), t.id), 'Who paid?'); run('INSERT INTO costs(id,trip,what,cents,paid_by,date,shares) VALUES(?,?,?,?,?,?,?)', id(), t.id, str(b.what, 'What was it', 80), int(b.cents, 'Amount', 1, 1e9), b.paid_by, today(), JSON.stringify(shares(t, b))) })
  const addMate = (tid, name) => { const t = trip(tid), n = str(name, 'Name', 40); must(!get('SELECT 1 FROM mates WHERE trip=? AND name=?', t.id, n), 'Already on the trip', 409); must(get('SELECT COUNT(*) n FROM mates WHERE trip=?', t.id).n < 40, 'Forty is the limit', 409); run('INSERT INTO mates VALUES(?,?,?,?)', id(), t.id, id() + id(), n) }
  // Recording a payment closes off the costs once nobody owes anything.
  const pay = (tid, b) => tx(() => { const t = trip(tid), v = view(t); const owed = v.transfers.find((x) => x.from === b.from && x.to === b.to); must(owed, 'That is not owed', 409); const cents = int(b.cents, 'Amount', 1, owed.cents); run('INSERT INTO payments VALUES(?,?,?,?,?,?)', id(), t.id, b.from, b.to, cents, today()); if (!view(t).transfers.length) { run('UPDATE costs SET settled=1 WHERE trip=?', t.id); emit('trip.settled', { trip: t.name }) } })

  route('GET', '/api/trips', 'staff', () => ({ currency: setting('currency'), trips: trips() }))
  route('POST', '/api/trips', 'staff', ({ body }) => tx(() => { const tid = id(); const names = (Array.isArray(body.mates) ? body.mates : []).map((n) => String(n).trim()).filter(Boolean); must(names.length >= 2, 'At least two people'); run('INSERT INTO trips VALUES(?,?,?)', tid, str(body.name, 'Trip', 60), setting('currency')); for (const n of names) addMate(tid, n); return { id: tid } }))
  route('POST', '/api/trips/:id/mates', 'staff', ({ params, body }) => addMate(params.id, body.name))
  route('POST', '/api/trips/:id/costs', 'staff', ({ params, body }) => addCost(params.id, body))
  route('POST', '/api/trips/:id/pay', 'staff', ({ params, body }) => pay(params.id, body))
  route('DELETE', '/api/costs/:id', 'staff', ({ params, user }) => { const c = get('SELECT * FROM costs WHERE id=?', params.id); must(c && !c.settled, 'Cannot remove that', 409); run('DELETE FROM costs WHERE id=?', c.id); audit(user.name, `removed ${c.what}`) })

  // A mate's link shows their trip and lets them agree or question their part.
  const mate = (token) => { const m = get('SELECT * FROM mates WHERE token=?', token); must(m, 'Not found', 404); return m }
  const mateView = (m) => { const v = view(trip(m.trip)); const names = Object.fromEntries(v.mates.map((x) => [x.id, x.name])); return { trip: v.name, currency: v.currency, me: m.name, balance: v.balance[m.id], costs: v.costs.filter((c) => c.parts[m.id] !== undefined || c.paid_by === m.id).map((c) => ({ id: c.id, what: c.what, cents: c.cents, paid_by: names[c.paid_by], part: c.parts[m.id] ?? 0, agreed: c.agreed.includes(m.id) || c.paid_by === m.id, stage: c.stage, query: c.query })), transfers: v.transfers.filter((t) => t.from === m.id || t.to === m.id).map((t) => ({ from: names[t.from], to: names[t.to], cents: t.cents })) } }
  route('GET', '/api/public/mate/:token', 'anyone', ({ params, req }) => { limit('split:' + req.socket.remoteAddress, 120); return mateView(mate(params.token)) })
  route('POST', '/api/public/mate/:token', 'anyone', ({ params, body, req }) => tx(() => { limit('splitw:' + req.socket.remoteAddress, 60); const m = mate(params.token); const c = get('SELECT * FROM costs WHERE id=? AND trip=?', String(body.cost), m.trip); must(c && JSON.parse(c.shares)[m.id], 'That cost is not yours', 404); must(!c.settled, 'Already settled', 409); if (body.query) run('UPDATE costs SET query=?, agreed=? WHERE id=?', `${m.name}: ${str(body.query, 'Question', 200)}`, JSON.stringify(JSON.parse(c.agreed).filter((x) => x !== m.id)), c.id); else run('UPDATE costs SET agreed=? WHERE id=?', JSON.stringify([...new Set([...JSON.parse(c.agreed), m.id])]), c.id); return mateView(m) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'who_owes_whom', description: 'Payments that would settle each trip', inputSchema: object({}), run: () => trips().map((t) => { const names = Object.fromEntries(t.mates.map((m) => [m.id, m.name])); return { trip: t.name, total: t.total / 100, currency: t.currency, payments: t.transfers.map((x) => ({ from: names[x.from], to: names[x.to], amount: x.cents / 100 })) } }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Splitmate is running: http://localhost:${await build().listen()}`)
