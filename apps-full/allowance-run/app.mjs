// Allowance Run: jobs that pay the kids. A job board, each child's own link to
// claim and finish jobs, a parent who approves before money moves, pocket money
// balances, savings goals and cashing out. A ledger, not real money.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kids(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, goal TEXT NOT NULL DEFAULT '', goal_amount INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, what TEXT NOT NULL, pays INTEGER NOT NULL, repeat_ INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open', kid TEXT, done TEXT, why TEXT NOT NULL DEFAULT '', paid TEXT, due TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ledger(id TEXT PRIMARY KEY, kid TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE, date TEXT NOT NULL, amount INTEGER NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'allowance-run', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3267), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Allowance Run', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['home', 'currency'] })
  const today = () => isoDay(now())
  const balance = (kid) => get('SELECT COALESCE(SUM(amount),0) n FROM ledger WHERE kid=?', kid).n
  const kids = () => all('SELECT * FROM kids ORDER BY name').map((k) => ({ ...k, balance: balance(k.id), history: all('SELECT date, amount, what FROM ledger WHERE kid=? ORDER BY rowid DESC LIMIT 12', k.id) }))
  const jobs = () => all("SELECT j.*, k.name kid_name FROM jobs j LEFT JOIN kids k ON k.id=j.kid WHERE (j.state<>'paid' AND j.due<=?) OR j.paid>=? ORDER BY j.rowid", today(), addDays(today(), -7)).map((j) => ({ ...j, stage: j.state }))
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const claim = (jid, kid) => tx(() => { const j = job(jid); must(j.state === 'open' && j.due <= today(), 'That job is taken', 409); must(get("SELECT COUNT(*) n FROM jobs WHERE kid=? AND state='claimed' AND done IS NULL", kid).n < 3, 'Finish one of your three first', 409); run("UPDATE jobs SET state='claimed', kid=?, why='' WHERE id=?", kid, j.id) })
  const finish = (jid, kid) => { const j = job(jid); must(j.state === 'claimed' && j.kid === kid && !j.done, 'Not your job to finish', 409); run('UPDATE jobs SET done=? WHERE id=?', today(), j.id) }
  // Money moves only when a parent says the job is done properly.
  const approve = (jid, b, user) => tx(() => { const j = job(jid); must(j.state === 'claimed' && j.done, 'Not ready to check', 409); if (!b.ok) { run('UPDATE jobs SET done=NULL, why=? WHERE id=?', str(b.why, 'What needs doing', 100), j.id); return } run("UPDATE jobs SET state='paid', paid=? WHERE id=?", today(), j.id); run('INSERT INTO ledger VALUES(?,?,?,?,?,?)', id(), j.kid, today(), j.pays, j.what, user.name); if (j.repeat_) run('INSERT INTO jobs(id,what,pays,repeat_,due) VALUES(?,?,?,?,?)', id(), j.what, j.pays, j.repeat_, addDays(today(), j.repeat_)) })
  const money = (kidId, b, user) => tx(() => { must(get('SELECT 1 FROM kids WHERE id=?', String(kidId)), 'Child not found', 404); const amount = int(b.amount, 'Amount', -1e7, 1e7); must(amount !== 0, 'Give an amount'); must(balance(kidId) + amount >= 0, 'That is more than they have', 409); run('INSERT INTO ledger VALUES(?,?,?,?,?,?)', id(), kidId, today(), amount, str(b.what, 'What for', 80), user.name); audit(user.name, 'changed a balance') })

  route('GET', '/api/house', 'staff', () => ({ currency: setting('currency'), jobs: jobs(), kids: kids() }))
  route('POST', '/api/kids', 'staff', ({ body }) => { const name = str(body.name, 'Name', 40); must(!get('SELECT 1 FROM kids WHERE name=?', name), 'Already there', 409); run('INSERT INTO kids(id,token,name) VALUES(?,?,?)', id(), id() + id(), name) })
  route('POST', '/api/jobs', 'staff', ({ body }) => { run('INSERT INTO jobs(id,what,pays,repeat_,due) VALUES(?,?,?,?,?)', id(), str(body.what, 'Job', 80), int(body.pays, 'Pays', 0, 1e6), body.repeat ? int(body.repeat, 'Every how many days', 1, 90) : 0, today()) })
  route('POST', '/api/jobs/:id/approve', 'staff', ({ params, body, user }) => approve(params.id, body, user))
  route('DELETE', '/api/jobs/:id', 'staff', ({ params, user }) => { const j = job(params.id); must(j.state !== 'paid', 'Paid jobs stay in the history', 409); run('DELETE FROM jobs WHERE id=?', j.id); audit(user.name, `removed the job ${j.what}`) })
  route('POST', '/api/kids/:id/money', 'staff', ({ params, body, user }) => money(params.id, body, user))

  const kid = (token) => { const k = get('SELECT * FROM kids WHERE token=?', token); must(k, 'Not found', 404); return k }
  const mine = (k) => ({ home: setting('home'), currency: setting('currency'), name: k.name, goal: k.goal, goalAmount: k.goal_amount, balance: balance(k.id), history: all('SELECT date, amount, what FROM ledger WHERE kid=? ORDER BY rowid DESC LIMIT 12', k.id), jobs: jobs().filter((j) => j.state === 'open' || (j.kid === k.id && j.state === 'claimed')).map(({ id: jid, what, pays, state, done, why }) => ({ id: jid, what, pays, state, done: !!done, why })) })
  route('GET', '/api/public/kid/:token', 'anyone', ({ params, req }) => { limit('kid:' + req.socket.remoteAddress, 120); return mine(kid(params.token)) })
  route('POST', '/api/public/kid/:token', 'anyone', ({ params, body, req }) => { limit('kidw:' + req.socket.remoteAddress, 60); const k = kid(params.token); if (body.what === 'claim') claim(body.job, k.id); else if (body.what === 'done') finish(body.job, k.id); else { must(body.what === 'goal', 'Unknown action'); run('UPDATE kids SET goal=?, goal_amount=? WHERE id=?', text(body.goal, 40), int(body.amount || 0, 'Amount', 0, 1e7), k.id) } return mine(kid(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'jobs_to_check', description: 'Jobs a child says are done, waiting for a parent', inputSchema: object({}), run: () => jobs().filter((j) => j.state === 'claimed' && j.done).map((j) => ({ job: j.what, child: j.kid_name, pays: j.pays / 100 })) },
    { name: 'balances', description: 'Each child’s pocket money balance and goal', inputSchema: object({}), run: () => kids().map((k) => ({ child: k.name, balance: k.balance / 100, goal: k.goal || null, goal_amount: k.goal_amount / 100 })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Allowance Run is running: http://localhost:${await build().listen()}`)
