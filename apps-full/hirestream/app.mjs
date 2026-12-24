// Hirestream: hiring. Careers page, applications, a pipeline per job, scorecards,
// interviews that cannot clash, offers, and removal of a candidate's data.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, title TEXT NOT NULL, team TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '', description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS candidates(id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', letter TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'Careers page',
  stage TEXT NOT NULL DEFAULT 'applied', rejected_reason TEXT NOT NULL DEFAULT '', applied INTEGER NOT NULL, hired INTEGER, UNIQUE(job_id, email));
CREATE TABLE IF NOT EXISTS scores(id TEXT PRIMARY KEY, candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE, user_id TEXT NOT NULL, who TEXT NOT NULL, rating INTEGER NOT NULL, notes TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(candidate_id, user_id));
CREATE TABLE IF NOT EXISTS interviews(id TEXT PRIMARY KEY, candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE, user_id TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, place TEXT NOT NULL DEFAULT '');
`
export const STAGES = ['applied', 'screen', 'interview', 'offer', 'hired', 'rejected']
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'hirestream', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3006), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Meadowbank Group', about: 'A small team building tools people enjoy using.' })
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO jobs VALUES('j1','Product designer','Product','Remote','You will shape how our product looks and works, from first sketch to release.','open',?)", Date.now())
      run("INSERT OR IGNORE INTO jobs VALUES('j2','Support specialist','Customers','Leeds','Help customers by email and phone, and write the guides that save them asking.','open',?)", Date.now() - 1)
      for (const [i, name, job, stage, source] of [['c1', 'Amara Obi', 'j1', 'screen', 'Referral'], ['c2', 'Jonas Weber', 'j1', 'applied', 'Careers page'], ['c3', 'Mei Tanaka', 'j2', 'interview', 'Job board']]) run('INSERT OR IGNORE INTO candidates(id,job_id,name,email,stage,source,applied) VALUES(?,?,?,?,?,?,?)', i, job, name, name.toLowerCase().replace(' ', '.') + '@example.test', stage, source, Date.now() - 5 * 864e5)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'about'], onRemove: (uid) => run('DELETE FROM interviews WHERE user_id=?', uid) })

  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const CAND = `SELECT c.id, c.job_id jobId, j.title job, c.name, c.email, c.phone, c.link, c.letter, c.source, c.stage, c.rejected_reason reason, c.applied, c.hired,
    (SELECT ROUND(AVG(rating),1) FROM scores s WHERE s.candidate_id=c.id) rating, (SELECT COUNT(*) FROM scores s WHERE s.candidate_id=c.id) scoreCount FROM candidates c JOIN jobs j ON j.id=c.job_id`
  const candidate = (cid) => { const c = get(`${CAND} WHERE c.id=?`, String(cid)); must(c, 'Candidate not found', 404); return c }

  function apply(input, source) {
    const j = job(input.jobId)
    const mail = email(input.email)
    must(!get('SELECT 1 FROM candidates WHERE job_id=? AND email=?', j.id, mail), 'You have already applied for this role', 409)
    const link = text(input.link, 300)
    must(!link || /^https?:\/\//.test(link), 'The link must start with http:// or https://')
    const cid = id()
    run('INSERT INTO candidates(id,job_id,name,email,phone,link,letter,source,applied) VALUES(?,?,?,?,?,?,?,?,?)', cid, j.id, str(input.name, 'Name', 120), mail, text(input.phone, 40), link, text(input.letter, 6000), source, now().getTime())
    notify(mail, `We received your application: ${j.title}`, `Thank you, ${input.name}. We read every application and will write to you.`)
    emit('candidate.applied', { id: cid, job: j.title })
    return { id: cid }
  }

  function moveTo(cid, { stage, reason }, who) {
    const c = candidate(cid)
    must(STAGES.includes(stage), 'Unknown stage')
    must(c.stage !== 'hired', 'This person has been hired', 409)
    const why = stage === 'rejected' ? str(reason, 'A reason', 300) : ''
    run('UPDATE candidates SET stage=?, rejected_reason=?, hired=? WHERE id=?', stage, why, stage === 'hired' ? now().getTime() : null, c.id)
    // The reason is for the team; the candidate gets a courteous note.
    if (stage === 'rejected') { run('DELETE FROM interviews WHERE candidate_id=?', c.id); notify(c.email, `Your application: ${c.job}`, `${c.name}, thank you for your time. We will not be taking it further this time.`) }
    if (stage === 'offer') notify(c.email, `Good news about ${c.job}`, `${c.name}, we would like to make you an offer. We will be in touch with the details.`)
    audit(who, `${c.name}: ${c.stage} to ${stage}`)
    emit('candidate.' + stage, { id: c.id, job: c.job })
    return candidate(c.id)
  }

  function schedule(cid, body, who) {
    const c = candidate(cid)
    must(!['hired', 'rejected'].includes(c.stage), 'This application is finished', 409)
    const person = get('SELECT id, name, email FROM users WHERE id=? AND active=1', String(body.userId))
    must(person, 'Choose an interviewer')
    const date = day(body.date), start = int(body.start, 'Start time', 0, 1439), minutes = int(body.minutes ?? 45, 'Length', 15, 480)
    tx(() => {
      const clash = get('SELECT 1 FROM interviews WHERE date=? AND (user_id=? OR candidate_id=?) AND start<? AND start+minutes>?', date, person.id, c.id, start + minutes, start)
      must(!clash, `${person.name} or ${c.name} is already booked then`, 409)
      run('INSERT INTO interviews VALUES(?,?,?,?,?,?,?)', id(), c.id, person.id, date, start, minutes, text(body.place, 200))
      if (['applied', 'screen'].includes(c.stage)) run("UPDATE candidates SET stage='interview' WHERE id=?", c.id)
    })
    notify(c.email, `Interview for ${c.job}`, `${c.name}, we will meet on ${date} at ${clock(start)} with ${person.name}. ${text(body.place, 200)}`)
    audit(who, `interview for ${c.name}`)
  }

  const INTERVIEWS = 'SELECT i.id, i.date, i.start, i.minutes, i.place, i.candidate_id candidateId, c.name candidate, j.title job, u.name interviewer FROM interviews i JOIN candidates c ON c.id=i.candidate_id JOIN jobs j ON j.id=c.job_id JOIN users u ON u.id=i.user_id'

  function report() {
    const list = all(CAND)
    const hired = list.filter((c) => c.stage === 'hired')
    const count = (rows, key) => Object.entries(Object.groupBy(rows, (c) => c[key])).map(([name, l]) => ({ name, value: l.length })).sort((a, b) => b.value - a.value)
    return {
      candidates: list.length, hired: hired.length, inProgress: list.filter((c) => !['hired', 'rejected'].includes(c.stage)).length,
      daysToHire: hired.length ? Math.round(hired.reduce((n, c) => n + (c.hired - c.applied) / 864e5, 0) / hired.length) : null,
      byStage: STAGES.map((s) => ({ name: s, value: list.filter((c) => c.stage === s).length })), bySource: count(list, 'source'), hiresBySource: count(hired, 'source'), byReason: count(list.filter((c) => c.stage === 'rejected'), 'reason'),
    }
  }

  route('GET', '/api/jobs', 'staff', () => all("SELECT j.*, (SELECT COUNT(*) FROM candidates c WHERE c.job_id=j.id AND c.stage NOT IN ('hired','rejected')) active, (SELECT COUNT(*) FROM candidates c WHERE c.job_id=j.id) total FROM jobs j ORDER BY j.created DESC"))
  const jobFields = (b) => { must(['draft', 'open', 'closed'].includes(b.status ?? 'draft'), 'Status is draft, open or closed'); return [str(b.title, 'Title', 120), text(b.team, 80), text(b.location, 80), str(b.description, 'Description', 8000), b.status ?? 'draft'] }
  route('POST', '/api/jobs', 'owner', ({ body }) => { const jid = id(); run('INSERT INTO jobs(id,title,team,location,description,status,created) VALUES(?,?,?,?,?,?,?)', jid, ...jobFields(body), now().getTime()); return { id: jid } })
  route('PATCH', '/api/jobs/:id', 'owner', ({ params, body }) => { job(params.id); run('UPDATE jobs SET title=?,team=?,location=?,description=?,status=? WHERE id=?', ...jobFields(body), params.id) })
  route('GET', '/api/candidates', 'staff', () => all(`${CAND} ORDER BY c.applied DESC LIMIT 3000`))
  route('POST', '/api/candidates', 'staff', ({ body }) => apply(body, text(body.source, 60) || 'Added by team'))
  // Others' scores stay hidden until you have given your own, so views stay independent.
  route('GET', '/api/candidates/:id', 'staff', ({ params, user }) => {
    const c = candidate(params.id)
    const scores = all('SELECT user_id userId, who, rating, notes, at FROM scores WHERE candidate_id=? ORDER BY at', c.id)
    const scored = user.role === 'owner' || scores.some((s) => s.userId === user.id)
    return { ...c, rating: scored ? c.rating : null, scores: scored ? scores : [], hidden: scored ? 0 : scores.length, interviews: all(`${INTERVIEWS} WHERE i.candidate_id=? ORDER BY i.date, i.start`, c.id) }
  })
  route('PATCH', '/api/candidates/:id', 'staff', ({ params, body, user }) => moveTo(params.id, body, user.name))
  route('DELETE', '/api/candidates/:id', 'owner', ({ params, user }) => tx(() => {
    const c = candidate(params.id)
    run('DELETE FROM candidates WHERE id=?', c.id)
    run('DELETE FROM outbox WHERE recipient=?', c.email)
    audit(user.name, 'erased a candidate’s data')
  }))
  route('POST', '/api/candidates/:id/score', 'staff', ({ params, body, user }) => {
    must(!user.viaKey, 'Scorecards are written by people', 403)
    run('INSERT INTO scores VALUES(?,?,?,?,?,?,?) ON CONFLICT(candidate_id,user_id) DO UPDATE SET rating=excluded.rating, notes=excluded.notes, at=excluded.at', id(), candidate(params.id).id, user.id, user.name, int(body.rating, 'Rating', 1, 5), str(body.notes, 'Notes', 4000), now().getTime())
  })
  route('POST', '/api/candidates/:id/interviews', 'staff', ({ params, body, user }) => schedule(params.id, body, user.name))
  route('GET', '/api/interviews', 'staff', () => all(`${INTERVIEWS} ORDER BY i.date, i.start LIMIT 500`))
  route('DELETE', '/api/interviews/:id', 'staff', ({ params }) => { run('DELETE FROM interviews WHERE id=?', params.id) })
  route('GET', '/api/report', 'staff', report)

  route('GET', '/api/public/careers', 'anyone', () => ({ company: setting('company'), about: setting('about'), jobs: all("SELECT id, title, team, location, description FROM jobs WHERE status='open' ORDER BY created DESC") }))
  route('POST', '/api/public/apply', 'anyone', ({ body, req }) => {
    limit('apply:' + req.socket.remoteAddress, 6)
    must(job(body.jobId).status === 'open', 'This role is not taking applications', 409)
    must(body.consent, 'Please agree to us keeping your details for this application')
    apply(body, 'Careers page')
    return { ok: true }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'list_jobs', description: 'Jobs and their ids', inputSchema: object({}), run: () => all('SELECT id, title, status, location FROM jobs') },
    { name: 'list_candidates', description: 'Candidates for a job with stage and average rating', inputSchema: object({ jobId: s }, ['jobId']), run: (a) => all(`${CAND} WHERE c.job_id=?`, String(a.jobId)) },
    { name: 'move_candidate', description: 'Set stage: applied, screen, interview, offer, hired or rejected (needs reason)', inputSchema: object({ id: s, stage: s, reason: s }, ['id', 'stage']), run: (a, _, user) => moveTo(a.id, a, user.name) },
    { name: 'hiring_report', description: 'Pipeline counts, sources and time to hire', inputSchema: object({}), run: () => report() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = await build().listen()
  console.log(`Hirestream is running. Careers page: http://localhost:${port}/?careers   Team: http://localhost:${port}`)
}
