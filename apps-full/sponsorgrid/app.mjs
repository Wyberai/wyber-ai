// Sponsorgrid: event sponsorship. Packages with limited slots that cannot be
// oversold, a pipeline, deliverables per signed sponsor, payments and a prospectus.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS packages(id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, slots INTEGER NOT NULL, benefits TEXT NOT NULL, rank INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sponsors(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, company TEXT NOT NULL, contact TEXT NOT NULL, email TEXT NOT NULL, package_id TEXT REFERENCES packages(id), value INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'prospect', paid INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, sponsor_id TEXT NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE, title TEXT NOT NULL, due TEXT NOT NULL, theirs INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, answer TEXT NOT NULL DEFAULT '');
`
const STAGES = ['prospect', 'pitched', 'verbal', 'signed', 'lost']

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sponsorgrid', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3016), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { event: 'Northlight Summit', date: addDays(isoDay(new Date()), 90), currency: 'USD', goal: '6000000', about: 'Two days for people building better places to work.' })
      if (process.env.SAMPLE === 'off') return
      for (const [i, name, price, slots, benefits] of [[1, 'Headline', 2000000, 1, 'Name on the event\nKeynote slot\n10 passes'], [2, 'Gold', 800000, 3, 'Stand in the main hall\n5 passes'], [3, 'Silver', 350000, 6, 'Logo on site and web\n2 passes'], [4, 'Coffee partner', 150000, 2, 'Branded coffee points']]) run('INSERT OR IGNORE INTO packages VALUES(?,?,?,?,?,?)', 'p' + i, name, price, slots, benefits, i)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['event', 'date', 'currency', 'goal', 'about'] })
  const today = () => isoDay(now())

  const packages = () => all('SELECT p.*, (SELECT COUNT(*) FROM sponsors s WHERE s.package_id=p.id AND s.stage=\'signed\') taken FROM packages p ORDER BY rank, price DESC').map((p) => ({ ...p, left: p.slots - p.taken }))
  const sponsor = (sid) => { const s = get('SELECT s.*, p.name package FROM sponsors s LEFT JOIN packages p ON p.id=s.package_id WHERE s.id=?', String(sid)); must(s, 'Sponsor not found', 404); return s }
  const list = () => all('SELECT s.id, s.company, s.contact, s.email, s.package_id packageId, p.name package, s.value, s.stage, s.paid, (SELECT COUNT(*) FROM tasks t WHERE t.sponsor_id=s.id AND t.done=0) openTasks FROM sponsors s LEFT JOIN packages p ON p.id=s.package_id ORDER BY s.value DESC')

  function add(body, stage = 'prospect') {
    const sid = id()
    const p = body.packageId ? get('SELECT * FROM packages WHERE id=?', String(body.packageId)) : null
    must(!body.packageId || p, 'Choose a package')
    run('INSERT INTO sponsors(id,token,company,contact,email,package_id,value,stage,note,created) VALUES(?,?,?,?,?,?,?,?,?,?)', sid, id() + id(), str(body.company, 'Company', 120), str(body.contact, 'Contact', 120), email(body.email), p?.id ?? null, int(body.value ?? p?.price ?? 0, 'Value', 0, 1e9), stage, text(body.note, 2000), now().getTime())
    return { id: sid }
  }
  const change = (sid, body, user) => tx(() => {
    const s = sponsor(sid)
    const stage = body.stage ?? s.stage
    must(STAGES.includes(stage), 'Unknown stage')
    const pid = body.packageId === undefined ? s.package_id : body.packageId || null
    const p = pid ? packages().find((x) => x.id === pid) : null
    must(!pid || p, 'Choose a package')
    must(s.stage !== 'signed' || stage === 'signed' || s.paid === 0, 'Money has been received; refund it first', 409)
    if (stage === 'signed') {
      must(p, 'Pick a package before signing', 409)
      must(s.stage === 'signed' && s.package_id === p.id || p.left > 0, `${p.name} is sold out`, 409)
    }
    const value = body.value === undefined ? (body.packageId !== undefined && p ? p.price : s.value) : int(body.value, 'Value', 0, 1e9)
    must(value >= s.paid, 'The value cannot be less than what has been paid')
    run('UPDATE sponsors SET stage=?, package_id=?, value=? WHERE id=?', stage, pid, value, s.id)
    if (stage === 'signed' && s.stage !== 'signed') {
      const date = setting('date')
      for (const [title, before, theirs] of [['Send your logo', 60, 1], ['Send 50-word description', 45, 1], ['Add to website', 40, 0], ['Name your attendees', 14, 1], ['Confirm stand and passes', 10, 0]]) if (!get('SELECT 1 FROM tasks WHERE sponsor_id=? AND title=?', s.id, title)) run('INSERT INTO tasks(id,sponsor_id,title,due,theirs) VALUES(?,?,?,?,?)', id(), s.id, title, addDays(date, -before), theirs)
      notify(s.email, `Welcome to ${setting('event')}`, `Your sponsor page: /?sponsor=${s.token}`)
      audit(user.name, `${s.company} signed (${p.name})`)
      emit('sponsor.signed', { company: s.company, package: p.name, value })
    }
    if (stage !== 'signed' && s.stage === 'signed') run('DELETE FROM tasks WHERE sponsor_id=?', s.id)
  })
  function pay(sid, amount, user) {
    const s = sponsor(sid)
    must(s.stage === 'signed', 'Only signed sponsors pay', 409)
    const n = int(amount, 'Amount', -1e9, 1e9)
    must(n !== 0 && s.paid + n >= 0 && s.paid + n <= s.value, 'That is more than is owed or was received')
    run('UPDATE sponsors SET paid=paid+? WHERE id=?', n, s.id)
    audit(user.name, `${n > 0 ? 'payment from' : 'refund to'} ${s.company}`)
  }
  const report = () => {
    const rows = list()
    const sum = (stage) => rows.filter((r) => r.stage === stage).reduce((n, r) => n + r.value, 0)
    return { goal: Number(setting('goal')), signed: sum('signed'), verbal: sum('verbal'), pitched: sum('pitched'), received: rows.reduce((n, r) => n + r.paid, 0),
      late: all("SELECT t.title, t.due, t.theirs, s.company, s.id sponsorId FROM tasks t JOIN sponsors s ON s.id=t.sponsor_id WHERE t.done=0 AND t.due<? ORDER BY t.due", today()) }
  }
  const tasks = (sid) => all('SELECT id, title, due, theirs, done, answer FROM tasks WHERE sponsor_id=? ORDER BY due', sid)

  route('GET', '/api/sponsors', 'staff', list)
  route('POST', '/api/sponsors', 'staff', ({ body }) => add(body))
  route('GET', '/api/sponsors/:id', 'staff', ({ params }) => { const s = sponsor(params.id); return { ...s, tasks: tasks(s.id) } })
  route('PATCH', '/api/sponsors/:id', 'staff', ({ params, body, user }) => change(params.id, body, user))
  route('POST', '/api/sponsors/:id/payments', 'owner', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/sponsors/:id/tasks', 'staff', ({ params, body }) => { run('INSERT INTO tasks(id,sponsor_id,title,due,theirs) VALUES(?,?,?,?,?)', id(), sponsor(params.id).id, str(body.title, 'Task', 160), day(body.due), body.theirs && body.theirs !== 'false' ? 1 : 0) })
  route('PATCH', '/api/tasks/:id', 'staff', ({ params, body }) => { run('UPDATE tasks SET done=? WHERE id=?', body.done ? 1 : 0, params.id) })
  route('GET', '/api/packages', 'staff', packages)
  const pack = (b) => [str(b.name, 'Name', 60), int(b.price, 'Price', 0, 1e9), int(b.slots, 'Slots', 1, 100), str(b.benefits, 'Benefits', 2000)]
  route('POST', '/api/packages', 'owner', ({ body }) => { run('INSERT INTO packages(id,name,price,slots,benefits,rank) VALUES(?,?,?,?,?,99)', id(), ...pack(body)) })
  route('PATCH', '/api/packages/:id', 'owner', ({ params, body }) => { const p = packages().find((x) => x.id === params.id); must(p, 'Package not found', 404); const f = pack(body); must(f[2] >= p.taken, `${p.taken} are already sold`, 409); run('UPDATE packages SET name=?,price=?,slots=?,benefits=? WHERE id=?', ...f, p.id) })
  route('GET', '/api/report', 'staff', report)

  route('GET', '/api/public/prospectus', 'anyone', () => ({ event: setting('event'), date: setting('date'), about: setting('about'), currency: setting('currency'), packages: packages().map(({ id: pid, name, price, benefits, left }) => ({ id: pid, name, price, benefits, left })) }))
  route('POST', '/api/public/enquire', 'anyone', ({ body, req }) => { limit('enquire:' + req.socket.remoteAddress, 6); add({ company: body.company, contact: body.contact, email: body.email, packageId: body.packageId, note: body.note }); emit('sponsor.enquiry', { company: body.company }); return { ok: true } })
  const byToken = (t) => { const s = get("SELECT id FROM sponsors WHERE token=? AND stage='signed'", t); must(s, 'That link does not match a sponsor', 404); return sponsor(s.id) }
  const portal = (s) => ({ event: setting('event'), date: setting('date'), currency: setting('currency'), company: s.company, package: s.package, value: s.value, paid: s.paid, benefits: get('SELECT benefits FROM packages WHERE id=?', s.package_id).benefits, tasks: tasks(s.id).filter((t) => t.theirs) })
  route('GET', '/api/public/sponsor/:token', 'anyone', ({ params }) => portal(byToken(params.token)))
  route('POST', '/api/public/sponsor/:token/tasks/:tid', 'anyone', ({ params, body, req }) => { limit('answer:' + req.socket.remoteAddress, 20); const s = byToken(params.token); const answer = str(body.answer, 'Your answer', 2000); must(run('UPDATE tasks SET answer=?, done=1 WHERE id=? AND sponsor_id=? AND theirs=1', answer, params.tid, s.id).changes, 'Task not found', 404); emit('sponsor.delivered', { company: s.company }); return portal(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'sponsors', description: 'Every sponsor with stage and value in cents', inputSchema: object({}), run: () => list() },
    { name: 'packages', description: 'Packages with slots left', inputSchema: object({}), run: () => packages() },
    { name: 'move_sponsor', description: 'Set stage: prospect, pitched, verbal, signed or lost', inputSchema: object({ id: s, stage: s }, ['id', 'stage']), run: (a, _, user) => { change(a.id, { stage: a.stage }, user); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sponsorgrid is running: http://localhost:${await build().listen()}`)
