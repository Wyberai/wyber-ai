// Splitshift: sharing tips. Cash and card counted, hours and role points, an
// exact split to the cent, each person agreeing their share, then paid and locked.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS staff(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS roles(name TEXT PRIMARY KEY, points INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pools(id TEXT PRIMARY KEY, date TEXT NOT NULL, label TEXT NOT NULL, cash INTEGER NOT NULL DEFAULT 0, card INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'open', counted_by TEXT, UNIQUE(date, label));
CREATE TABLE IF NOT EXISTS shares(pool_id TEXT NOT NULL REFERENCES pools(id), staff_id TEXT NOT NULL REFERENCES staff(id), minutes INTEGER NOT NULL, points INTEGER NOT NULL, amount INTEGER NOT NULL DEFAULT 0, agreed INTEGER, query TEXT NOT NULL DEFAULT '', PRIMARY KEY(pool_id, staff_id));
`
// Largest remainder: every cent is given out and nobody differs by more than one.
export function split(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0)
  const exact = weights.map((w) => (sum ? total * w / sum : 0))
  const out = exact.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  for (const i of exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1])) if (sum && left-- > 0) out[i]++
  return out
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'splitshift', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3060), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { venue: 'The Copper Pan', currency: 'USD' })
      if (process.env.SAMPLE !== 'off') for (const r of [['Server', 10], ['Bartender', 10], ['Kitchen', 8], ['Runner', 6]]) run('INSERT OR IGNORE INTO roles VALUES(?,?)', ...r)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['venue', 'currency'] })
  const today = () => isoDay(now())

  const pool = (p) => { const x = get('SELECT * FROM pools WHERE id=?', String(p)); must(x, 'Pool not found', 404); return x }
  const open = (p) => { const x = pool(p); must(x.stage !== 'paid', 'This pool has been paid and is locked', 409); return x }
  const shares = (pid) => all('SELECT s.*, x.name, x.role FROM shares s JOIN staff x ON x.id=s.staff_id WHERE pool_id=? ORDER BY x.name', pid)
  const recompute = (pid) => {
    const p = pool(pid), rows = shares(pid)
    const amounts = split(p.cash + p.card, rows.map((r) => r.minutes * r.points))
    rows.forEach((r, i) => run('UPDATE shares SET amount=?, agreed=NULL WHERE pool_id=? AND staff_id=?', amounts[i], pid, r.staff_id))
    run("UPDATE pools SET stage=CASE WHEN cash+card>0 AND EXISTS(SELECT 1 FROM shares WHERE pool_id=?) THEN 'counted' ELSE 'open' END WHERE id=?", pid, pid)
  }
  const count = (pid, b, user) => tx(() => { const p = open(pid); run('UPDATE pools SET cash=?, card=?, counted_by=? WHERE id=?', int(b.cash, 'Cash', 0, 1e9), int(b.card, 'Card', 0, 1e9), user.name, p.id); audit(user.name, `counted ${p.label} ${p.date}`); recompute(p.id) })
  const work = (pid, b) => tx(() => {
    const p = open(pid)
    const s = get('SELECT * FROM staff WHERE id=? AND active=1', String(b.staffId))
    must(s, 'Person not found', 404)
    const minutes = Math.round(Number(b.hours) * 60)
    must(Number.isFinite(minutes) && minutes >= 0 && minutes <= 960, 'Hours between 0 and 16')
    const points = get('SELECT points FROM roles WHERE name=?', s.role).points
    if (!minutes) run('DELETE FROM shares WHERE pool_id=? AND staff_id=?', p.id, s.id)
    else run("INSERT INTO shares(pool_id,staff_id,minutes,points) VALUES(?,?,?,?) ON CONFLICT(pool_id,staff_id) DO UPDATE SET minutes=excluded.minutes, query=''", p.id, s.id, minutes, points)
    recompute(p.id)
  })
  const settle = (pid) => { const p = pool(pid); if (p.stage === 'counted' && !get('SELECT 1 FROM shares WHERE pool_id=? AND agreed IS NULL', p.id)) run("UPDATE pools SET stage='agreed' WHERE id=?", p.id) }
  const respond = (pid, sid, b) => tx(() => {
    const p = open(pid)
    must(['counted', 'agreed'].includes(p.stage), 'Not counted yet', 409)
    const row = get('SELECT * FROM shares WHERE pool_id=? AND staff_id=?', p.id, sid)
    must(row, 'You are not in this pool', 404)
    if (b.agree) run("UPDATE shares SET agreed=?, query='' WHERE pool_id=? AND staff_id=?", now().getTime(), p.id, sid)
    else { run('UPDATE shares SET agreed=NULL, query=? WHERE pool_id=? AND staff_id=?', str(b.query, 'What looks wrong?', 500), p.id, sid); run("UPDATE pools SET stage='counted' WHERE id=?", p.id) }
    settle(p.id)
  })
  // Paying without everyone's agreement needs a written reason.
  const payOut = (pid, reason, user) => tx(() => {
    const p = open(pid)
    must(['counted', 'agreed'].includes(p.stage), 'Count it first', 409)
    const why = text(reason, 500)
    if (p.stage !== 'agreed') must(why, `${shares(p.id).filter((s) => !s.agreed).length} have not agreed: give a reason to pay anyway`, 409)
    run("UPDATE pools SET stage='paid' WHERE id=?", p.id)
    audit(user.name, `paid ${p.label} ${p.date}${why ? ': ' + why : ''}`)
    emit('tips.paid', { date: p.date, total: p.cash + p.card })
  })
  const view = (p) => ({ ...p, total: p.cash + p.card, shares: shares(p.id) })
  const pools = () => all('SELECT * FROM pools ORDER BY date DESC, label LIMIT 60').map(view)
  const totals = (from, to) => all("SELECT x.name, x.role, SUM(s.amount) amount, SUM(s.minutes) minutes FROM shares s JOIN pools p ON p.id=s.pool_id JOIN staff x ON x.id=s.staff_id WHERE p.stage='paid' AND p.date BETWEEN ? AND ? GROUP BY x.id ORDER BY amount DESC", from, to)

  route('GET', '/api/pools', 'staff', () => ({ today: today(), pools: pools(), staff: all('SELECT id, name, role FROM staff WHERE active=1 ORDER BY name') }))
  route('POST', '/api/pools', 'staff', ({ body }) => { const d = day(body.date), label = str(body.label, 'Shift', 40); must(d <= today(), 'That shift has not happened'); must(!get('SELECT 1 FROM pools WHERE date=? AND label=?', d, label), 'That pool exists', 409); const pid = id(); run('INSERT INTO pools(id,date,label) VALUES(?,?,?)', pid, d, label); return { id: pid } })
  route('POST', '/api/pools/:id/count', 'staff', ({ params, body, user }) => count(params.id, body, user))
  route('POST', '/api/pools/:id/hours', 'staff', ({ params, body }) => work(params.id, body))
  route('POST', '/api/pools/:id/pay', 'owner', ({ params, body, user }) => payOut(params.id, body.reason, user))
  route('GET', '/api/team', 'staff', () => ({ roles: all('SELECT * FROM roles ORDER BY points DESC'), staff: all('SELECT * FROM staff ORDER BY name') }))
  route('POST', '/api/team', 'owner', ({ body }) => { must(get('SELECT 1 FROM roles WHERE name=?', String(body.role)), 'Choose a role'); run('INSERT INTO staff(id,token,name,role) VALUES(?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), body.role) })
  route('POST', '/api/team/:id', 'owner', ({ params, body }) => { const r = run('UPDATE staff SET active=? WHERE id=?', body.active ? 1 : 0, params.id); must(r.changes, 'Person not found', 404) })
  route('POST', '/api/roles', 'owner', ({ body }) => { run('INSERT INTO roles VALUES(?,?) ON CONFLICT(name) DO UPDATE SET points=excluded.points', str(body.name, 'Role', 40), int(body.points, 'Points', 1, 100)) })
  route('GET', '/api/totals', 'owner', ({ query }) => totals(day(query.from || today().slice(0, 8) + '01'), day(query.to || today())))

  const byToken = (t) => { const s = get('SELECT * FROM staff WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const mine = (s) => ({ venue: setting('venue'), currency: setting('currency'), name: s.name, pools: pools().filter((p) => p.stage !== 'open' && p.shares.some((x) => x.staff_id === s.id)).slice(0, 20).map((p) => { const me = p.shares.find((x) => x.staff_id === s.id); const weight = p.shares.reduce((n, x) => n + x.minutes * x.points, 0); return { id: p.id, date: p.date, label: p.label, total: p.total, people: p.shares.length, stage: p.stage, hours: me.minutes / 60, points: me.points, percent: Math.round(me.minutes * me.points / weight * 1000) / 10, amount: me.amount, agreed: !!me.agreed, query: me.query } }) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 60); const s = byToken(params.token); respond(body.pool, s.id, body); return mine(s) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'pools', description: 'Recent tip pools with each share (cents) and agreement', inputSchema: object({}), run: () => pools() },
    { name: 'totals', description: 'Paid tips per person between two dates', inputSchema: object({ from: s, to: s }, ['from', 'to']), run: (a) => totals(day(a.from), day(a.to)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Splitshift is running: http://localhost:${await build().listen()}`)
