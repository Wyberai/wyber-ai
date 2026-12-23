// Onboardly: new starters. Role checklists dated from the start date, steps that
// wait for others, owners for each, and a private page for the new person.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS plan_steps(id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plans(id), title TEXT NOT NULL, team TEXT NOT NULL, offset_days INTEGER NOT NULL, after_id TEXT);
CREATE TABLE IF NOT EXISTS starters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL, start TEXT NOT NULL, buddy TEXT NOT NULL DEFAULT '', welcome TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS steps(id TEXT PRIMARY KEY, starter_id TEXT NOT NULL REFERENCES starters(id), title TEXT NOT NULL, team TEXT NOT NULL, due TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'to do', after_id TEXT, note TEXT NOT NULL DEFAULT '', done_by TEXT, done_at INTEGER);
`
// team "Starter" means the new person ticks it off themselves.
const SAMPLE = [['s1', 'Order laptop', 'IT', -10, null], ['s2', 'Set up email and accounts', 'IT', -3, 's1'], ['s3', 'Contract signed and filed', 'People', -14, null], ['s4', 'Desk and pass ready', 'Office', -1, null], ['s5', 'Send us your bank and emergency details', 'Starter', -5, null], ['s6', 'Welcome meeting', 'Manager', 0, null], ['s7', 'Read the handbook', 'Starter', 2, null], ['s8', 'Security training', 'Starter', 5, 's2'], ['s9', 'First month check-in', 'Manager', 30, null]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'onboardly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3044), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Northwind Studio' })
      if (process.env.SAMPLE === 'off') return
      run('INSERT OR IGNORE INTO plans VALUES(?,?)', 'p1', 'Office starter')
      for (const [sid, title, team, offset, after] of SAMPLE) run('INSERT OR IGNORE INTO plan_steps VALUES(?,?,?,?,?,?)', sid, 'p1', title, team, offset, after)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['company'] })
  const today = () => isoDay(now())

  const starter = (sid) => { const s = get('SELECT * FROM starters WHERE id=?', String(sid)); must(s, 'Starter not found', 404); return s }
  const stepsOf = (sid) => {
    const rows = all('SELECT * FROM steps WHERE starter_id=? ORDER BY due, rowid', sid)
    return rows.map((s) => { const before = s.after_id && rows.find((r) => r.id === s.after_id); const blockedBy = before && before.state !== 'complete' ? before.title : null; return { ...s, blockedBy, state: s.state === 'to do' && blockedBy ? 'blocked' : s.state, late: s.state !== 'complete' && s.due < today() } })
  }
  const progress = (sid) => { const s = stepsOf(sid); return { done: s.filter((x) => x.state === 'complete').length, total: s.length, late: s.filter((x) => x.late).length, blocked: s.filter((x) => x.state === 'blocked').length } }
  const list = () => all('SELECT * FROM starters ORDER BY start DESC, name').map(({ token, ...s }) => ({ ...s, ...progress(s.id), days: Math.round((new Date(s.start) - new Date(today())) / 864e5) }))
  const add = (b, user) => tx(() => {
    const plan = get('SELECT * FROM plans WHERE id=?', String(b.planId))
    must(plan, 'Choose a checklist')
    const sid = id(), token = id() + id(), start = day(b.start), to = email(b.email)
    run('INSERT INTO starters(id,token,name,email,role,start,buddy,welcome) VALUES(?,?,?,?,?,?,?,?)', sid, token, str(b.name, 'Name', 120), to, str(b.role, 'Role', 120), start, text(b.buddy, 120), text(b.welcome, 2000))
    const ids = new Map()
    for (const p of all('SELECT * FROM plan_steps WHERE plan_id=? ORDER BY rowid', plan.id)) {
      const x = id(); ids.set(p.id, x)
      run('INSERT INTO steps(id,starter_id,title,team,due,after_id) VALUES(?,?,?,?,?,?)', x, sid, p.title, p.team, addDays(start, p.offset_days), p.after_id ? ids.get(p.after_id) ?? null : null)
    }
    notify(to, `Welcome to ${setting('company')}`, `Your first days, and a few things we need: /?me=${token}`)
    audit(user.name, `added starter ${b.name}`)
    emit('starter.added', { role: b.role, start })
    return { id: sid }
  })
  const setState = (stepId, state, note, who) => tx(() => {
    const s = get('SELECT * FROM steps WHERE id=?', String(stepId))
    must(s, 'Step not found', 404)
    must(['to do', 'in progress', 'complete'].includes(state), 'Unknown state')
    const view = stepsOf(s.starter_id).find((x) => x.id === s.id)
    must(state === 'to do' || !view.blockedBy, `Waiting for "${view.blockedBy}"`, 409)
    run('UPDATE steps SET state=?, note=?, done_by=?, done_at=? WHERE id=?', state, note ?? s.note, state === 'complete' ? who : null, state === 'complete' ? now().getTime() : null, s.id)
    // Moving the start of a chain back reopens what depended on it.
    if (state !== 'complete') { const reopen = (pid) => { for (const n of all('SELECT id FROM steps WHERE after_id=?', pid)) { run("UPDATE steps SET state='to do', done_by=NULL, done_at=NULL WHERE id=?", n.id); reopen(n.id) } }; reopen(s.id) }
    else if (!get("SELECT 1 FROM steps WHERE starter_id=? AND state<>'complete'", s.starter_id)) emit('onboarding.complete', { starter: starter(s.starter_id).name })
  })
  const move = (sid, date, user) => tx(() => {
    const s = starter(sid), start = day(date)
    const shift = Math.round((new Date(start) - new Date(s.start)) / 864e5)
    run('UPDATE starters SET start=? WHERE id=?', start, s.id)
    for (const x of all("SELECT id, due FROM steps WHERE starter_id=? AND state<>'complete'", s.id)) run('UPDATE steps SET due=? WHERE id=?', addDays(x.due, shift), x.id)
    audit(user.name, `moved ${s.name} to ${start}`)
  })
  const openWork = () => all("SELECT s.id FROM starters s ORDER BY s.start").flatMap((x) => { const s = starter(x.id); return stepsOf(s.id).filter((t) => t.state !== 'complete' && t.team !== 'Starter').map((t) => ({ ...t, starter: s.name })) }).sort((a, b) => a.due.localeCompare(b.due))
  const plans = () => all('SELECT * FROM plans ORDER BY name').map((p) => ({ ...p, steps: all('SELECT id, title, team, offset_days, after_id FROM plan_steps WHERE plan_id=? ORDER BY offset_days, rowid', p.id) }))

  route('GET', '/api/starters', 'staff', list)
  route('GET', '/api/starters/:id', 'staff', ({ params }) => { const s = starter(params.id); return { ...s, steps: stepsOf(s.id) } })
  route('POST', '/api/starters', 'owner', ({ body, user }) => add(body, user))
  route('POST', '/api/starters/:id/start', 'owner', ({ params, body, user }) => move(params.id, body.date, user))
  route('POST', '/api/starters/:id/steps', 'staff', ({ params, body }) => { const s = starter(params.id); run('INSERT INTO steps(id,starter_id,title,team,due) VALUES(?,?,?,?,?)', id(), s.id, str(body.title, 'Step', 160), str(body.team, 'Team', 40), day(body.due)) })
  route('POST', '/api/steps/:id', 'staff', ({ params, body, user }) => setState(params.id, body.state, body.note != null ? text(body.note, 500) : undefined, user.name))
  route('GET', '/api/work', 'staff', openWork)
  route('GET', '/api/plans', 'staff', plans)
  route('POST', '/api/plans', 'owner', ({ body }) => { const pid = id(); run('INSERT INTO plans VALUES(?,?)', pid, str(body.name, 'Name', 100)); return { id: pid } })
  route('POST', '/api/plans/:id/steps', 'owner', ({ params, body }) => { must(get('SELECT 1 FROM plans WHERE id=?', params.id), 'Checklist not found', 404); const after = body.afterId || null; must(!after || get('SELECT 1 FROM plan_steps WHERE id=? AND plan_id=?', after, params.id), 'The earlier step is not on this list'); run('INSERT INTO plan_steps VALUES(?,?,?,?,?,?)', id(), params.id, str(body.title, 'Step', 160), str(body.team, 'Team', 40), int(body.offset, 'Days from start', -90, 365), after) })

  const byToken = (t) => { const s = get('SELECT * FROM starters WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const mine = (s) => ({ company: setting('company'), name: s.name, role: s.role, start: s.start, buddy: s.buddy, welcome: s.welcome, steps: stepsOf(s.id).filter((x) => x.team === 'Starter').map(({ id: sid, title, due, state, blockedBy }) => ({ id: sid, title, due, state, blockedBy })), ...progress(s.id) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body }) => { const s = byToken(params.token); const x = get("SELECT id FROM steps WHERE id=? AND starter_id=? AND team='Starter'", String(body.step), s.id); must(x, 'Step not found', 404); setState(x.id, body.done ? 'complete' : 'to do', undefined, s.name); return mine(s) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'starters', description: 'New starters with progress, late and blocked counts', inputSchema: object({}), run: () => list() },
    { name: 'open_steps', description: 'Staff steps still to do across all starters', inputSchema: object({}), run: () => openWork() },
    { name: 'set_step', description: 'Set a step to "to do", "in progress" or "complete"', inputSchema: object({ stepId: s, state: s }, ['stepId', 'state']), run: (a, _c, user) => { setState(a.stepId, a.state, undefined, user.name); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Onboardly is running: http://localhost:${await build().listen()}`)
