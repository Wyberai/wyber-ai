// Auditrail: audit findings. Scored by likelihood and impact, due by severity,
// closed only with evidence and only by someone other than who fixed it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS audits(id TEXT PRIMARY KEY, name TEXT NOT NULL, standard TEXT NOT NULL, date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS findings(n INTEGER PRIMARY KEY AUTOINCREMENT, audit_id TEXT NOT NULL REFERENCES audits(id), title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', control TEXT NOT NULL DEFAULT '', likelihood INTEGER NOT NULL, impact INTEGER NOT NULL, owner_id TEXT, due TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'logged', plan TEXT NOT NULL DEFAULT '', fixed_by TEXT, accepted_until TEXT, created INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY, finding INTEGER NOT NULL REFERENCES findings(n), who TEXT NOT NULL, note TEXT NOT NULL, link TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trail(n INTEGER PRIMARY KEY AUTOINCREMENT, finding INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, at INTEGER NOT NULL);
`
const DUE = { critical: 7, high: 30, medium: 90, low: 180 }
export const severity = (score) => (score >= 20 ? 'critical' : score >= 12 ? 'high' : score >= 6 ? 'medium' : 'low')

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'auditrail', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3015), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { organisation: 'Verity Holdings' })
      if (process.env.SAMPLE !== 'off') run("INSERT OR IGNORE INTO audits VALUES('a1','Annual security review','ISO 27001',?)", isoDay(new Date()))
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['organisation'], onRemove: (uid) => run("UPDATE findings SET owner_id=NULL WHERE owner_id=? AND status NOT IN ('verified','accepted')", uid) })
  const today = () => isoDay(now())
  const log = (n, who, what) => run('INSERT INTO trail(finding,who,what,at) VALUES(?,?,?,?)', n, who, what, now().getTime())

  const FINDING = 'SELECT f.*, a.name audit, a.standard, u.name owner, u.email ownerEmail FROM findings f JOIN audits a ON a.id=f.audit_id LEFT JOIN users u ON u.id=f.owner_id'
  // An accepted risk comes back when its acceptance runs out.
  const shape = (f) => {
    const lapsed = f.status === 'accepted' && f.accepted_until < today()
    const status = lapsed ? (f.owner_id ? 'assigned' : 'logged') : f.status
    return { ...f, status, lapsed, score: f.likelihood * f.impact, severity: severity(f.likelihood * f.impact), overdue: !['verified', 'accepted'].includes(status) && f.due < today() }
  }
  const finding = (n) => { const f = get(`${FINDING} WHERE f.n=?`, Number(n)); must(f, 'Finding not found', 404); return shape(f) }
  const list = () => all(`${FINDING} ORDER BY f.likelihood*f.impact DESC, f.due`).map(shape)
  const full = (n) => { const { ownerEmail, ...f } = finding(n); return { ...f, evidence: all('SELECT who,note,link,at FROM evidence WHERE finding=? ORDER BY at', f.n), trail: all('SELECT who,what,at FROM trail WHERE finding=? ORDER BY n', f.n) } }

  function raise(body, who) {
    must(get('SELECT 1 FROM audits WHERE id=?', String(body.auditId)), 'Choose an audit')
    const likelihood = int(body.likelihood, 'Likelihood', 1, 5), impact = int(body.impact, 'Impact', 1, 5)
    const due = body.due ? day(body.due) : addDays(today(), DUE[severity(likelihood * impact)])
    const r = run('INSERT INTO findings(audit_id,title,detail,control,likelihood,impact,due,created) VALUES(?,?,?,?,?,?,?,?)', body.auditId, str(body.title, 'Title', 200), text(body.detail, 4000), text(body.control, 60), likelihood, impact, due, now().getTime())
    const n = Number(r.lastInsertRowid)
    log(n, who, `raised as ${severity(likelihood * impact)}`)
    emit('finding.raised', { number: n, severity: severity(likelihood * impact) })
    return { number: n }
  }
  const assign = (n, ownerId, user) => tx(() => {
    const f = finding(n)
    must(!['verified', 'accepted'].includes(f.status), 'This finding is closed', 409)
    const u = get('SELECT id,name,email FROM users WHERE id=? AND active=1', String(ownerId))
    must(u, 'That person is not on the team')
    run("UPDATE findings SET owner_id=?, status=CASE WHEN status IN ('logged','accepted') THEN 'assigned' ELSE status END WHERE n=?", u.id, f.n)
    notify(u.email, `Finding ${f.n} is yours: ${f.title}`, `${f.severity}, due ${f.due}`)
    log(f.n, user.name, `assigned to ${u.name}`)
  })
  const step = (n, body, user) => tx(() => {
    const f = finding(n)
    const mine = user.role === 'owner' || f.owner_id === user.id
    if (body.action === 'start') {
      must(mine && f.status === 'assigned', 'Only the assigned person can start this', 403)
      run("UPDATE findings SET status='fixing', plan=? WHERE n=?", str(body.plan, 'What you will do', 2000), f.n)
      log(f.n, user.name, 'started fixing')
    } else if (body.action === 'fixed') {
      must(mine && f.status === 'fixing', 'Only work in progress can be marked fixed', 409)
      must(get('SELECT 1 FROM evidence WHERE finding=?', f.n), 'Attach evidence first', 409)
      run("UPDATE findings SET status='fixed', fixed_by=? WHERE n=?", user.id, f.n)
      log(f.n, user.name, 'marked fixed')
    } else if (body.action === 'verify' || body.action === 'reject') {
      must(f.status === 'fixed', 'Nothing to check yet', 409)
      must(user.role === 'owner' && !user.viaKey, 'Verification is done by an auditor account', 403)
      must(f.fixed_by !== user.id, 'Someone else must verify a fix you made', 403)
      if (body.action === 'verify') run("UPDATE findings SET status='verified', closed=? WHERE n=?", now().getTime(), f.n)
      else run("UPDATE findings SET status='fixing', fixed_by=NULL WHERE n=?", f.n)
      log(f.n, user.name, body.action === 'verify' ? 'verified the fix' : `sent back: ${str(body.reason, 'A reason', 500)}`)
      emit('finding.' + (body.action === 'verify' ? 'verified' : 'reopened'), { number: f.n })
    } else if (body.action === 'accept') {
      must(user.role === 'owner' && !user.viaKey, 'Only the owner can accept a risk', 403)
      must(!['verified', 'accepted'].includes(f.status), 'This finding is closed', 409)
      const until = day(body.until)
      must(until > today() && until <= addDays(today(), 366), 'Accept a risk for up to a year')
      run("UPDATE findings SET status='accepted', accepted_until=? WHERE n=?", until, f.n)
      log(f.n, user.name, `risk accepted until ${until}: ${str(body.reason, 'A reason', 500)}`)
    } else must(false, 'Unknown action')
    audit(user.name, `finding ${f.n}: ${body.action}`)
  })
  function attach(n, body, user) {
    const f = finding(n)
    must(user.role === 'owner' || f.owner_id === user.id, 'Only the assigned person can add evidence', 403)
    must(f.status !== 'verified', 'This finding is closed', 409)
    const link = text(body.link, 500)
    must(!link || /^https?:\/\//.test(link), 'The link must start with http:// or https://')
    run('INSERT INTO evidence VALUES(?,?,?,?,?,?)', id(), f.n, user.name, str(body.note, 'What this shows', 2000), link, now().getTime())
    log(f.n, user.name, 'added evidence')
  }
  const report = () => {
    const rows = list()
    const live = rows.filter((f) => !['verified', 'accepted'].includes(f.status))
    return { open: live.length, overdue: live.filter((f) => f.overdue).length, verified: rows.filter((f) => f.status === 'verified').length, accepted: rows.filter((f) => f.status === 'accepted').length,
      grid: live.map((f) => ({ n: f.n, likelihood: f.likelihood, impact: f.impact })),
      bySeverity: Object.keys(DUE).map((s) => ({ name: s, value: live.filter((f) => f.severity === s).length })),
      byOwner: Object.entries(Object.groupBy(live, (f) => f.owner ?? 'No one')).map(([name, l]) => ({ name, value: l.length })) }
  }

  route('GET', '/api/findings', 'staff', () => list().map(({ ownerEmail, ...f }) => f))
  route('GET', '/api/findings/:n', 'staff', ({ params }) => full(params.n))
  route('POST', '/api/findings', 'staff', ({ body, user }) => raise(body, user.name))
  route('POST', '/api/findings/:n/assign', 'owner', ({ params, body, user }) => assign(params.n, body.ownerId, user))
  route('POST', '/api/findings/:n/step', 'staff', ({ params, body, user }) => step(params.n, body, user))
  route('POST', '/api/findings/:n/evidence', 'staff', ({ params, body, user }) => attach(params.n, body, user))
  route('GET', '/api/audits', 'staff', () => all('SELECT a.*, (SELECT COUNT(*) FROM findings f WHERE f.audit_id=a.id) findings, (SELECT COUNT(*) FROM findings f WHERE f.audit_id=a.id AND f.status=\'verified\') verified FROM audits a ORDER BY a.date DESC'))
  route('POST', '/api/audits', 'owner', ({ body }) => { run('INSERT INTO audits VALUES(?,?,?,?)', id(), str(body.name, 'Name', 120), str(body.standard, 'Standard', 80), day(body.date)) })
  route('GET', '/api/report', 'staff', report)

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'open_findings', description: 'Findings not yet verified or accepted', inputSchema: object({}), run: () => list().filter((f) => !['verified', 'accepted'].includes(f.status)).map(({ ownerEmail, ...f }) => f) },
    { name: 'raise_finding', description: 'Log a finding; likelihood and impact are 1 to 5', inputSchema: object({ auditId: s, title: s, detail: s, control: s, likelihood: i, impact: i }, ['auditId', 'title', 'likelihood', 'impact']), run: (a, _, user) => raise(a, user.name) },
    { name: 'read_finding', description: 'One finding with evidence and history', inputSchema: object({ number: i }, ['number']), run: (a) => full(a.number) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Auditrail is running: http://localhost:${await build().listen()}`)
