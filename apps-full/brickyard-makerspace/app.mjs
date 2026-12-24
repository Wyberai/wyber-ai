// Brickyard Makerspace: borrow a workshop. An induction unlocks each machine,
// membership decides the hours you may book, one person per machine at a time,
// and a fault report takes a machine out until someone has looked at it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS machines(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, shop TEXT NOT NULL, fault TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, plan TEXT NOT NULL, interest TEXT NOT NULL, until TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS inductions(id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, machine TEXT NOT NULL REFERENCES machines(id), date TEXT, passed INTEGER NOT NULL DEFAULT 0, UNIQUE(member, machine));
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, machine TEXT NOT NULL REFERENCES machines(id), date TEXT NOT NULL, hour INTEGER NOT NULL, UNIQUE(machine, date, hour));
`
export const PLANS = { 'Day pass': { pounds: 20, hours: [10, 17], ahead: 14 }, 'Evening member': { pounds: 30, hours: [18, 21], ahead: 14 }, 'Full member': { pounds: 55, hours: [9, 21], ahead: 30 } }
const MACHINES = [['Laser cutter', 'Electronics'], ['Wood lathe', 'Wood'], ['Table saw', 'Wood'], ['MIG welder', 'Metal'], ['3D printer', 'Electronics'], ['Metal mill', 'Metal']]
const MAX_AHEAD = 4
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'brickyard-makerspace', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3375), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { space: 'Brickyard Makerspace', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM machines LIMIT 1')) for (const m of MACHINES) run('INSERT INTO machines(id,name,shop) VALUES(?,?,?)', id(), ...m) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['space', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const machines = () => all('SELECT * FROM machines ORDER BY shop, name')
  const machine = (mid) => { const m = get('SELECT * FROM machines WHERE id=?', String(mid)); must(m, 'No such machine', 404); return m }
  const join_ = (b) => tx(() => { must(Object.hasOwn(PLANS, b.plan), 'Choose how you want to come'); const m = machine(b.machine), date = day(b.date); must(date > today(), 'A future date'); const mail = email(b.email); must(!get('SELECT 1 FROM members WHERE lower(email)=lower(?)', mail), 'You already have a page; ask us for the link', 409); const token = id() + id(), mid = id(); run('INSERT INTO members(id,token,name,email,phone,plan,interest,at) VALUES(?,?,?,?,?,?,?,?)', mid, token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.plan, text(b.interest, 600), now().getTime()); run('INSERT INTO inductions(id,member,machine,date) VALUES(?,?,?,?)', id(), mid, m.id, date); notify(mail, `${m.name} induction ${date}`, `Your page: /?bench=${token}`); emit('induction.asked', { machine: m.name }); return { token } })
  const own = (token) => { const m = get('SELECT * FROM members WHERE token=?', token); must(m, 'Not found', 404); return m }
  const active = (m) => !!m.until && m.until >= today()
  const passed = (m) => all('SELECT machine FROM inductions WHERE member=? AND passed=1', m.id).map((r) => r.machine)
  const free = (m, mid, date) => { const [from, to] = PLANS[m.plan].hours; const busy = new Set(all('SELECT hour FROM slots WHERE machine=? AND date=?', mid, date).map((s) => s.hour)); const mine = new Set(all('SELECT hour FROM slots WHERE member=? AND date=?', m.id, date).map((s) => s.hour)); const out = []; for (let hr = from; hr < to; hr++) if (!busy.has(hr) && !mine.has(hr) && !(date === today() && hr <= now().getHours())) out.push(hr); return out }
  const theirs = (m) => ({ space: setting('space'), phone: setting('phone'), name: m.name, plan: m.plan, hours: PLANS[m.plan].hours, pounds: PLANS[m.plan].pounds, until: m.until, active: active(m), today: today(), last: addDays(today(), PLANS[m.plan].ahead), machines: machines().map((x) => ({ id: x.id, name: x.name, fault: !!x.fault, passed: passed(m).includes(x.id), induction: get('SELECT date FROM inductions WHERE member=? AND machine=? AND passed=0', m.id, x.id)?.date ?? null })), slots: all('SELECT s.id, s.date, s.hour, x.name machine FROM slots s JOIN machines x ON x.id=s.machine WHERE s.member=? AND s.date>=? ORDER BY s.date, s.hour', m.id, today()) })
  const act = (m, b) => tx(() => {
    if (b.what === 'book') { must(active(m), 'Your membership is not active', 409); const x = machine(b.machine); must(passed(m).includes(x.id), `Do the ${x.name} induction first`, 409); must(!x.fault, 'Out of use until checked', 409); const date = day(b.date); must(date >= today() && date <= addDays(today(), PLANS[m.plan].ahead) && date <= m.until, 'Outside your booking window', 409); const hour = int(b.hour, 'Hour', 0, 23); must(free(m, x.id, date).includes(hour), 'That hour is not free', 409); must(get('SELECT COUNT(*) n FROM slots WHERE member=? AND date>=?', m.id, today()).n < MAX_AHEAD, `${MAX_AHEAD} hours ahead at most, so everyone gets a turn`, 409); run('INSERT INTO slots VALUES(?,?,?,?,?)', id(), m.id, x.id, date, hour) }
    else if (b.what === 'cancel') must(run('DELETE FROM slots WHERE id=? AND member=?', String(b.slot), m.id).changes, 'Not yours', 404)
    else if (b.what === 'induction') { const x = machine(b.machine), date = day(b.date); must(date > today(), 'A future date'); must(!passed(m).includes(x.id), 'Already inducted', 409); run('INSERT INTO inductions(id,member,machine,date) VALUES(?,?,?,?) ON CONFLICT(member,machine) DO UPDATE SET date=excluded.date', id(), m.id, x.id, date) }
    else { must(b.what === 'fault', 'Unknown action'); const x = machine(b.machine); must(passed(m).includes(x.id), 'Only people inducted on it can report it', 409); run('UPDATE machines SET fault=? WHERE id=?', str(b.problem, 'What is wrong', 400), x.id); emit('machine.fault', { machine: x.name }) }
  })

  route('GET', '/api/public/space', 'anyone', () => ({ space: setting('space'), phone: setting('phone'), plans: Object.entries(PLANS).map(([name, p]) => ({ name, ...p })), machines: machines().map((m) => ({ id: m.id, name: m.name, shop: m.shop, out: !!m.fault })), today: today() }))
  route('POST', '/api/public/members', 'anyone', ({ body, req }) => { limit('m:' + req.socket.remoteAddress, 20); return join_(body) })
  route('GET', '/api/public/bench/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/public/bench/:token/free', 'anyone', ({ params, query, req }) => { limit('f:' + req.socket.remoteAddress, 60); const m = own(params.token); return free(m, machine(query.machine).id, day(query.date)) })
  route('POST', '/api/public/bench/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); act(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/floor', 'staff', () => ({ today: today(), machines: machines(), inductions: all('SELECT i.id, i.date, m.name, x.name machine FROM inductions i JOIN members m ON m.id=i.member JOIN machines x ON x.id=i.machine WHERE i.passed=0 ORDER BY i.date'), members: all('SELECT id,name,email,phone,plan,until,interest FROM members ORDER BY at'), slots: all('SELECT s.date, s.hour, m.name, x.name machine FROM slots s JOIN members m ON m.id=s.member JOIN machines x ON x.id=s.machine WHERE s.date>=? ORDER BY s.date, s.hour LIMIT 40', today()) }))
  route('POST', '/api/inductions/:id', 'staff', ({ params, body, user }) => tx(() => { const i = get('SELECT * FROM inductions WHERE id=? AND passed=0', params.id); must(i, 'Nothing to decide', 409); if (body.passed) { must(i.date <= today(), 'Not until the day', 409); run('UPDATE inductions SET passed=1 WHERE id=?', i.id) } else run('DELETE FROM inductions WHERE id=?', i.id); audit(user.name, `induction ${body.passed ? 'passed' : 'declined'}`) }))
  route('POST', '/api/members/:id', 'staff', ({ params, body, user }) => tx(() => { const m = get('SELECT * FROM members WHERE id=?', params.id); must(m, 'Not found', 404); if (body.what === 'paid') { const from = active(m) ? m.until : today(); run('UPDATE members SET until=? WHERE id=?', addDays(from, m.plan === 'Day pass' ? 1 : 30), m.id); notify(m.email, 'Membership active', 'Book a machine on your page.') } else { must(body.what === 'end', 'Unknown action'); run('UPDATE members SET until=NULL WHERE id=?', m.id); run('DELETE FROM slots WHERE member=? AND date>=?', m.id, today()) } audit(user.name, `${body.what} ${m.name}`) }))
  route('POST', '/api/machines/:id/fixed', 'staff', ({ params, user }) => { const m = machine(params.id); must(m.fault, 'Nothing reported', 409); run("UPDATE machines SET fault='' WHERE id=?", m.id); audit(user.name, `fixed ${m.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'machines', description: 'Machines, their shop and whether each is in use', inputSchema: object({}), run: () => machines().map((m) => ({ name: m.name, shop: m.shop, out_of_use: !!m.fault })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Brickyard Makerspace is running: http://localhost:${await build().listen()}`)
