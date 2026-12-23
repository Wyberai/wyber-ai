// Retainerly: agency retainers. Monthly hours with limited rollover, work logged
// against them, overage billed, and a read-only usage page for each client.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS retainers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, client TEXT NOT NULL, fee INTEGER NOT NULL, hours INTEGER NOT NULL, over_rate INTEGER NOT NULL, rollover INTEGER NOT NULL DEFAULT 0, start TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0, lead_id TEXT);
CREATE TABLE IF NOT EXISTS logs(id TEXT PRIMARY KEY, retainer_id TEXT NOT NULL REFERENCES retainers(id), user_id TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, task TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS months(retainer_id TEXT NOT NULL REFERENCES retainers(id), month TEXT NOT NULL, fee INTEGER NOT NULL, over_minutes INTEGER NOT NULL, over_charge INTEGER NOT NULL, PRIMARY KEY(retainer_id, month));
`
const nextMonth = (m) => { const [y, n] = m.split('-').map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}` }

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'retainerly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3013), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => defaults(run, { agency: 'Tidal Studio', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['agency', 'currency'] })
  const today = () => isoDay(now())

  const retainer = (rid) => { const r = get('SELECT r.*, u.name lead FROM retainers r LEFT JOIN users u ON u.id=r.lead_id WHERE r.id=?', String(rid)); must(r, 'Retainer not found', 404); return r }
  const used = (rid, month) => get('SELECT COALESCE(SUM(minutes),0) n FROM logs WHERE retainer_id=? AND substr(date,1,7)=?', rid, month).n

  // Unused time carries one month only, up to the agreed share of the allowance.
  function period(r, month) {
    const base = r.hours * 60
    let carried = 0
    for (let m = r.start.slice(0, 7); m < month; m = nextMonth(m)) {
      const spent = used(r.id, m)
      // This month's own allowance is what is left after the carried time is used first.
      const fromBase = Math.max(0, spent - carried)
      carried = Math.min(Math.max(0, base - fromBase), Math.round(base * r.rollover / 100))
    }
    const spent = used(r.id, month)
    const allowance = base + carried
    const over = Math.max(0, spent - allowance)
    return { month, base, carried, allowance, spent, over, left: Math.max(0, allowance - spent), overCharge: Math.round(over / 60 * r.over_rate), percent: allowance ? Math.round(spent / allowance * 100) : 0 }
  }
  function health(r, p) {
    if (r.paused) return 'paused'
    const dayOfMonth = Number(today().slice(8))
    if (p.over) return 'over'
    // Running faster than the month itself by a wide margin.
    if (p.percent > dayOfMonth / 30 * 100 + 25) return 'burning fast'
    if (dayOfMonth > 20 && p.percent < 40) return 'under used'
    return 'on track'
  }
  const list = () => all('SELECT id FROM retainers ORDER BY client').map((x) => { const r = retainer(x.id), p = period(r, today().slice(0, 7)); return { ...r, ...p, health: health(r, p) } })

  function save(rid, body) {
    const f = [str(body.client, 'Client', 120), int(body.fee, 'Monthly fee', 0, 1e9), int(body.hours, 'Hours a month', 1, 2000), int(body.overRate, 'Overage rate', 0, 1e7), int(body.rollover ?? 0, 'Rollover percent', 0, 100), body.leadId || null]
    if (rid) { retainer(rid); run('UPDATE retainers SET client=?,fee=?,hours=?,over_rate=?,rollover=?,lead_id=?,paused=? WHERE id=?', ...f, body.paused && body.paused !== 'false' ? 1 : 0, rid); return { id: rid } }
    const nid = id()
    run('INSERT INTO retainers(client,fee,hours,over_rate,rollover,lead_id,id,token,start) VALUES(?,?,?,?,?,?,?,?,?)', ...f, nid, id() + id(), body.start ? day(body.start) : today())
    return { id: nid }
  }
  function log(body, user) {
    must(!user.viaKey, 'Time belongs to a person', 403)
    const r = retainer(body.retainerId)
    must(!r.paused, 'This retainer is paused', 409)
    const date = body.date ? day(body.date) : today()
    must(date <= today() && date >= r.start, 'The date is outside the retainer')
    must(!get('SELECT 1 FROM months WHERE retainer_id=? AND month=?', r.id, date.slice(0, 7)), 'That month has been billed', 409)
    const before = period(r, date.slice(0, 7)).percent
    run('INSERT INTO logs VALUES(?,?,?,?,?,?)', id(), r.id, user.id, date, int(body.minutes, 'Minutes', 1, 1440), str(body.task, 'What you did', 300))
    const after = period(r, date.slice(0, 7)).percent
    // Warn once, as the line is crossed.
    for (const mark of [80, 100]) if (before < mark && after >= mark) emit('retainer.threshold', { client: r.client, percent: mark })
  }
  const bill = (month, user) => tx(() => {
    must(/^\d{4}-\d{2}$/.test(month) && month < today().slice(0, 7), 'Only a finished month can be billed')
    let count = 0, total = 0
    for (const x of all('SELECT id FROM retainers WHERE substr(start,1,7)<=? AND paused=0', month)) {
      const r = retainer(x.id), p = period(r, month)
      const added = run('INSERT OR IGNORE INTO months VALUES(?,?,?,?,?)', r.id, month, r.fee, p.over, p.overCharge).changes
      if (added) { count++; total += r.fee + p.overCharge }
    }
    must(count, 'That month is already billed', 409)
    audit(user.name, `billed ${month}`)
    return { count, total }
  })
  const history = (r) => { const out = []; for (let m = r.start.slice(0, 7); m <= today().slice(0, 7); m = nextMonth(m)) out.push(period(r, m)); return out.reverse().slice(0, 12) }
  const logs = (rid) => all('SELECT l.id, l.date, l.minutes, l.task, l.user_id userId, u.name FROM logs l JOIN users u ON u.id=l.user_id WHERE l.retainer_id=? ORDER BY l.date DESC LIMIT 200', rid)

  route('GET', '/api/retainers', 'staff', list)
  route('POST', '/api/retainers', 'owner', ({ body }) => save(null, body))
  route('PATCH', '/api/retainers/:id', 'owner', ({ params, body }) => save(params.id, body))
  route('GET', '/api/retainers/:id', 'staff', ({ params }) => { const r = retainer(params.id); return { ...r, history: history(r), logs: logs(r.id) } })
  route('POST', '/api/logs', 'staff', ({ body, user }) => log(body, user))
  route('DELETE', '/api/logs/:id', 'staff', ({ params, user }) => { const l = get('SELECT * FROM logs WHERE id=?', params.id); must(l && (user.role === 'owner' || l.user_id === user.id), 'Entry not found', 404); must(!get('SELECT 1 FROM months WHERE retainer_id=? AND month=?', l.retainer_id, l.date.slice(0, 7)), 'That month has been billed', 409); run('DELETE FROM logs WHERE id=?', l.id) })
  route('POST', '/api/bill', 'owner', ({ body, user }) => bill(String(body.month), user))
  route('GET', '/api/report', 'owner', () => ({
    monthly: get('SELECT COALESCE(SUM(fee),0) n FROM retainers WHERE paused=0').n,
    bills: all('SELECT m.month, r.client, m.fee, m.over_minutes overMinutes, m.over_charge overCharge FROM months m JOIN retainers r ON r.id=m.retainer_id ORDER BY m.month DESC, r.client LIMIT 300'),
    people: all('SELECT u.name, ROUND(SUM(l.minutes)/60.0,1) value FROM logs l JOIN users u ON u.id=l.user_id WHERE l.date>=? GROUP BY u.id ORDER BY value DESC', addDays(today(), -30)),
  }))
  const hoursOnly = ({ overCharge, ...p }) => p
  // The client sees hours and tasks, never fees for others or who on the team did what.
  route('GET', '/api/public/usage/:token', 'anyone', ({ params }) => {
    const r = get('SELECT id FROM retainers WHERE token=?', params.token)
    must(r, 'That link does not match a retainer', 404)
    const full = retainer(r.id)
    return { agency: setting('agency'), client: full.client, now: hoursOnly(period(full, today().slice(0, 7))), history: history(full).map(hoursOnly), work: logs(full.id).map((l) => ({ date: l.date, minutes: l.minutes, task: l.task })) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'retainer_status', description: 'Hours used and left for every retainer this month (minutes)', inputSchema: object({}), run: () => list().map(({ token, ...r }) => r) },
    { name: 'log_time', description: 'Log minutes against a retainer', inputSchema: object({ retainerId: s, minutes: { type: 'integer' }, task: s, date: s }, ['retainerId', 'minutes', 'task']), run: (a, _, user) => { log(a, { ...user, viaKey: false }); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Retainerly is running: http://localhost:${await build().listen()}`)
