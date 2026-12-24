// Nestfund: household money. Recurring bills, who paid, fair splits, disputes,
// shared pots with goals and a running balance between members.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, share INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS bills(id TEXT PRIMARY KEY, name TEXT NOT NULL, amount INTEGER NOT NULL, due TEXT NOT NULL, every INTEGER NOT NULL DEFAULT 0, paid_by TEXT, paid_on TEXT, disputed TEXT, splits TEXT);
CREATE TABLE IF NOT EXISTS transfers(id TEXT PRIMARY KEY, from_m TEXT NOT NULL, to_m TEXT NOT NULL, amount INTEGER NOT NULL, on_date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pots(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, goal INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS moves(id TEXT PRIMARY KEY, pot TEXT NOT NULL REFERENCES pots(id), member TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL, on_date TEXT NOT NULL);
`
// Whole cents, weighted, with the leftover cents handed out one each.
export function split(amount, members) {
  const weight = members.reduce((a, m) => a + m.share, 0)
  const out = members.map((m) => ({ member: m.id, amount: Math.floor(amount * m.share / weight) }))
  for (let i = 0, left = amount - out.reduce((a, x) => a + x.amount, 0); left > 0; i++, left--) out[i % out.length].amount++
  return out
}
// Fewest sensible payments to square everyone up.
export function settle(balances) {
  const owe = balances.filter((b) => b.balance < 0).map((b) => ({ id: b.id, left: -b.balance })).sort((a, b) => b.left - a.left)
  const due = balances.filter((b) => b.balance > 0).map((b) => ({ id: b.id, left: b.balance })).sort((a, b) => b.left - a.left)
  const out = []
  for (const o of owe) for (const d of due) { const n = Math.min(o.left, d.left); if (n > 0) { out.push({ from: o.id, to: d.id, amount: n }); o.left -= n; d.left -= n } }
  return out
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'nestfund', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3073), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { household: 'Our place', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['household', 'currency'] })
  const today = () => isoDay(now())

  const member = (m) => { const x = get('SELECT * FROM members WHERE id=?', String(m)); must(x, 'Choose a household member'); return x }
  const bill = (b) => { const x = get('SELECT * FROM bills WHERE id=?', String(b)); must(x, 'Bill not found', 404); return x }
  const nextMonth = (date, months) => { const d = new Date(date + 'T12:00:00Z'), dom = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + months); if (d.getUTCDate() !== dom) d.setUTCDate(0); return d.toISOString().slice(0, 10) }
  const stageOf = (b) => (b.disputed ? 'disputed' : b.paid_on ? 'paid' : b.due <= today() ? 'due' : 'upcoming')
  const bills = () => all('SELECT * FROM bills ORDER BY paid_on IS NOT NULL, due LIMIT 200').map((b) => ({ ...b, splits: b.splits && JSON.parse(b.splits), stage: stageOf(b) }))
  // A disputed bill does not move anyone's balance until it is resolved.
  const balances = () => {
    const m = new Map(all('SELECT * FROM members ORDER BY name').map((x) => [x.id, { ...x, balance: 0 }]))
    for (const b of all('SELECT * FROM bills WHERE paid_on IS NOT NULL AND disputed IS NULL')) { m.get(b.paid_by).balance += b.amount; for (const s of JSON.parse(b.splits)) m.get(s.member).balance -= s.amount }
    for (const t of all('SELECT * FROM transfers')) { m.get(t.from_m).balance += t.amount; m.get(t.to_m).balance -= t.amount }
    return [...m.values()]
  }
  const pots = () => all('SELECT * FROM pots ORDER BY name').map((p) => ({ ...p, saved: get('SELECT COALESCE(SUM(amount),0) n FROM moves WHERE pot=?', p.id).n, moves: all('SELECT x.*, m.name member FROM moves x JOIN members m ON m.id=x.member WHERE pot=? ORDER BY x.rowid DESC LIMIT 10', p.id) }))
  const overview = () => { const b = balances(); return { today: today(), bills: bills(), members: b, settle: settle(b), pots: pots() } }

  // The split is fixed on the day it is paid, so later changes do not rewrite history.
  const pay = (bid, payer, user) => tx(() => {
    const b = bill(bid); must(!b.paid_on, 'Already paid', 409); must(!b.disputed, 'Resolve the dispute first', 409)
    const p = member(payer); must(p.active, 'They have moved out')
    const people = all('SELECT * FROM members WHERE active=1 AND share>0 ORDER BY name')
    must(people.length, 'Nobody to split between', 409)
    run('UPDATE bills SET paid_by=?, paid_on=?, splits=? WHERE id=?', p.id, today(), JSON.stringify(split(b.amount, people)), b.id)
    if (b.every) run('INSERT INTO bills(id,name,amount,due,every) VALUES(?,?,?,?,?)', id(), b.name, b.amount, nextMonth(b.due, b.every), b.every)
    audit(user.name, `${p.name} paid ${b.name}`); emit('bill.paid', { name: b.name, amount: b.amount })
  })

  route('GET', '/api/home', 'staff', overview)
  route('POST', '/api/members', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM members WHERE name=?', name), 'Already added', 409); run('INSERT INTO members(id,name,share) VALUES(?,?,?)', id(), name, int(body.share ?? 1, 'Share', 0, 100)) })
  route('PATCH', '/api/members/:id', 'owner', ({ params, body }) => { const m = member(params.id); if (body.active === false) must(balances().find((x) => x.id === m.id).balance === 0, 'Settle up with them first', 409); run('UPDATE members SET share=?, active=? WHERE id=?', int(body.share ?? m.share, 'Share', 0, 100), body.active === false ? 0 : 1, m.id) })
  route('POST', '/api/bills', 'staff', ({ body }) => { run('INSERT INTO bills(id,name,amount,due,every) VALUES(?,?,?,?,?)', id(), str(body.name, 'Bill', 80), int(body.amount, 'Amount', 1, 1e10), day(body.due), int(body.every ?? 0, 'Repeats every (months)', 0, 24)) })
  route('POST', '/api/bills/:id/amount', 'staff', ({ params, body }) => { const b = bill(params.id); must(!b.paid_on, 'Already paid', 409); run('UPDATE bills SET amount=?, due=? WHERE id=?', int(body.amount, 'Amount', 1, 1e10), body.due ? day(body.due) : b.due, b.id) })
  route('POST', '/api/bills/:id/pay', 'staff', ({ params, body, user }) => pay(params.id, body.member, user))
  route('POST', '/api/bills/:id/dispute', 'staff', ({ params, body, user }) => { const b = bill(params.id); must(!b.disputed, 'Already disputed', 409); run('UPDATE bills SET disputed=? WHERE id=?', str(body.reason, 'What is wrong', 300), b.id); audit(user.name, `disputed ${b.name}`) })
  route('POST', '/api/bills/:id/resolve', 'owner', ({ params, user }) => { const b = bill(params.id); must(b.disputed, 'Not disputed', 409); run('UPDATE bills SET disputed=NULL WHERE id=?', b.id); audit(user.name, `resolved ${b.name}`) })
  route('POST', '/api/bills/:id/remove', 'owner', ({ params, user }) => { const b = bill(params.id); must(!b.paid_on, 'Paid bills stay in the record', 409); run('DELETE FROM bills WHERE id=?', b.id); audit(user.name, `removed ${b.name}`) })
  route('POST', '/api/transfers', 'staff', ({ body, user }) => tx(() => { const from = member(body.from), to = member(body.to); must(from.id !== to.id, 'Pick two different people'); run('INSERT INTO transfers VALUES(?,?,?,?,?)', id(), from.id, to.id, int(body.amount, 'Amount', 1, 1e10), today()); audit(user.name, `${from.name} paid ${to.name}`) }))
  route('POST', '/api/pots', 'staff', ({ body }) => { const name = str(body.name, 'Pot', 60); must(!get('SELECT 1 FROM pots WHERE name=?', name), 'That pot exists', 409); run('INSERT INTO pots VALUES(?,?,?)', id(), name, int(body.goal, 'Goal', 1, 1e11)) })
  route('POST', '/api/pots/:id/move', 'staff', ({ params, body }) => tx(() => { const p = get('SELECT * FROM pots WHERE id=?', params.id); must(p, 'Pot not found', 404); const n = int(body.amount, 'Amount', -1e10, 1e10); must(n !== 0, 'Enter an amount'); const saved = get('SELECT COALESCE(SUM(amount),0) n FROM moves WHERE pot=?', p.id).n; must(saved + n >= 0, 'The pot does not hold that much', 409); run('INSERT INTO moves VALUES(?,?,?,?,?,?)', id(), p.id, member(body.member).id, n, text(body.note, 200), today()) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'bills_due', description: 'Unpaid bills due in the next 14 days (cents)', inputSchema: object({}), run: () => bills().filter((b) => !b.paid_on && b.due <= addDays(today(), 14)).map((b) => ({ name: b.name, amount: b.amount, due: b.due, stage: b.stage })) },
    { name: 'who_owes_whom', description: 'Payments that would square everyone up (cents)', inputSchema: object({}), run: () => { const b = balances(); const name = (i) => b.find((x) => x.id === i).name; return settle(b).map((s) => ({ from: name(s.from), to: name(s.to), amount: s.amount })) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Nestfund is running: http://localhost:${await build().listen()}`)
