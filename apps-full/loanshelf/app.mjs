// Loanshelf: a lending library of things. Items with copies, members, reservations
// that never oversell, loans with due dates, fines, deposits of trust and repairs.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, copies INTEGER NOT NULL, days INTEGER NOT NULL, fine INTEGER NOT NULL, care TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, owes INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS loans(id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id), member TEXT NOT NULL REFERENCES members(id), start TEXT NOT NULL, due TEXT NOT NULL, stage TEXT NOT NULL, renewals INTEGER NOT NULL DEFAULT 0, returned TEXT, fine INTEGER NOT NULL DEFAULT 0);
`
const late = (due, on) => Math.max(0, Math.round((new Date(on) - new Date(due)) / 864e5))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'loanshelf', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3069), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { library: 'Northside Library of Things', currency: 'USD', limit: '3' })
      if (process.env.SAMPLE !== 'off') for (const [iid, name, kind, copies, days, fine] of [['drill', 'Cordless drill', 'Tools', 2, 7, 100], ['tent', 'Four person tent', 'Outdoors', 1, 14, 200], ['projector', 'Projector', 'Events', 1, 3, 300], ['sewing', 'Sewing machine', 'Home', 2, 14, 100], ['washer', 'Pressure washer', 'Garden', 1, 3, 250], ['urn', 'Tea urn', 'Events', 3, 3, 50]]) run('INSERT OR IGNORE INTO items VALUES(?,?,?,?,?,?,?)', iid, name, kind, copies, days, fine, '')
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['library', 'currency', 'limit'] })
  const today = () => isoDay(now())

  const item = (i) => { const x = get('SELECT * FROM items WHERE id=?', String(i)); must(x, 'Item not found', 404); return x }
  const member = (m) => { const x = get('SELECT * FROM members WHERE id=?', String(m)); must(x, 'Member not found', 404); return x }
  const loan = (l) => { const x = get('SELECT * FROM loans WHERE id=?', String(l)); must(x, 'Loan not found', 404); return x }
  // A copy is taken for any day a live loan covers it; an overdue one is still out.
  const takenBetween = (iid, a, b, skip = '') => all("SELECT * FROM loans WHERE item=? AND id<>? AND stage IN ('reserved','out')", iid, skip).filter((l) => l.start <= b && (l.stage === 'out' && l.due < today() ? today() : l.due) >= a).length
  const available = (it) => Math.max(0, it.copies - takenBetween(it.id, today(), today()))
  const reserve = (iid, mid, start) => tx(() => {
    const it = item(iid), m = member(mid), from = day(start)
    must(from >= today() && from <= addDays(today(), 60), 'Choose a date within the next 60 days')
    must(!m.blocked, `${m.name}'s borrowing is paused`, 409)
    must(m.owes === 0, 'Settle the outstanding fine first', 409)
    must(get("SELECT COUNT(*) n FROM loans WHERE member=? AND stage IN ('reserved','out')", m.id).n < Number(setting('limit')), `Members can hold ${setting('limit')} things at once`, 409)
    must(!get("SELECT 1 FROM loans WHERE member=? AND item=? AND stage IN ('reserved','out')", m.id, it.id), 'They already have this one', 409)
    const due = addDays(from, it.days)
    must(takenBetween(it.id, from, due) < it.copies, 'No copy is free for those days', 409)
    const lid = id()
    run('INSERT INTO loans(id,item,member,start,due,stage) VALUES(?,?,?,?,?,?)', lid, it.id, m.id, from, due, 'reserved')
    notify(m.email, `Reserved: ${it.name}`, `Collect on ${from}, return by ${due}.`)
    return { id: lid, due }
  })
  const lend = (lid, user) => tx(() => { const l = loan(lid), it = item(l.item); must(l.stage === 'reserved', 'Not a reservation', 409); must(l.start <= today(), `Reserved from ${l.start}`, 409); must(get("SELECT COUNT(*) n FROM loans WHERE item=? AND stage='out'", it.id).n < it.copies, 'Every copy is still out', 409); const due = addDays(today(), it.days); run("UPDATE loans SET stage='out', start=?, due=? WHERE id=?", today(), due < l.due ? due : l.due, l.id); audit(user.name, `lent ${it.name}`) })
  const takeBack = (lid, b, user) => tx(() => { const l = loan(lid), it = item(l.item); must(l.stage === 'out', 'It is not out', 409); const fine = late(l.due, today()) * it.fine; run("UPDATE loans SET stage='returned', returned=?, fine=? WHERE id=?", today(), fine, l.id); run('UPDATE members SET owes=owes+? WHERE id=?', fine, l.member); if (b.damaged) { run('UPDATE items SET copies=MAX(0,copies-1), care=? WHERE id=?', str(b.note, 'What is damaged', 300), it.id); emit('item.damaged', { item: it.name }) } audit(user.name, `${it.name} returned${fine ? ' late' : ''}`); return { fine } })
  // Renewal only when nobody else needs the copy.
  const renew = (lid) => tx(() => { const l = loan(lid), it = item(l.item); must(l.stage === 'out', 'It is not out', 409); must(l.due >= today(), 'Overdue loans cannot be renewed', 409); must(l.renewals < 2, 'Already renewed twice', 409); const due = addDays(l.due, it.days); must(takenBetween(it.id, addDays(l.due, 1), due, l.id) < it.copies, 'Someone else has reserved it', 409); run('UPDATE loans SET due=?, renewals=renewals+1 WHERE id=?', due, l.id) })
  const cancel = (lid) => { const l = loan(lid); must(l.stage === 'reserved', 'Only a reservation can be cancelled', 409); run("UPDATE loans SET stage='cancelled' WHERE id=?", l.id) }
  const stageOf = (l) => (l.stage !== 'out' ? l.stage : l.due < today() ? 'overdue' : l.due <= addDays(today(), 1) ? 'due soon' : 'out')
  const rows = (where, ...args) => all(`SELECT l.*, i.name itemName, m.name memberName FROM loans l JOIN items i ON i.id=l.item JOIN members m ON m.id=l.member WHERE ${where} ORDER BY l.due`, ...args).map((l) => ({ ...l, status: stageOf(l) }))
  const shelf = () => all('SELECT * FROM items ORDER BY kind, name').map((it) => ({ ...it, available: available(it) }))

  route('GET', '/api/shelf', 'staff', () => ({ today: today(), items: shelf(), live: rows("l.stage IN ('reserved','out')") }))
  route('POST', '/api/items', 'owner', ({ body }) => { const name = str(body.name, 'Item', 80); must(!get('SELECT 1 FROM items WHERE name=?', name), 'Already on the shelf', 409); run('INSERT INTO items(id,name,kind,copies,days,fine) VALUES(?,?,?,?,?,?)', id(), name, str(body.kind, 'Kind', 40), int(body.copies, 'Copies', 1, 500), int(body.days, 'Loan days', 1, 90), int(body.fine ?? 0, 'Daily fine', 0, 1e6)) })
  route('POST', '/api/items/:id/repaired', 'staff', ({ params }) => { const it = item(params.id); must(it.care, 'Nothing is being repaired', 409); run("UPDATE items SET copies=copies+1, care='' WHERE id=?", it.id) })
  route('GET', '/api/members', 'staff', () => all('SELECT * FROM members ORDER BY name'))
  route('POST', '/api/members', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'Already a member', 409); run('INSERT INTO members(id,token,name,email) VALUES(?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), to) })
  route('POST', '/api/members/:id/paid', 'staff', ({ params, user }) => { const m = member(params.id); must(m.owes > 0, 'Nothing owing', 409); run('UPDATE members SET owes=0 WHERE id=?', m.id); audit(user.name, `fine of ${(m.owes / 100).toFixed(2)} paid by ${m.name}`) })
  route('POST', '/api/members/:id/block', 'owner', ({ params, body, user }) => { const m = member(params.id); run('UPDATE members SET blocked=? WHERE id=?', body.blocked ? 1 : 0, m.id); audit(user.name, `${body.blocked ? 'paused' : 'restored'} ${m.name}`) })
  route('POST', '/api/loans', 'staff', ({ body }) => reserve(body.item, body.member, body.start))
  route('POST', '/api/loans/:id/lend', 'staff', ({ params, user }) => lend(params.id, user))
  route('POST', '/api/loans/:id/return', 'staff', ({ params, body, user }) => takeBack(params.id, body, user))
  route('POST', '/api/loans/:id/renew', 'staff', ({ params }) => renew(params.id))
  route('POST', '/api/loans/:id/cancel', 'staff', ({ params }) => cancel(params.id))

  route('GET', '/api/public/shelf', 'anyone', () => ({ library: setting('library'), today: today(), items: shelf().map((i) => ({ name: i.name, kind: i.kind, days: i.days, available: i.available })) }))
  const byToken = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const mine = (m) => ({ library: setting('library'), currency: setting('currency'), today: today(), name: m.name, owes: m.owes, loans: rows("l.member=? AND l.stage IN ('reserved','out')", m.id).map((l) => ({ id: l.id, item: l.itemName, start: l.start, due: l.due, status: l.status })), items: shelf().map((i) => ({ id: i.id, name: i.name, days: i.days, available: i.available })) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const m = byToken(params.token); if (body.action === 'reserve') reserve(body.item, m.id, body.start); else { must(loan(body.loan).member === m.id, 'Loan not found', 404); if (body.action === 'renew') renew(body.loan); else { must(body.action === 'cancel', 'Unknown action'); cancel(body.loan) } } return mine(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'shelf', description: 'Items with copies free today', inputSchema: object({}), run: () => shelf().map((i) => ({ id: i.id, name: i.name, available: i.available, copies: i.copies })) },
    { name: 'overdue', description: 'Loans past their due date', inputSchema: object({}), run: () => rows("l.stage='out' AND l.due<?", today()).map((l) => ({ item: l.itemName, member: l.memberName, due: l.due })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Loanshelf is running: http://localhost:${await build().listen()}`)
