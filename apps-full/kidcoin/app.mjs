// Kidcoin: pocket money with a purpose. A grown-up sets allowance and paid
// jobs, the child saves toward goals on their own link, asks to spend, and the
// ledger shows where every coin went. No real money is moved.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kids(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, weekly INTEGER NOT NULL, next TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS goals(id TEXT PRIMARY KEY, kid TEXT NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL, saved INTEGER NOT NULL DEFAULT 0, bought TEXT);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, kid TEXT NOT NULL, name TEXT NOT NULL, pays INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS ledger(n INTEGER PRIMARY KEY AUTOINCREMENT, kid TEXT NOT NULL, date TEXT NOT NULL, what TEXT NOT NULL, amount INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kidcoin', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3224), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Kidcoin', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['home', 'currency'] })
  const today = () => isoDay(now())
  const pot = (kid) => get('SELECT COALESCE(SUM(amount),0) n FROM ledger WHERE kid=?', kid).n
  const enter = (kid, what, amount) => run('INSERT INTO ledger(kid,date,what,amount) VALUES(?,?,?,?)', kid, today(), what, amount)
  // Weekly money lands for every week that has come round since it was last looked at.
  const payday = () => tx(() => { for (const k of all('SELECT * FROM kids WHERE weekly>0 AND next<=?', today())) { let next = k.next; for (let i = 0; next <= today() && i < 52; i++) { run('INSERT INTO ledger(kid,date,what,amount) VALUES(?,?,?,?)', k.id, next, 'Pocket money', k.weekly); next = addDays(next, 7) } run('UPDATE kids SET next=? WHERE id=?', next, k.id) } })
  const kidView = (k) => { const spare = pot(k.id); return { id: k.id, name: k.name, token: k.token, weekly: k.weekly, next: k.next, spare, goals: all('SELECT * FROM goals WHERE kid=? ORDER BY bought IS NOT NULL, rowid', k.id).map((g) => ({ ...g, stage: g.bought ? 'earned' : g.saved ? 'saving' : 'dreaming' })), jobs: all("SELECT * FROM jobs WHERE kid=? AND state<>'paid' ORDER BY rowid", k.id), ledger: all('SELECT date, what, amount FROM ledger WHERE kid=? ORDER BY n DESC LIMIT 12', k.id) } }
  const kids = () => { payday(); return all('SELECT * FROM kids ORDER BY rowid').map(kidView) }
  const kid = (kid_) => { const k = get('SELECT * FROM kids WHERE id=?', String(kid_)); must(k, 'Child not found', 404); return k }
  const goalOf = (gid, kidId) => { const g = get('SELECT * FROM goals WHERE id=? AND kid=?', String(gid), kidId); must(g && !g.bought, 'Goal not found', 404); return g }
  // Money moved into a goal leaves the spare pot; taking it back returns it.
  const save = (k, gid, amount) => tx(() => { const g = goalOf(gid, k.id), n = int(amount, 'Amount', -g.saved, g.price - g.saved); must(n !== 0, 'Nothing to move'); must(n <= pot(k.id), 'Not enough spare', 409); run('UPDATE goals SET saved=saved+? WHERE id=?', n, g.id); enter(k.id, n > 0 ? `Saved for ${g.name}` : `Took back from ${g.name}`, -n) })
  const bought = (gid) => tx(() => { const g = get('SELECT * FROM goals WHERE id=?', String(gid)); must(g && !g.bought, 'Goal not found', 404); must(g.saved >= g.price, 'Not saved up yet', 409); run('UPDATE goals SET bought=? WHERE id=?', today(), g.id); emit('goal.reached', { goal: g.name }) })
  const job = (jid, from, to) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j && j.state === from, 'That job is not waiting', 409); run('UPDATE jobs SET state=? WHERE id=?', to, j.id); return j }

  route('GET', '/api/family', 'staff', () => ({ currency: setting('currency'), kids: kids() }))
  route('POST', '/api/kids', 'owner', ({ body }) => { run('INSERT INTO kids VALUES(?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 40), int(body.weekly || 0, 'Weekly amount', 0, 1e6), addDays(today(), 7)) })
  route('POST', '/api/kids/:id/money', 'staff', ({ params, body, user }) => tx(() => { const k = kid(params.id), n = int(body.amount, 'Amount', -1e7, 1e7); must(n !== 0 && pot(k.id) + n >= 0, 'Not enough spare', 409); enter(k.id, str(body.what, 'What for', 80), n); audit(user.name, `changed ${k.name}'s pot by ${n}`) }))
  route('POST', '/api/kids/:id/jobs', 'staff', ({ params, body }) => { run('INSERT INTO jobs(id,kid,name,pays) VALUES(?,?,?,?)', id(), kid(params.id).id, str(body.name, 'Job', 60), int(body.pays, 'Pays', 1, 1e6)) })
  route('POST', '/api/kids/:id/goals', 'staff', ({ params, body }) => { run('INSERT INTO goals(id,kid,name,price) VALUES(?,?,?,?)', id(), kid(params.id).id, str(body.name, 'Goal', 60), int(body.price, 'Price', 1, 1e7)) })
  route('POST', '/api/jobs/:id/approve', 'staff', ({ params }) => tx(() => { const j = job(params.id, 'done', 'paid'); enter(j.kid, j.name, j.pays) }))
  route('POST', '/api/jobs/:id/redo', 'staff', ({ params }) => { job(params.id, 'done', 'open') })
  route('POST', '/api/goals/:id/bought', 'staff', ({ params }) => bought(params.id))

  const child = (token) => { const k = get('SELECT * FROM kids WHERE token=?', token); must(k, 'Not found', 404); payday(); return k }
  const childView = (k) => { const { token: _, id: __, ...v } = kidView(k); return { currency: setting('currency'), ...v } }
  route('GET', '/api/public/kid/:token', 'anyone', ({ params, req }) => { limit('kid:' + req.socket.remoteAddress, 120); return childView(child(params.token)) })
  route('POST', '/api/public/kid/:token/:what', 'anyone', ({ params, body, req }) => { limit('kidw:' + req.socket.remoteAddress, 60); const k = child(params.token); if (params.what === 'save') save(k, body.goal, body.amount); else if (params.what === 'job') { must(get('SELECT 1 FROM jobs WHERE id=? AND kid=?', String(body.job), k.id), 'Not your job', 404); job(body.job, 'open', 'done') } else if (params.what === 'goal') { must(get('SELECT COUNT(*) n FROM goals WHERE kid=? AND bought IS NULL', k.id).n < 6, 'Six dreams at once is plenty', 409); run('INSERT INTO goals(id,kid,name,price) VALUES(?,?,?,?)', id(), k.id, str(body.name, 'Goal', 60), int(body.price, 'Price', 1, 1e7)) } else must(false, 'Not found', 404); return childView(k) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'pocket_money', description: 'Each child’s spare money, goals and jobs waiting for approval', inputSchema: object({}), run: () => kids().map((k) => ({ name: k.name, spare: k.spare / 100, goals: k.goals.filter((g) => !g.bought).map((g) => ({ name: g.name, saved: g.saved / 100, price: g.price / 100 })), jobs_to_approve: k.jobs.filter((j) => j.state === 'done').map((j) => j.name) })) },
    { name: 'add_job', description: 'Add a paid job for a child by name; pays is in cents', inputSchema: object({ child: { type: 'string' }, name: { type: 'string' }, pays: { type: 'integer' } }, ['child', 'name', 'pays']), run: (a) => { const k = kids().find((x) => x.name.toLowerCase() === String(a.child).toLowerCase()); must(k, 'No child by that name', 404); run('INSERT INTO jobs(id,kid,name,pays) VALUES(?,?,?,?)', id(), k.id, str(a.name, 'Job', 60), int(a.pays, 'Pays', 1, 1e6)); return { added: a.name } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kidcoin is running: http://localhost:${await build().listen()}`)
