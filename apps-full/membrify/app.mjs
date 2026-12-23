// Membrify: memberships. Plans, renewals that extend from the right date, a
// grace period before lapsing, freezes, a membership card and door check-ins.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, name TEXT NOT NULL, months INTEGER NOT NULL, price INTEGER NOT NULL, trial INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, plan_id TEXT NOT NULL REFERENCES plans(id), joined TEXT NOT NULL, until TEXT NOT NULL, trial INTEGER NOT NULL DEFAULT 0, frozen_from TEXT, cancelled TEXT, reminded TEXT);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, member INTEGER NOT NULL REFERENCES members(n), amount INTEGER NOT NULL, date TEXT NOT NULL, covers_to TEXT NOT NULL, method TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, member INTEGER NOT NULL REFERENCES members(n), date TEXT NOT NULL, at INTEGER NOT NULL);
`
export const addMonths = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10) }
const between = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5)

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'membrify', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3033), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { club: 'Northbank Climbing', currency: 'USD', grace: '14' })
      if (process.env.SAMPLE !== 'off') for (const p of [['p1', 'Monthly', 1, 4500, 1], ['p2', 'Quarterly', 3, 12000, 0], ['p3', 'Annual', 12, 42000, 0]]) run('INSERT OR IGNORE INTO plans VALUES(?,?,?,?,?)', ...p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'grace'] })
  const today = () => isoDay(now())

  const plan = (pid) => { const p = get('SELECT * FROM plans WHERE id=?', String(pid)); must(p, 'Choose a plan'); return p }
  const member = (n) => { const m = get('SELECT m.*, p.name plan, p.price, p.months FROM members m JOIN plans p ON p.id=m.plan_id WHERE n=?', Number(n)); must(m, 'Member not found', 404); return m }
  const state = (m) => m.cancelled ? 'cancelled' : m.frozen_from ? 'frozen' : m.until >= today() ? (m.trial ? 'trial' : between(today(), m.until) <= 7 ? 'due soon' : 'active') : between(m.until, today()) <= Number(setting('grace')) ? 'lapsing' : 'lapsed'
  const shape = (m) => ({ ...m, state: state(m), visits30: get('SELECT COUNT(*) n FROM visits WHERE member=? AND date>?', m.n, addDays(today(), -30)).n, lastVisit: get('SELECT MAX(date) d FROM visits WHERE member=?', m.n).d })
  const members = () => all('SELECT n FROM members ORDER BY name').map((x) => { const { token, ...m } = shape(member(x.n)); return m })

  function join_(b) {
    return tx(() => {
      const p = plan(b.planId)
      const to = email(b.email)
      must(!get('SELECT 1 FROM members WHERE email=?', to), 'That address already has a membership', 409)
      const trial = b.trial && p.trial ? 1 : 0
      // A trial is a week; a paid plan starts unpaid until money is taken.
      const until = trial ? addDays(today(), 7) : addDays(today(), -1)
      const r = run('INSERT INTO members(token,code,name,email,plan_id,joined,until,trial) VALUES(?,?,?,?,?,?,?,?)', id() + id(), id().slice(0, 8).toUpperCase(), str(b.name, 'Name', 120), to, p.id, today(), until, trial)
      emit('member.joined', { plan: p.name, trial: !!trial })
      return { number: Number(r.lastInsertRowid) }
    })
  }
  // Paying early or within the grace period carries on from the old date, so no days are lost or given away.
  const pay = (n, b, user) => tx(() => {
    const m = member(n)
    must(!m.frozen_from, 'Unfreeze the membership first', 409)
    must(['cash', 'card', 'bank'].includes(b.method), 'Choose how it was paid')
    const p = plan(b.planId ?? m.plan_id)
    const s = state(m)
    const from = ['active', 'due soon', 'lapsing'].includes(s) ? m.until : addDays(today(), -1)
    const until = addMonths(addDays(from, 1), p.months)
    const end = addDays(until, -1)
    run('UPDATE members SET until=?, plan_id=?, trial=0, cancelled=NULL, reminded=NULL WHERE n=?', end, p.id, m.n)
    run('INSERT INTO payments VALUES(?,?,?,?,?,?)', id(), m.n, p.price, today(), end, b.method)
    notify(m.email, `Membership paid to ${end}`, `Your card: /?card=${m.token}`)
    audit(user.name, `payment from member ${m.n}`)
    emit('member.renewed', { until: end })
    return { until: end, amount: p.price }
  })
  // Freezing stops the clock: the frozen days are added back.
  const freeze = (n, on, user) => tx(() => {
    const m = member(n)
    if (on) { must(['active', 'due soon'].includes(state(m)), 'Only a paid-up membership can be frozen', 409); run('UPDATE members SET frozen_from=? WHERE n=?', today(), m.n) }
    else { must(m.frozen_from, 'Not frozen', 409); run('UPDATE members SET until=?, frozen_from=NULL WHERE n=?', addDays(m.until, between(m.frozen_from, today())), m.n) }
    audit(user.name, `${on ? 'froze' : 'unfroze'} member ${m.n}`)
  })
  const checkin = (code) => tx(() => {
    const x = get('SELECT n FROM members WHERE code=?', String(code).trim().toUpperCase())
    must(x, 'No member has that code', 404)
    const m = member(x.n), s = state(m)
    const allowed = ['trial', 'active', 'due soon', 'lapsing'].includes(s)
    if (allowed && !get('SELECT 1 FROM visits WHERE member=? AND date=?', m.n, today())) run('INSERT INTO visits VALUES(?,?,?,?)', id(), m.n, today(), now().getTime())
    return { name: m.name, state: s, allowed, until: m.until }
  })
  const remind = (user) => {
    let count = 0
    for (const x of all('SELECT n FROM members')) {
      const m = member(x.n)
      if (!['due soon', 'lapsing'].includes(state(m)) || m.reminded === m.until) continue
      notify(m.email, `Your ${setting('club')} membership`, m.until >= today() ? `It runs out on ${m.until}.` : `It ran out on ${m.until}; renew to keep your place.`)
      run('UPDATE members SET reminded=? WHERE n=?', m.until, m.n)
      count++
    }
    audit(user.name, `sent ${count} renewal reminders`)
    return { count }
  }
  const report = () => {
    const rows = members()
    const n = (...s) => rows.filter((m) => s.includes(m.state)).length
    return { active: n('active', 'due soon'), trial: n('trial'), lapsing: n('lapsing'), lapsed: n('lapsed'), monthly: rows.filter((m) => ['active', 'due soon'].includes(m.state)).reduce((s, m) => s + Math.round(m.price / m.months), 0),
      months: all('SELECT substr(date,1,7) name, SUM(amount) value FROM payments GROUP BY name ORDER BY name DESC LIMIT 6').reverse(), quiet: rows.filter((m) => ['active', 'due soon'].includes(m.state) && !m.visits30 && between(m.joined, today()) > 30).map((m) => ({ name: m.name, lastVisit: m.lastVisit })) }
  }

  route('GET', '/api/members', 'staff', members)
  route('GET', '/api/members/:n', 'staff', ({ params }) => ({ ...shape(member(params.n)), payments: all('SELECT amount, date, covers_to, method FROM payments WHERE member=? ORDER BY date DESC', Number(params.n)) }))
  route('POST', '/api/members', 'staff', ({ body }) => join_(body))
  route('POST', '/api/members/:n/pay', 'staff', ({ params, body, user }) => pay(params.n, body, user))
  route('POST', '/api/members/:n/freeze', 'staff', ({ params, body, user }) => freeze(params.n, !!body.on, user))
  route('POST', '/api/members/:n/cancel', 'owner', ({ params, user }) => { const m = member(params.n); run('UPDATE members SET cancelled=?, frozen_from=NULL WHERE n=?', today(), m.n); audit(user.name, `cancelled member ${m.n}`) })
  route('POST', '/api/checkin', 'staff', ({ body }) => checkin(str(body.code, 'Code', 40)))
  route('GET', '/api/plans', 'staff', () => all('SELECT * FROM plans ORDER BY months'))
  route('POST', '/api/plans', 'owner', ({ body }) => { run('INSERT INTO plans VALUES(?,?,?,?,?)', id(), str(body.name, 'Name', 60), int(body.months, 'Months', 1, 36), int(body.price, 'Price', 0, 1e9), body.trial && body.trial !== 'false' ? 1 : 0) })
  route('POST', '/api/reminders', 'owner', ({ user }) => remind(user))
  route('GET', '/api/report', 'owner', report)
  route('GET', '/api/public/plans', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), plans: all('SELECT id, name, months, price, trial FROM plans ORDER BY months') }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 6); const { number } = join_(body); const m = member(number); notify(m.email, `Welcome to ${setting('club')}`, `Your card: /?card=${m.token}`); return { ok: true } })
  route('GET', '/api/public/card/:token', 'anyone', ({ params }) => { const x = get('SELECT n FROM members WHERE token=?', params.token); must(x, 'That link does not work', 404); const m = shape(member(x.n)); return { club: setting('club'), name: m.name, code: m.code, plan: m.plan, state: m.state, until: m.until, joined: m.joined, visits30: m.visits30 } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'members', description: 'Members with state and visits in the last 30 days', inputSchema: object({}), run: () => members().map(({ code, ...m }) => m) },
    { name: 'membership_report', description: 'Counts, monthly value and members who stopped coming', inputSchema: object({}), run: () => report() },
    { name: 'add_member', description: 'Sign someone up to a plan', inputSchema: object({ name: s, email: s, planId: s, trial: { type: 'boolean' } }, ['name', 'email', 'planId']), run: (a) => join_(a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Membrify is running: http://localhost:${await build().listen()}`)
