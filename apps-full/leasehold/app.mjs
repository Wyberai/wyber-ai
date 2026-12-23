// Leasehold: property management. One live lease per unit, monthly rent charges
// raised once each, payments clear the oldest charge first, and a tenant portal.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS units(id TEXT PRIMARY KEY, property TEXT NOT NULL, name TEXT NOT NULL, rent INTEGER NOT NULL, UNIQUE(property, name));
CREATE TABLE IF NOT EXISTS leases(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, unit_id TEXT NOT NULL REFERENCES units(id), tenant TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', first TEXT NOT NULL, last TEXT NOT NULL, rent INTEGER NOT NULL, deposit INTEGER NOT NULL DEFAULT 0, due_day INTEGER NOT NULL DEFAULT 1, ended TEXT);
CREATE TABLE IF NOT EXISTS charges(id TEXT PRIMARY KEY, lease_id TEXT NOT NULL REFERENCES leases(id), label TEXT NOT NULL, due TEXT NOT NULL, amount INTEGER NOT NULL, period TEXT, UNIQUE(lease_id, period));
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, lease_id TEXT NOT NULL REFERENCES leases(id), date TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS repairs(n INTEGER PRIMARY KEY AUTOINCREMENT, unit_id TEXT NOT NULL REFERENCES units(id), title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', urgency TEXT NOT NULL DEFAULT 'routine', status TEXT NOT NULL DEFAULT 'reported', contractor TEXT NOT NULL DEFAULT '', cost INTEGER NOT NULL DEFAULT 0, opened INTEGER NOT NULL, closed INTEGER);
`
const REPAIR = ['reported', 'booked', 'done']

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'leasehold', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3009), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Gatehouse Lettings', currency: 'USD' })
      if (process.env.SAMPLE === 'off') return
      for (const u of [['u1', 'Harbour Court', 'Flat 1', 125000], ['u2', 'Harbour Court', 'Flat 2', 132000], ['u3', 'Harbour Court', 'Flat 3', 140000], ['u4', 'Mill House', 'Ground floor', 210000], ['u5', 'Mill House', 'First floor', 185000]]) run('INSERT OR IGNORE INTO units VALUES(?,?,?,?)', ...u)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const unit = (uid) => { const u = get('SELECT * FROM units WHERE id=?', String(uid)); must(u, 'Unit not found', 404); return u }
  const lease = (lid) => { const l = get('SELECT l.*, u.property, u.name unit FROM leases l JOIN units u ON u.id=l.unit_id WHERE l.id=?', String(lid)); must(l, 'Lease not found', 404); return l }
  const liveOn = (unitId, date) => get('SELECT * FROM leases WHERE unit_id=? AND first<=? AND COALESCE(ended,last)>=?', unitId, date, date)

  // Money paid covers the oldest charges first; whatever is left unpaid and past due is arrears.
  function account(lid) {
    const charges = all('SELECT id, label, due, amount FROM charges WHERE lease_id=? ORDER BY due, id', lid)
    const payments = all('SELECT id, date, amount, method FROM payments WHERE lease_id=? ORDER BY date', lid)
    let pot = payments.reduce((n, p) => n + p.amount, 0)
    for (const c of charges) { c.paid = Math.min(pot, c.amount); pot -= c.paid }
    const owing = charges.reduce((n, c) => n + c.amount - c.paid, 0)
    const late = charges.filter((c) => c.paid < c.amount && c.due < today())
    return { charges, payments, owing, credit: pot, arrears: late.reduce((n, c) => n + c.amount - c.paid, 0), daysLate: late.length ? Math.round((Date.parse(today()) - Date.parse(late[0].due)) / 864e5) : 0 }
  }

  function startLease(body) {
    const u = unit(body.unitId)
    const first = day(body.first), last = day(body.last)
    must(last > first, 'The lease must end after it starts')
    return tx(() => {
      must(!get('SELECT 1 FROM leases WHERE unit_id=? AND first<=? AND COALESCE(ended,last)>=?', u.id, last, first), 'That unit is already let for those dates', 409)
      const lid = id()
      run('INSERT INTO leases(id,token,unit_id,tenant,email,phone,first,last,rent,deposit,due_day) VALUES(?,?,?,?,?,?,?,?,?,?,?)', lid, id() + id(), u.id, str(body.tenant, 'Tenant', 120), email(body.email), text(body.phone, 40), first, last, int(body.rent, 'Rent', 1, 1e9), int(body.deposit ?? 0, 'Deposit', 0, 1e9), int(body.dueDay ?? 1, 'Due day', 1, 28))
      raise(first.slice(0, 7))
      emit('lease.started', { id: lid, unit: u.name })
      return { id: lid }
    })
  }

  // Safe to run any number of times: one rent charge per lease per month.
  function raise(month) {
    must(/^\d{4}-\d{2}$/.test(month), 'Month looks like 2027-03')
    let made = 0
    for (const l of all("SELECT * FROM leases WHERE substr(first,1,7)<=? AND substr(COALESCE(ended,last),1,7)>=?", month, month)) {
      made += Number(run('INSERT OR IGNORE INTO charges VALUES(?,?,?,?,?,?)', id(), l.id, `Rent ${month}`, `${month}-${String(l.due_day).padStart(2, '0')}`, l.rent, month).changes)
    }
    return made
  }

  const units = () => all('SELECT * FROM units ORDER BY property, name').map((u) => {
    const l = liveOn(u.id, today())
    const next = get('SELECT first FROM leases WHERE unit_id=? AND first>? ORDER BY first', u.id, today())
    const acc = l && account(l.id)
    return { ...u, leaseId: l?.id ?? null, tenant: l?.tenant ?? null, ends: l?.ended ?? l?.last ?? null, arrears: acc?.arrears ?? 0, status: !l ? (next ? 'let soon' : 'vacant') : (l.ended ?? l.last) <= addDays(today(), 60) ? 'ending' : 'let' }
  })

  function report() {
    const list = units()
    const repairs = all("SELECT urgency name, COUNT(*) value FROM repairs WHERE status<>'done' GROUP BY urgency")
    return {
      occupancy: list.length ? Math.round(list.filter((u) => u.leaseId).length / list.length * 100) : 0,
      rentRoll: all('SELECT rent FROM leases WHERE first<=? AND COALESCE(ended,last)>=?', today(), today()).reduce((n, l) => n + l.rent, 0),
      arrears: all('SELECT id FROM leases').reduce((n, l) => n + account(l.id).arrears, 0),
      behind: all('SELECT id FROM leases').map((l) => ({ ...lease(l.id), ...account(l.id) })).filter((l) => l.arrears > 0).map((l) => ({ name: `${l.tenant} · ${l.unit}`, value: l.arrears, days: l.daysLate, leaseId: l.id })).sort((a, b) => b.value - a.value),
      repairs, repairCost: get("SELECT COALESCE(SUM(cost),0) n FROM repairs").n,
    }
  }

  function chase(user) {
    let sent = 0
    for (const l of report().behind) {
      const full = lease(l.leaseId)
      notify(full.email, 'Rent is overdue', `${full.tenant}, ${(l.value / 100).toFixed(2)} ${setting('currency')} is overdue by ${l.days} days. Details: /?tenant=${full.token}`)
      sent++
    }
    audit(user.name, `sent ${sent} arrears reminders`)
    return { sent }
  }

  const REPAIRS = 'SELECT r.n number, r.title, r.detail, r.urgency, r.status, r.contractor, r.cost, r.opened, r.closed, r.unit_id unitId, u.property, u.name unit FROM repairs r JOIN units u ON u.id=r.unit_id'
  function reportRepair(unitId, body, who) {
    const urgency = ['urgent', 'routine'].includes(body.urgency) ? body.urgency : 'routine'
    const r = run('INSERT INTO repairs(unit_id,title,detail,urgency,opened) VALUES(?,?,?,?,?)', unit(unitId).id, str(body.title, 'What is wrong', 160), text(body.detail, 2000), urgency, now().getTime())
    audit(who, `repair ${r.lastInsertRowid} reported`)
    emit('repair.reported', { number: Number(r.lastInsertRowid), urgency })
  }

  route('GET', '/api/units', 'staff', units)
  route('POST', '/api/units', 'owner', ({ body }) => { const p = str(body.property, 'Property', 80), n = str(body.name, 'Unit', 80); must(!get('SELECT 1 FROM units WHERE property=? AND name=?', p, n), 'That unit exists', 409); run('INSERT INTO units VALUES(?,?,?,?)', id(), p, n, int(body.rent, 'Rent', 0, 1e9)) })
  route('GET', '/api/leases/:id', 'staff', ({ params }) => { const l = lease(params.id); return { ...l, ...account(l.id) } })
  route('POST', '/api/leases', 'owner', ({ body }) => startLease(body))
  route('POST', '/api/leases/:id/end', 'owner', ({ params, body }) => tx(() => {
    const l = lease(params.id), date = day(body.date)
    must(!l.ended && date >= l.first && date <= l.last, 'Pick a date inside the lease', 409)
    run('UPDATE leases SET ended=? WHERE id=?', date, l.id)
    run('DELETE FROM charges WHERE lease_id=? AND period>?', l.id, date.slice(0, 7))
  }))
  route('POST', '/api/leases/:id/payments', 'staff', ({ params, body, user }) => { const l = lease(params.id); run('INSERT INTO payments VALUES(?,?,?,?,?)', id(), l.id, body.date ? day(body.date) : today(), int(body.amount, 'Amount', 1, 1e9), text(body.method, 40) || 'Bank transfer'); audit(user.name, `payment from ${l.tenant}`); emit('payment.received', { leaseId: l.id }) })
  route('POST', '/api/leases/:id/charges', 'staff', ({ params, body }) => { run('INSERT INTO charges VALUES(?,?,?,?,?,NULL)', id(), lease(params.id).id, str(body.label, 'What for', 100), day(body.due), int(body.amount, 'Amount', 1, 1e9)) })
  route('POST', '/api/rent', 'owner', ({ body }) => ({ raised: raise(String(body.month)) }))
  route('POST', '/api/chase', 'owner', ({ user }) => chase(user))
  route('GET', '/api/repairs', 'staff', () => all(`${REPAIRS} ORDER BY r.status='done', r.urgency='urgent' DESC, r.opened`))
  route('POST', '/api/repairs', 'staff', ({ body, user }) => reportRepair(body.unitId, body, user.name))
  route('PATCH', '/api/repairs/:n', 'staff', ({ params, body }) => {
    const r = get('SELECT * FROM repairs WHERE n=?', Number(params.n))
    must(r, 'Repair not found', 404)
    must(REPAIR.includes(body.status), 'Unknown status')
    const contractor = text(body.contractor ?? r.contractor, 120)
    must(body.status !== 'booked' || contractor, 'Say who is doing it')
    run('UPDATE repairs SET status=?, contractor=?, cost=?, closed=? WHERE n=?', body.status, contractor, int(body.cost ?? r.cost, 'Cost', 0, 1e9), body.status === 'done' ? now().getTime() : null, r.n)
  })
  route('GET', '/api/report', 'owner', report)

  const byToken = (t) => { const l = get('SELECT id, unit_id FROM leases WHERE token=?', t); must(l, 'That link does not match a tenancy', 404); return lease(l.id) }
  const portal = (l) => ({ company: setting('company'), currency: setting('currency'), tenant: l.tenant, place: `${l.unit}, ${l.property}`, ends: l.ended ?? l.last, ...account(l.id), repairs: all(`${REPAIRS} WHERE r.unit_id=? AND r.opened>=? ORDER BY r.opened DESC`, l.unit_id, Date.parse(l.first)).map(({ cost, contractor, ...r }) => r) })
  route('GET', '/api/public/tenant/:token', 'anyone', ({ params }) => portal(byToken(params.token)))
  route('POST', '/api/public/tenant/:token/repairs', 'anyone', ({ params, body, req }) => { limit('repair:' + req.socket.remoteAddress, 6); const l = byToken(params.token); must((l.ended ?? l.last) >= today(), 'This tenancy has ended', 409); reportRepair(l.unit_id, body, l.tenant) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'units', description: 'Every unit with tenant, lease end and arrears (cents)', inputSchema: object({}), run: () => units() },
    { name: 'arrears', description: 'Who is behind with rent and by how much', inputSchema: object({}), run: () => report().behind },
    { name: 'report_repair', description: 'Log a repair for a unit', inputSchema: object({ unitId: s, title: s, detail: s, urgency: s }, ['unitId', 'title']), run: (a, _, user) => { reportRepair(a.unitId, a, user.name); return { ok: true } } },
  )
  return Object.assign(app, { startLease, raise })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Leasehold is running: http://localhost:${await build().listen()}`)
