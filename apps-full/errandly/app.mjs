// Errandly: small jobs, done today. Someone posts a job with a price, checked
// runners claim one at a time, the poster gives a four digit code when it is
// done, stale claims return to the board, and runners are rated.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS runners(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, area TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0, drops INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, title TEXT NOT NULL, details TEXT NOT NULL, area TEXT NOT NULL, address TEXT NOT NULL, poster TEXT NOT NULL, email TEXT NOT NULL, price INTEGER NOT NULL, spend INTEGER NOT NULL DEFAULT 0, receipt INTEGER NOT NULL DEFAULT 0, by_time TEXT NOT NULL, code TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', runner TEXT, claimed TEXT, done TEXT, stars INTEGER, problem TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'errandly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3183), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { service: 'Errandly', currency: 'USD', fee: '15', lowest: '500', claimHours: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM jobs').length) for (const [i, [t, det, a, p]] of [['Collect a prescription', 'From the High Street pharmacy, bring to flat 4', 'Riverside', 900], ['Take two bags to the charity shop', 'Bags are in the porch', 'Old town', 700], ['Wait in for a delivery', 'Between two and four', 'Riverside', 2000]].entries()) run('INSERT INTO jobs(id,token,ref,title,details,area,address,poster,email,price,by_time,code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), 'ER' + (101 + i), t, det, a, '4 Sample Street', 'Sample', 'sample@example.test', p, '18:00', '4821')
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['service', 'currency', 'fee', 'lowest', 'claimHours'] })
  // Claims that have sat too long go back on the board and count against the runner.
  const sweep = () => { const cut = new Date(now().getTime() - Number(setting('claimHours')) * 36e5).toISOString(); for (const j of all("SELECT * FROM jobs WHERE state='taken' AND claimed<?", cut)) { run("UPDATE jobs SET state='open', runner=NULL, claimed=NULL WHERE id=?", j.id); run('UPDATE runners SET drops=drops+1 WHERE id=?', j.runner); notify(j.email, `${j.ref} is back on the board`, `/?job=${j.token}`) } }
  const rating = (rid) => { const r = get('SELECT COUNT(*) done, AVG(stars) stars FROM jobs WHERE runner=? AND state=\'done\'', rid); return { done: r.done, stars: r.stars ? Math.round(r.stars * 10) / 10 : null } }
  const board = (area) => { sweep(); return all("SELECT id, ref, title, details, area, price, spend, by_time FROM jobs WHERE state='open' ORDER BY price DESC").filter((j) => !area || j.area === area) }

  const post = (b) => tx(() => { const price = int(b.price, 'Price', Number(setting('lowest')), 1e6), spend = int(b.spend || 0, 'Money to spend', 0, 1e5), by = str(b.by_time, 'Done by', 5); must(/^\d\d:\d\d$/.test(by), 'A time like 17:00'); const n = get('SELECT COUNT(*) n FROM jobs').n, ref = 'ER' + (101 + n), token = id() + id(), to = email(b.email); const code = String((parseInt(Buffer.from(token).toString('hex').slice(-6), 16) % 9000) + 1000); run('INSERT INTO jobs(id,token,ref,title,details,area,address,poster,email,price,spend,by_time,code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, str(b.title, 'Job', 80), str(b.details, 'Details', 400), str(b.area, 'Area', 40), str(b.address, 'Address', 120), str(b.poster, 'Your name', 60), to, price, spend, by, code); notify(to, `${ref} is on the board`, `Give the code ${code} to the runner when it is done. /?job=${token}`); emit('job.posted', { ref, price }); return { token, ref, code } })
  const joinUp = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM runners WHERE email=?', to), 'You have signed up: use your email link', 409); const token = id() + id(); run('INSERT INTO runners(id,token,name,email,area) VALUES(?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.area, 'Area', 40)); notify(to, `Your ${setting('service')} runner page`, `/?run=${token}`); return { token } }
  const runner = (t) => { const r = get('SELECT * FROM runners WHERE token=?', t); must(r, 'That link does not work', 404); return r }
  const act = (r, b) => tx(() => { sweep(); const j = get('SELECT * FROM jobs WHERE id=?', String(b.job)); must(j, 'Job not found', 404)
    if (b.action === 'claim') { must(r.approved, 'We are still checking you', 403); must(r.drops < 3, 'Too many dropped jobs: talk to us', 403); must(!get("SELECT 1 FROM jobs WHERE runner=? AND state='taken'", r.id), 'Finish the one you have first', 409); must(run("UPDATE jobs SET state='taken', runner=?, claimed=? WHERE id=? AND state='open'", r.id, now().toISOString(), j.id).changes, 'Someone else took it', 409); notify(j.email, `${r.name} is on ${j.ref}`, `/?job=${j.token}`); return }
    must(j.runner === r.id && j.state === 'taken', 'Not your job', 404)
    if (b.action === 'drop') { run("UPDATE jobs SET state='open', runner=NULL, claimed=NULL WHERE id=?", j.id); run('UPDATE runners SET drops=drops+1 WHERE id=?', r.id); notify(j.email, `${j.ref} is back on the board`, `/?job=${j.token}`); return }
    must(b.action === 'done', 'Unknown action')
    must(String(b.code) === j.code, 'That is not the code', 403)
    const receipt = int(b.receipt || 0, 'Spent', 0, j.spend)
    run("UPDATE jobs SET state='done', receipt=?, done=? WHERE id=?", receipt, now().toISOString(), j.id); notify(j.email, `${j.ref} is done`, `Please rate ${r.name}: /?job=${j.token}`); emit('job.done', { ref: j.ref })
  })
  const runnerView = (r) => { sweep(); const fee = Number(setting('fee')); const take = (p) => p - Math.round((p * fee) / 100); return { service: setting('service'), currency: setting('currency'), name: r.name, approved: !!r.approved, drops: r.drops, ...rating(r.id), current: all("SELECT id, ref, title, details, area, address, poster, price, spend, by_time FROM jobs WHERE runner=? AND state='taken'", r.id).map((j) => ({ ...j, take: take(j.price) })), board: r.approved ? board().map((j) => ({ ...j, take: take(j.price) })) : [], owed: all("SELECT price, receipt FROM jobs WHERE runner=? AND state='done' AND paid=0", r.id).reduce((s, j) => s + take(j.price) + j.receipt, 0) } }
  const byToken = (t) => { sweep(); const j = get('SELECT * FROM jobs WHERE token=?', t); must(j, 'Job not found', 404); return j }
  const jobView = (j) => { const r = j.runner ? get('SELECT * FROM runners WHERE id=?', j.runner) : null; return { service: setting('service'), currency: setting('currency'), ref: j.ref, title: j.title, details: j.details, address: j.address, price: j.price, spend: j.spend, receipt: j.receipt, by_time: j.by_time, state: j.state, code: j.code, stars: j.stars, problem: j.problem, runner: r ? { name: r.name, ...rating(r.id) } : null } }
  const posterAct = (j, b) => {
    if (b.action === 'cancel') { must(j.state === 'open', 'A runner has it: ring us', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) }
    else if (b.action === 'rate') { must(j.state === 'done' && !j.stars, 'Nothing to rate', 409); run('UPDATE jobs SET stars=? WHERE id=?', int(b.stars, 'Stars', 1, 5), j.id) }
    else { must(b.action === 'problem' && ['taken', 'done'].includes(j.state), 'Not now', 409); run('UPDATE jobs SET problem=? WHERE id=?', str(b.problem, 'What happened', 400), j.id); emit('job.problem', { ref: j.ref }) }
  }

  route('GET', '/api/desk', 'staff', () => { sweep(); return { currency: setting('currency'), jobs: all('SELECT j.*, r.name runner_name FROM jobs j LEFT JOIN runners r ON r.id=j.runner ORDER BY j.rowid DESC LIMIT 200').map(({ token, code, ...j }) => j), runners: all('SELECT id, name, email, area, approved, drops FROM runners ORDER BY approved, name').map((r) => ({ ...r, ...rating(r.id) })), earned: all("SELECT price FROM jobs WHERE state='done'").reduce((s, j) => s + Math.round((j.price * Number(setting('fee'))) / 100), 0) } })
  route('POST', '/api/runners/:id/approve', 'staff', ({ params, body, user }) => { const r = get('SELECT * FROM runners WHERE id=?', params.id); must(r, 'Runner not found', 404); run('UPDATE runners SET approved=?, drops=0 WHERE id=?', body.on ? 1 : 0, r.id); if (body.on) notify(r.email, 'You can take jobs', `/?run=${r.token}`); audit(user.name, `${body.on ? 'approved' : 'stopped'} ${r.name}`) })
  route('POST', '/api/jobs/:id/paid', 'staff', ({ params, user }) => { must(run("UPDATE jobs SET paid=1 WHERE id=? AND state='done' AND paid=0 AND problem=''", params.id).changes, 'Nothing to pay out', 409); audit(user.name, 'runner paid') })
  route('POST', '/api/jobs/:id/resolve', 'owner', ({ params, body, user }) => { const j = get('SELECT * FROM jobs WHERE id=?', params.id); must(j?.problem, 'No problem open', 404); run("UPDATE jobs SET problem='', state=? WHERE id=?", body.cancel ? 'cancelled' : j.state, j.id); audit(user.name, `${j.ref} ${body.cancel ? 'refunded' : 'settled'}`); notify(j.email, `${j.ref}: we have looked into it`, body.cancel ? 'The job is cancelled and nothing is owed.' : 'The job stands.') })

  route('GET', '/api/public/board', 'anyone', ({ query }) => ({ service: setting('service'), currency: setting('currency'), lowest: Number(setting('lowest')), areas: all("SELECT DISTINCT area FROM jobs WHERE state='open' ORDER BY area").map((r) => r.area), jobs: board(query.area) }))
  route('POST', '/api/public/post', 'anyone', ({ body, req }) => { limit('err:' + req.socket.remoteAddress, 8); return post(body) })
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('errj:' + req.socket.remoteAddress, 8); return joinUp(body) })
  route('GET', '/api/public/runner/:token', 'anyone', ({ params }) => runnerView(runner(params.token)))
  route('POST', '/api/public/runner/:token', 'anyone', ({ params, body, req }) => { limit('errr:' + req.socket.remoteAddress, 30); act(runner(params.token), body); return runnerView(runner(params.token)) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params }) => jobView(byToken(params.token)))
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('errp:' + req.socket.remoteAddress, 20); posterAct(byToken(params.token), body); return jobView(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_jobs', description: 'Jobs waiting for a runner, without addresses', inputSchema: object({ area: { type: 'string' } }), run: ({ area }) => board(area).map(({ id: _, ...j }) => j) },
    { name: 'problems', description: 'Jobs with a problem reported', inputSchema: object({}), run: () => all("SELECT ref, title, problem, state FROM jobs WHERE problem<>''") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Errandly is running: http://localhost:${await build().listen()}`)
