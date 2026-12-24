// Crewcall: booking freelancers. Jobs with roles to fill, availability, pencils
// in first, second order, confirmed holds that block clashes, call sheets, costs.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS crew(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, trade TEXT NOT NULL, rate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS away(crew_id TEXT NOT NULL REFERENCES crew(id), date TEXT NOT NULL, PRIMARY KEY(crew_id, date));
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, title TEXT NOT NULL, client TEXT NOT NULL, location TEXT NOT NULL, start TEXT NOT NULL, days INTEGER NOT NULL, call_time TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', budget INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), trade TEXT NOT NULL, rate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, role_id TEXT NOT NULL REFERENCES roles(id), crew_id TEXT NOT NULL REFERENCES crew(id), state TEXT NOT NULL DEFAULT 'pencilled', rate INTEGER NOT NULL, at INTEGER NOT NULL, UNIQUE(role_id, crew_id));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'crewcall', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3054), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Lantern Productions', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const job = (j) => { const x = get('SELECT * FROM jobs WHERE id=?', String(j)); must(x, 'Job not found', 404); return x }
  const person = (c) => { const x = get('SELECT * FROM crew WHERE id=?', String(c)); must(x, 'Person not found', 404); return x }
  const dates = (j) => Array.from({ length: j.days }, (_, i) => addDays(j.start, i))
  const holdFull = (h) => { const x = get('SELECT h.*, r.job_id, r.trade FROM holds h JOIN roles r ON r.id=h.role_id WHERE h.id=?', String(h)); must(x, 'Hold not found', 404); return x }
  // Why someone cannot take a job: away, or already confirmed elsewhere those days.
  const clash = (cid, j) => {
    const mine = new Set(dates(j))
    const off = all('SELECT date FROM away WHERE crew_id=?', cid).find((a) => mine.has(a.date))
    if (off) return `away on ${off.date}`
    const other = all("SELECT j.* FROM holds h JOIN roles r ON r.id=h.role_id JOIN jobs j ON j.id=r.job_id WHERE h.crew_id=? AND h.state='confirmed' AND j.id<>?", cid, j.id).find((o) => dates(o).some((d) => mine.has(d)))
    return other ? `confirmed on ${other.title}` : null
  }
  const rolesOf = (j) => all('SELECT * FROM roles WHERE job_id=? ORDER BY rowid', j.id).map((r) => ({ ...r, holds: all('SELECT h.id, h.state, h.rate, h.crew_id, c.name FROM holds h JOIN crew c ON c.id=h.crew_id WHERE role_id=? ORDER BY h.at, h.rowid', r.id).map((h) => ({ ...h, warning: h.state === 'confirmed' ? null : clash(h.crew_id, j) })) }))
  const shape = (j) => { const r = rolesOf(j); const booked = r.map((x) => x.holds.find((h) => h.state === 'confirmed')).filter(Boolean); const cost = booked.reduce((n, h) => n + h.rate * j.days, 0); return { ...j, end: dates(j).at(-1), roles: r.length, filled: booked.length, cost, over: j.budget > 0 && cost > j.budget } }
  const jobs = () => all('SELECT * FROM jobs WHERE start>=? ORDER BY start', addDays(today(), -30)).map(shape)

  const pencil = (roleId, cid) => tx(() => {
    const r = get('SELECT * FROM roles WHERE id=?', String(roleId))
    must(r, 'Role not found', 404)
    const j = job(r.job_id), c = person(cid)
    must(!get("SELECT 1 FROM holds WHERE role_id=? AND state='confirmed'", r.id), 'That role is already filled', 409)
    must(!get('SELECT 1 FROM holds WHERE role_id=? AND crew_id=?', r.id, c.id), 'Already asked for this role', 409)
    const why = clash(c.id, j)
    must(!why, `${c.name} is ${why}`, 409)
    run('INSERT INTO holds(id,role_id,crew_id,rate,at) VALUES(?,?,?,?,?)', id(), r.id, c.id, Math.max(r.rate, c.rate), now().getTime())
    notify(c.email, `Pencil: ${j.title}, ${j.start}`, `Can you do it? /?me=${c.token}`)
  })
  const setState = (holdId, state, by) => tx(() => {
    const h = holdFull(holdId), j = job(h.job_id), c = person(h.crew_id)
    must(j.start >= today(), 'That job has started', 409)
    if (state === 'offered') { must(h.state === 'pencilled', 'Already answered', 409); notify(c.email, `Offer: ${j.title}`, `Please answer: /?me=${c.token}`) }
    else if (state === 'accepted') must(['pencilled', 'offered'].includes(h.state), 'Nothing to accept', 409)
    else if (state === 'declined') must(h.state !== 'confirmed' || by !== 'crew', 'Ring us: this booking is confirmed', 409)
    else {
      must(state === 'confirmed', 'Unknown state')
      must(['offered', 'accepted', 'pencilled'].includes(h.state), 'They have declined or were released', 409)
      const why = clash(c.id, j)
      must(!why, `${c.name} is ${why}`, 409)
      must(!get("SELECT 1 FROM holds WHERE role_id=? AND state='confirmed'", h.role_id), 'That role is already filled', 409)
      // Everyone else holding the role is let go, and told.
      for (const o of all("SELECT h.id, c.email FROM holds h JOIN crew c ON c.id=h.crew_id WHERE role_id=? AND h.id<>? AND h.state<>'declined'", h.role_id, h.id)) { run("UPDATE holds SET state='released' WHERE id=?", o.id); notify(o.email, `Released: ${j.title}`, 'The role has been filled. Thank you.') }
      notify(c.email, `Confirmed: ${j.title}`, `Call sheet: /?me=${c.token}`)
      emit('booking.confirmed', { job: j.title, trade: h.trade, name: c.name })
    }
    run('UPDATE holds SET state=? WHERE id=?', state, h.id)
    audit(by === 'crew' ? c.name : by, `${c.name} ${state} for ${j.title}`)
  })
  const full = (jid) => { const j = job(jid); return { ...shape(j), items: rolesOf(j), suggestions: all('SELECT * FROM crew ORDER BY rate, name').filter((c) => !clash(c.id, j)).map(({ id: cid, name, trade, rate }) => ({ id: cid, name, trade, rate })) } }

  route('GET', '/api/jobs', 'staff', jobs)
  route('GET', '/api/jobs/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/jobs', 'staff', ({ body }) => { const start = day(body.start); must(start >= today(), 'Choose a date from today'); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(body.callTime ?? ''), 'Call time as HH:MM'); const jid = id(); run('INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?)', jid, str(body.title, 'Job', 160), str(body.client, 'Client', 120), str(body.location, 'Location', 200), start, int(body.days, 'Days', 1, 60), body.callTime, text(body.notes, 2000), int(body.budget ?? 0, 'Crew budget', 0, 1e11)); return { id: jid } })
  route('POST', '/api/jobs/:id/roles', 'staff', ({ params, body }) => { const j = job(params.id); run('INSERT INTO roles VALUES(?,?,?,?)', id(), j.id, str(body.trade, 'Role', 80), int(body.rate, 'Day rate', 0, 1e9)) })
  route('POST', '/api/roles/:id/pencil', 'staff', ({ params, body }) => pencil(params.id, body.crewId))
  route('POST', '/api/holds/:id', 'staff', ({ params, body, user }) => setState(params.id, body.state, user.name))
  route('GET', '/api/crew', 'staff', () => all('SELECT * FROM crew ORDER BY trade, name'))
  route('POST', '/api/crew', 'staff', ({ body }) => { run('INSERT INTO crew VALUES(?,?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 120), email(body.email), str(body.trade, 'Trade', 80), int(body.rate, 'Day rate', 0, 1e9)) })

  const byToken = (t) => { const c = get('SELECT * FROM crew WHERE token=?', t); must(c, 'That link does not work', 404); return c }
  const mine = (c) => ({ company: setting('company'), currency: setting('currency'), name: c.name, away: all('SELECT date FROM away WHERE crew_id=? AND date>=? ORDER BY date', c.id, today()).map((a) => a.date),
    holds: all("SELECT h.id, h.state, h.rate, r.trade, r.job_id FROM holds h JOIN roles r ON r.id=h.role_id JOIN jobs j ON j.id=r.job_id WHERE h.crew_id=? AND j.start>=? AND h.state<>'released' ORDER BY j.start", c.id, today()).map((h) => { const j = job(h.job_id); const on = h.state === 'confirmed'; return { id: h.id, state: h.state, rate: h.rate, trade: h.trade, title: j.title, start: j.start, days: j.days, location: on ? j.location : null, callTime: on ? j.call_time : null, notes: on ? j.notes : null, with: on ? all("SELECT c.name, r.trade FROM holds x JOIN roles r ON r.id=x.role_id JOIN crew c ON c.id=x.crew_id WHERE r.job_id=? AND x.state='confirmed'", j.id) : null } }) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 60); const c = byToken(params.token)
    if (body.away) { const d = day(body.away); must(d >= today(), 'That date has passed'); run(body.remove ? 'DELETE FROM away WHERE crew_id=? AND date=?' : 'INSERT OR IGNORE INTO away VALUES(?,?)', c.id, d) }
    else { must(['accepted', 'declined'].includes(body.state), 'Yes or no'); must(holdFull(body.hold).crew_id === c.id, 'Hold not found', 404); setState(body.hold, body.state, 'crew') }
    return mine(c) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'jobs', description: 'Upcoming jobs with roles filled and crew cost (cents)', inputSchema: object({}), run: () => jobs() },
    { name: 'job', description: 'One job with roles, holds and who is free', inputSchema: object({ jobId: s }, ['jobId']), run: (a) => full(a.jobId) },
    { name: 'pencil', description: 'Pencil a free person into a role', inputSchema: object({ roleId: s, crewId: s }, ['roleId', 'crewId']), run: (a) => { pencil(a.roleId, a.crewId); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Crewcall is running: http://localhost:${await build().listen()}`)
