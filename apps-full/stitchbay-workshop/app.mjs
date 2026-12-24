// Stitchbay Workshop: sewing machines by the session. Members need an induction
// before using heavier machines, buy session passes, book three hour sessions,
// and faults take a machine off the bench with affected members told.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, credits INTEGER NOT NULL DEFAULT 0, inducted TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS machines(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, fault TEXT NOT NULL DEFAULT '', services INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, machine TEXT NOT NULL REFERENCES machines(id), member TEXT NOT NULL REFERENCES members(id), date TEXT NOT NULL, session TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE UNIQUE INDEX IF NOT EXISTS one_per_bench ON bookings(machine, date, session) WHERE state='booked';
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, member TEXT NOT NULL, sessions INTEGER NOT NULL, amount INTEGER NOT NULL, at TEXT NOT NULL);
`
const SESSIONS = { morning: '09:30-12:30', afternoon: '13:30-16:30', evening: '18:00-21:00' }
const NEEDS = ['Overlocker', 'Industrial', 'Coverstitch']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stitchbay-workshop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3184), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { studio: 'Stitchbay Workshop', currency: 'USD', onePrice: '1200', tenPrice: '10000', cancelHours: '24', serviceEvery: '40' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM machines').length) for (const [n, k] of [['Juno', 'Domestic'], ['Bettina', 'Domestic'], ['Clover', 'Overlocker'], ['Big Red', 'Industrial'], ['Moth', 'Coverstitch']]) run('INSERT INTO machines(id,name,kind) VALUES(?,?,?)', id(), n, k)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'onePrice', 'tenPrice', 'cancelHours', 'serviceEvery'] })
  const today = () => isoDay(now())
  const starts = (date, session) => Date.parse(`${date}T${SESSIONS[session].slice(0, 5)}:00`)
  const machine = (mid) => { const m = get('SELECT * FROM machines WHERE id=?', String(mid)); must(m, 'Machine not found', 404); return m }
  const person = (mid) => { const m = get('SELECT * FROM members WHERE id=?', String(mid)); must(m, 'Member not found', 404); return m }
  const used = (mid) => get("SELECT COUNT(*) n FROM bookings WHERE machine=? AND state='used'", mid).n
  const due = (m) => used(m.id) - m.services * Number(setting('serviceEvery')) >= Number(setting('serviceEvery'))
  const stage = (m) => (m.fault ? 'maintenance' : get("SELECT 1 FROM bookings WHERE machine=? AND date=? AND state='booked'", m.id, today()) ? 'booked' : 'free')
  const grid = (date) => { const taken = all("SELECT machine, session, member FROM bookings WHERE date=? AND state IN ('booked','used','missed')", date); return all('SELECT * FROM machines ORDER BY kind, name').map((m) => ({ id: m.id, name: m.name, kind: m.kind, induction: NEEDS.includes(m.kind), fault: m.fault, stage: stage(m), sessions: Object.keys(SESSIONS).map((s) => ({ session: s, taken: taken.some((t) => t.machine === m.id && t.session === s), past: starts(date, s) <= now().getTime(), member: taken.find((t) => t.machine === m.id && t.session === s)?.member ?? null })) })) }
  const open = (date) => grid(date).map((m) => ({ ...m, sessions: m.sessions.map(({ member, ...s }) => s) }))

  const joinUp = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You are a member: use your email link', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email) VALUES(?,?,?,?)', id(), token, str(b.name, 'Name', 60), to); notify(to, `Welcome to ${setting('studio')}`, `/?me=${token}`); return { token } }
  const book = (member, b) => tx(() => { const m = machine(b.machine), date = day(b.date); must(SESSIONS[b.session], 'Pick a session'); must(starts(date, b.session) > now().getTime() && date <= addDays(today(), 28), 'Book within the next four weeks'); must(!m.fault, 'That machine is off the bench', 409); must(!NEEDS.includes(m.kind) || member.inducted.split(',').includes(m.kind), `You need the ${m.kind} induction first`, 403); must(!get("SELECT 1 FROM bookings WHERE member=? AND date=? AND session=? AND state='booked'", member.id, date, b.session), 'You already have a machine then', 409); must(!get("SELECT 1 FROM bookings WHERE machine=? AND date=? AND session=? AND state='booked'", m.id, date, b.session), 'Taken', 409); must(run('UPDATE members SET credits=credits-1 WHERE id=? AND credits>0', member.id).changes, 'Buy a pass first', 402); run('INSERT INTO bookings(id,machine,member,date,session) VALUES(?,?,?,?,?)', id(), m.id, member.id, date, b.session); emit('session.booked', { machine: m.name, date, session: b.session }) })
  const cancel = (member, b) => tx(() => { const x = get("SELECT * FROM bookings WHERE id=? AND member=? AND state='booked'", String(b.booking), member.id); must(x, 'Booking not found', 404); must(starts(x.date, x.session) > now().getTime(), 'It has started', 409); const early = starts(x.date, x.session) - now().getTime() >= Number(setting('cancelHours')) * 36e5; run("UPDATE bookings SET state=? WHERE id=?", early ? 'cancelled' : 'late cancel', x.id); if (early) run('UPDATE members SET credits=credits+1 WHERE id=?', member.id) })
  const fault = (mid, what, who) => tx(() => { const m = machine(mid); run('UPDATE machines SET fault=? WHERE id=?', what, m.id); if (what) for (const x of all("SELECT * FROM bookings WHERE machine=? AND state='booked' AND date>=?", m.id, today())) { if (starts(x.date, x.session) <= now().getTime()) continue; run("UPDATE bookings SET state='cancelled' WHERE id=?", x.id); run('UPDATE members SET credits=credits+1 WHERE id=?', x.member); notify(person(x.member).email, `${m.name} is off the bench`, `Your ${x.date} ${x.session} session is cancelled and the credit returned.`) } audit(who, `${m.name}: ${what || 'back on the bench'}`) })

  const view = (m) => ({ studio: setting('studio'), currency: setting('currency'), name: m.name, credits: m.credits, inducted: m.inducted.split(',').filter(Boolean), sessions: SESSIONS, today: today(), cancelHours: Number(setting('cancelHours')), bookings: all("SELECT b.id, b.date, b.session, b.state, c.name machine FROM bookings b JOIN machines c ON c.id=b.machine WHERE b.member=? AND b.date>=? ORDER BY b.date", m.id, today()) })
  const member = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }

  route('GET', '/api/bench', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), onePrice: Number(setting('onePrice')), tenPrice: Number(setting('tenPrice')), needs: NEEDS, sessions: SESSIONS, grid: grid(date), machines: all('SELECT * FROM machines ORDER BY name').map((m) => ({ ...m, used: used(m.id), due: due(m) })), members: all('SELECT id, name, email, credits, inducted FROM members ORDER BY name'), today_: all("SELECT b.id, b.session, b.state, c.name machine, m.name member FROM bookings b JOIN machines c ON c.id=b.machine JOIN members m ON m.id=b.member WHERE b.date=? AND b.state IN ('booked','used','missed') ORDER BY b.session", date), takings: get('SELECT COALESCE(SUM(amount),0) n FROM sales WHERE at>=?', today().slice(0, 7)).n } })
  route('POST', '/api/members/:id/pass', 'staff', ({ params, body, user }) => tx(() => { const m = person(params.id); const n = int(body.sessions, 'Pass', 1, 10); must(n === 1 || n === 10, 'One session or ten'); const amount = Number(setting(n === 10 ? 'tenPrice' : 'onePrice')); run('UPDATE members SET credits=credits+? WHERE id=?', n, m.id); run('INSERT INTO sales VALUES(?,?,?,?,?)', id(), m.id, n, amount, today()); audit(user.name, `${n} session pass to ${m.name}`) }))
  route('POST', '/api/members/:id/induct', 'staff', ({ params, body, user }) => { const m = person(params.id); must(NEEDS.includes(body.kind), 'No induction for that'); run('UPDATE members SET inducted=? WHERE id=?', [...new Set([...m.inducted.split(',').filter(Boolean), body.kind])].join(','), m.id); audit(user.name, `${m.name} inducted on ${body.kind}`) })
  route('POST', '/api/bookings/:id/attend', 'staff', ({ params, body }) => { const x = get("SELECT * FROM bookings WHERE id=? AND state='booked'", params.id); must(x && x.date <= today(), 'Not to be marked', 409); run('UPDATE bookings SET state=? WHERE id=?', body.came ? 'used' : 'missed', x.id) })
  route('POST', '/api/machines/:id/fault', 'staff', ({ params, body, user }) => fault(params.id, text(body.fault, 200), user.name))
  route('POST', '/api/machines/:id/serviced', 'staff', ({ params, user }) => { const m = machine(params.id); run('UPDATE machines SET services=?, fault=\'\' WHERE id=?', Math.floor(used(m.id) / Number(setting('serviceEvery'))), m.id); audit(user.name, `${m.name} serviced`) })
  route('POST', '/api/machines', 'owner', ({ body }) => { const name = str(body.name, 'Machine', 40); must(!get('SELECT 1 FROM machines WHERE name=?', name), 'There is already one of that name', 409); run('INSERT INTO machines(id,name,kind) VALUES(?,?,?)', id(), name, str(body.kind, 'Kind', 30)) })

  route('GET', '/api/public/benches', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : today(); return { studio: setting('studio'), currency: setting('currency'), onePrice: Number(setting('onePrice')), tenPrice: Number(setting('tenPrice')), sessions: SESSIONS, date, today: today(), machines: open(date) } })
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('sew:' + req.socket.remoteAddress, 8); return joinUp(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(member(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('sew2:' + req.socket.remoteAddress, 40); const m = member(params.token); if (body.action === 'cancel') cancel(m, body); else { must(body.action === 'book', 'Unknown action'); book(m, body) } return view(member(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_benches', description: 'Sewing machines and free sessions on a day', inputSchema: object({ date: { type: 'string' } }), run: ({ date }) => open(date ? day(date) : today()).filter((m) => !m.fault).map((m) => ({ machine: m.name, kind: m.kind, induction: m.induction, free: m.sessions.filter((s) => !s.taken && !s.past).map((s) => s.session) })) },
    { name: 'machines_needing_work', description: 'Machines with a fault or due a service', inputSchema: object({}), run: () => all('SELECT * FROM machines').filter((m) => m.fault || due(m)).map((m) => ({ machine: m.name, fault: m.fault, service_due: due(m) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stitchbay Workshop is running: http://localhost:${await build().listen()}`)
