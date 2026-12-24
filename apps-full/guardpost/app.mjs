// Guardpost: guard patrols. Sites with checkpoint codes, timed rounds scanned
// from a phone, missed rounds flagged, incidents with severity, client report.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, client TEXT NOT NULL, every INTEGER NOT NULL, instructions TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS points(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id), name TEXT NOT NULL, code TEXT NOT NULL, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id), guard_id TEXT NOT NULL, guard TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER, handover TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS scans(id TEXT PRIMARY KEY, shift_id TEXT NOT NULL REFERENCES shifts(id), point_id TEXT NOT NULL REFERENCES points(id), at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS incidents(n INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL REFERENCES sites(id), who TEXT NOT NULL, severity TEXT NOT NULL, what TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'reported', shared INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS updates(id TEXT PRIMARY KEY, incident INTEGER NOT NULL REFERENCES incidents(n), note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
const STAGES = ['reported', 'attending', 'actioned', 'closed']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'guardpost', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3049), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Sentinel Services' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['company', 'alertEmail'] })
  const ms = () => now().getTime()

  const site = (sid) => { const s = get('SELECT * FROM sites WHERE id=?', String(sid)); must(s, 'Site not found', 404); return s }
  const points = (sid) => all('SELECT * FROM points WHERE site_id=? ORDER BY seq', sid)
  const openShift = (user) => get('SELECT * FROM shifts WHERE guard_id=? AND ended IS NULL', user.id)
  // A round is every checkpoint scanned once. The next one is due "every" minutes after the last completed.
  const rounds = (shift) => {
    const need = points(shift.site_id).length
    const done = []; let seen = new Set()
    for (const s of all('SELECT point_id, at FROM scans WHERE shift_id=? ORDER BY at, rowid', shift.id)) { seen.add(s.point_id); if (need && seen.size === need) { done.push(s.at); seen = new Set() } }
    const every = site(shift.site_id).every * 60000
    const marks = [shift.started, ...done, shift.ended ?? ms()]
    let missed = 0
    for (let i = 1; i < marks.length; i++) missed += Math.max(0, Math.ceil((marks[i] - marks[i - 1]) / every) - 1)
    return { done: done.length, missed, scanned: [...seen], nextDue: (done.at(-1) ?? shift.started) + every }
  }
  const siteState = (s) => {
    const sh = get('SELECT * FROM shifts WHERE site_id=? AND ended IS NULL ORDER BY started DESC', s.id)
    const r = sh ? rounds(sh) : null
    return { id: s.id, name: s.name, client: s.client, every: s.every, instructions: s.instructions, points: points(s.id).length, guard: sh?.guard ?? null, rounds: r?.done ?? 0, missed: r?.missed ?? 0, nextDue: r?.nextDue ?? null, overdue: !!r && r.nextDue < ms(), open: get("SELECT COUNT(*) n FROM incidents WHERE site_id=? AND stage<>'closed'", s.id).n }
  }
  const sites = () => all('SELECT * FROM sites ORDER BY name').map(siteState)
  const start = (sid, user) => tx(() => { const s = site(sid); must(!openShift(user), 'End your current shift first', 409); must(points(s.id).length, 'This site has no checkpoints yet', 409); run('INSERT INTO shifts(id,site_id,guard_id,guard,started) VALUES(?,?,?,?,?)', id(), s.id, user.id, user.name, ms()) })
  const scan = (code, user) => tx(() => {
    const sh = openShift(user)
    must(sh, 'Start your shift first', 409)
    const p = get('SELECT * FROM points WHERE site_id=? AND code=?', sh.site_id, String(code).trim().toUpperCase())
    must(p, 'That code does not belong to this site', 404)
    must(!rounds(sh).scanned.includes(p.id), `${p.name} is already done this round`, 409)
    run('INSERT INTO scans VALUES(?,?,?,?)', id(), sh.id, p.id, ms())
    return { point: p.name }
  })
  const end = (handover, user) => tx(() => { const sh = openShift(user); must(sh, 'You are not on shift', 409); run('UPDATE shifts SET ended=?, handover=? WHERE id=?', ms(), str(handover, 'Handover note', 2000), sh.id); audit(user.name, 'ended shift') })
  const report = (b, who) => tx(() => {
    const s = site(b.siteId)
    must(['low', 'medium', 'high'].includes(b.severity), 'Low, medium or high')
    const what = str(b.what, 'What happened', 4000)
    const n = Number(run('INSERT INTO incidents(site_id,who,severity,what,at) VALUES(?,?,?,?,?)', s.id, who, b.severity, what, ms()).lastInsertRowid)
    if (b.severity === 'high' && setting('alertEmail')) notify(setting('alertEmail'), `High severity at ${s.name}`, what)
    emit('incident.reported', { number: n, site: s.name, severity: b.severity })
    return { number: n }
  })
  const incident = (n) => { const i = get('SELECT i.*, s.name site FROM incidents i JOIN sites s ON s.id=i.site_id WHERE n=?', Number(n)); must(i, 'Incident not found', 404); return { ...i, updates: all('SELECT note, who, at FROM updates WHERE incident=? ORDER BY at, rowid', i.n) } }
  const progress = (n, b, user) => tx(() => {
    const i = incident(n)
    must(i.stage !== 'closed', 'This incident is closed', 409)
    const stage = b.stage ?? i.stage
    must(STAGES.indexOf(stage) >= STAGES.indexOf(i.stage), 'Incidents only move forward', 409)
    const note = str(b.note, 'Say what was done', 2000)
    must(stage !== 'closed' || user.role === 'owner', 'A supervisor closes incidents', 403)
    run('INSERT INTO updates VALUES(?,?,?,?,?)', id(), i.n, note, user.name, ms())
    run('UPDATE incidents SET stage=?, closed=?, shared=? WHERE n=?', stage, stage === 'closed' ? ms() : null, b.shared === false ? 0 : i.shared, i.n)
    audit(user.name, `incident ${i.n}: ${stage}`)
  })
  const dayReport = (sid, date) => {
    const s = site(sid), from = new Date(date + 'T00:00:00').getTime(), to = from + 864e5
    return { site: s.name, client: s.client, date,
      shifts: all('SELECT * FROM shifts WHERE site_id=? AND started<? AND COALESCE(ended,?)>=? ORDER BY started', s.id, to, ms(), from).map((sh) => { const r = rounds(sh); return { guard: sh.guard, started: sh.started, ended: sh.ended, rounds: r.done, missed: r.missed, handover: sh.handover } }),
      incidents: all('SELECT * FROM incidents WHERE site_id=? AND at>=? AND at<? ORDER BY at', s.id, from, to).map((i) => ({ n: i.n, severity: i.severity, what: i.what, stage: i.stage, shared: !!i.shared, at: i.at })) }
  }

  route('GET', '/api/sites', 'staff', sites)
  route('POST', '/api/sites', 'owner', ({ body }) => { const sid = id(); run('INSERT INTO sites VALUES(?,?,?,?,?,?)', sid, id() + id(), str(body.name, 'Site', 120), str(body.client, 'Client', 120), int(body.every, 'Minutes between rounds', 5, 720), text(body.instructions, 2000)); return { id: sid } })
  route('GET', '/api/sites/:id/points', 'owner', ({ params }) => points(site(params.id).id))
  route('POST', '/api/sites/:id/points', 'owner', ({ params, body }) => { const s = site(params.id); const code = id().slice(0, 6).toUpperCase(); run('INSERT INTO points VALUES(?,?,?,?,?)', id(), s.id, str(body.name, 'Checkpoint', 80), code, points(s.id).length + 1); return { code } })
  route('GET', '/api/duty', 'staff', ({ user }) => { const sh = openShift(user); if (!sh) return { shift: null, sites: sites() }; const s = site(sh.site_id), r = rounds(sh); return { shift: { site: s.name, siteId: s.id, instructions: s.instructions, started: sh.started, rounds: r.done, missed: r.missed, nextDue: r.nextDue, points: points(s.id).map((p) => ({ name: p.name, done: r.scanned.includes(p.id) })) }, last: get('SELECT handover, guard, ended FROM shifts WHERE site_id=? AND ended IS NOT NULL ORDER BY ended DESC', s.id) ?? null, sites: sites() } })
  route('POST', '/api/duty/start', 'staff', ({ body, user }) => start(body.siteId, user))
  route('POST', '/api/duty/scan', 'staff', ({ body, user }) => scan(body.code, user))
  route('POST', '/api/duty/end', 'staff', ({ body, user }) => end(body.handover, user))
  route('GET', '/api/incidents', 'staff', () => all('SELECT n FROM incidents ORDER BY stage=\'closed\', at DESC LIMIT 200').map((x) => incident(x.n)))
  route('POST', '/api/incidents', 'staff', ({ body, user }) => report(body, user.name))
  route('POST', '/api/incidents/:n', 'staff', ({ params, body, user }) => progress(params.n, body, user))
  route('GET', '/api/report', 'staff', ({ query }) => dayReport(query.site, day(query.date || isoDay(now()))))

  // The client sees their own site: rounds and the incidents marked to share, without guard names.
  route('GET', '/api/public/client/:token', 'anyone', ({ params, query }) => {
    const s = get('SELECT id FROM sites WHERE token=?', params.token)
    must(s, 'That link does not work', 404)
    const r = dayReport(s.id, day(query.date || isoDay(now())))
    return { company: setting('company'), site: r.site, date: r.date, rounds: r.shifts.reduce((n, x) => n + x.rounds, 0), missed: r.shifts.reduce((n, x) => n + x.missed, 0), incidents: r.incidents.filter((i) => i.shared).map(({ shared, ...i }) => i) }
  })
  route('GET', '/api/sites/:id/link', 'owner', ({ params }) => ({ token: site(params.id).token }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'sites', description: 'Sites with who is on duty, rounds done and missed, overdue and open incidents', inputSchema: object({}), run: () => sites() },
    { name: 'day_report', description: 'Shifts and incidents for a site on a date (YYYY-MM-DD)', inputSchema: object({ siteId: s, date: s }, ['siteId', 'date']), run: (a) => dayReport(a.siteId, day(a.date)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Guardpost is running: http://localhost:${await build().listen()}`)
