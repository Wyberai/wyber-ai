// Loxley Clock Repair: ticking again, and keeping time. Details sent in, an
// estimate after inspection, parts and labour on the bench, a fortnight's
// timekeeping test with daily readings, and a guarantee from collection.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clocks(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ticket TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, kind TEXT NOT NULL, service TEXT NOT NULL, story TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'sent', received TEXT, condition_ TEXT NOT NULL DEFAULT '', estimate INTEGER, work TEXT NOT NULL DEFAULT '', test_start TEXT, collected TEXT, paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS readings(clock TEXT NOT NULL REFERENCES clocks(id) ON DELETE CASCADE, date TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY(clock, date));
`
export const SERVICES = ['Service and oil', 'New suspension', 'Pendulum repair', 'Dial cleaning', 'Case repair', 'Home visit', 'Movement rebuild', 'Key supply']
export const KINDS = ['Mantel', 'Longcase', 'Wall']
// Jobs that do not touch timekeeping need no fortnight on the bench.
const NO_TEST = ['Dial cleaning', 'Case repair', 'Key supply']
const TEST_DAYS = 14, TOLERANCE = 60, GUARANTEE = 365
export function verdict(readings) { if (readings.length < 2) return null; const first = readings[0], last = readings.at(-1); const days = Math.round((Date.parse(last.date) - Date.parse(first.date)) / 86400000); return days ? { days, perDay: Math.round((last.seconds - first.seconds) / days) } : null }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'loxley-clock-repair', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3398), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { workshop: 'Loxley Clock Repair', currency: 'GBP', phone: '01234 000000', sequence: '800' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['workshop', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const clockRow = (cid) => { const c = get('SELECT * FROM clocks WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const readings = (c) => all('SELECT date, seconds FROM readings WHERE clock=? ORDER BY date', c.id)
  const send = (b) => tx(() => { must(KINDS.includes(b.kind), 'What kind of clock?'); must(SERVICES.includes(b.service), 'What does it need?'); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email); run('INSERT INTO clocks(id,token,ticket,name,email,phone,kind,service,story,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, `LX-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.kind, b.service, str(b.story, 'Describe the clock', 800), now().getTime()); notify(mail, `LX-${seq}: we have your details`, `/?clock=${token}`); emit('clock.sent', { kind: b.kind }); return { token } })
  const move = (cid, b, user) => tx(() => {
    const c = clockRow(cid); must(!['collected', 'declined'].includes(c.state), 'Closed', 409)
    if (b.what === 'receive') { must(c.state === 'sent', 'Already here', 409); run("UPDATE clocks SET state='inspecting', received=?, condition_=? WHERE id=?", today(), str(b.condition, 'Condition on arrival, with any marks', 600), c.id); notify(c.email, `${c.ticket}: safely received`, 'We will inspect it and send an estimate.') }
    else if (b.what === 'estimate') { must(['inspecting', 'estimate'].includes(c.state), 'Inspect it first', 409); run("UPDATE clocks SET state='estimate', estimate=?, work=? WHERE id=?", int(b.amount, 'Estimate', 100, 1e7), str(b.work, 'What needs doing', 800), c.id); notify(c.email, 'Your estimate', 'Say yes or no on your page.') }
    else if (b.what === 'test') { must(c.state === 'bench', 'Not on the bench', 409); must(!NO_TEST.includes(c.service), 'This job needs no timekeeping test', 409); run("UPDATE clocks SET state='testing', test_start=? WHERE id=?", today(), c.id); run('DELETE FROM readings WHERE clock=?', c.id); run('INSERT INTO readings VALUES(?,?,0)', c.id, today()); notify(c.email, 'On test', `A fortnight on the bench from today.`) }
    else if (b.what === 'reading') { must(c.state === 'testing', 'Not on test', 409); run('INSERT INTO readings VALUES(?,?,?) ON CONFLICT(clock,date) DO UPDATE SET seconds=excluded.seconds', c.id, today(), int(b.seconds, 'Seconds fast (or minus for slow)', -3600, 3600)) }
    else if (b.what === 'regulate') { must(c.state === 'testing', 'Not on test', 409); run("UPDATE clocks SET state='bench', test_start=NULL WHERE id=?", c.id) }
    else if (b.what === 'ready') { if (NO_TEST.includes(c.service)) must(c.state === 'bench', 'Not on the bench', 409); else { must(c.state === 'testing', 'It needs the fortnight test', 409); const v = verdict(readings(c)); must(v && v.days >= TEST_DAYS, `The test runs ${TEST_DAYS} days`, 409); must(Math.abs(v.perDay) <= TOLERANCE, `Gaining or losing ${Math.abs(v.perDay)}s a day; regulate and test again`, 409) } run("UPDATE clocks SET state='ready' WHERE id=?", c.id); notify(c.email, `${c.ticket} is ready`, 'Come when it suits you.') }
    else { must(b.what === 'collected' && ['ready', 'return'].includes(c.state), 'Not ready to go', 409); if (c.state === 'ready') { must(c.paid, 'Take payment first', 409); run("UPDATE clocks SET state='collected', collected=? WHERE id=?", today(), c.id) } else run("UPDATE clocks SET state='declined', collected=? WHERE id=?", today(), c.id) }
    audit(user.name, `${b.what} ${c.ticket}`)
  })
  const own = (token) => { const c = get('SELECT * FROM clocks WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => { const r = readings(c); return { workshop: setting('workshop'), phone: setting('phone'), currency: setting('currency'), ticket: c.ticket, kind: c.kind, service: c.service, state: c.state, received: c.received, condition: c.condition_, estimate: c.estimate, work: c.work, paid: !!c.paid, readings: r, verdict: verdict(r), testDays: TEST_DAYS, guarantee: c.state === 'collected' ? addDays(c.collected, GUARANTEE) : null } }
  const answer = (c, b) => tx(() => { must(c.state === 'estimate', 'Nothing to answer', 409); must(['yes', 'no'].includes(b.answer), 'Yes or no'); run('UPDATE clocks SET state=? WHERE id=?', b.answer === 'yes' ? 'bench' : 'return', c.id); emit('estimate.answered', { ticket: c.ticket, answer: b.answer }) })

  route('GET', '/api/public/workshop', 'anyone', () => ({ workshop: setting('workshop'), phone: setting('phone'), services: SERVICES, kinds: KINDS }))
  route('POST', '/api/public/clocks', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return send(body) })
  route('GET', '/api/public/clock/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/clock/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); answer(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), testDays: TEST_DAYS, clocks: all("SELECT * FROM clocks ORDER BY state IN ('collected','declined'), at").map(({ token, ...c }) => { const r = readings(c); return { ...c, readings: r, verdict: verdict(r), needsTest: !NO_TEST.includes(c.service), unread: c.state === 'testing' && !r.some((x) => x.date === today()) } }) }))
  route('POST', '/api/clocks/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/clocks/:id/paid', 'staff', ({ params }) => { must(run("UPDATE clocks SET paid=1 WHERE id=? AND paid=0 AND state='ready'", params.id).changes, 'Nothing to take', 409) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'bench_status', description: 'How many clocks are at each stage. No customer details.', inputSchema: object({}), run: () => Object.fromEntries(all('SELECT state, COUNT(*) n FROM clocks GROUP BY state').map((r) => [r.state, r.n])) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Loxley Clock Repair is running: http://localhost:${await build().listen()}`)
