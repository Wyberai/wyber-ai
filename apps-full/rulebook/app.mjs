// Rulebook: policies. Versions, approval by someone else, publishing, personal
// read-and-confirm records per version, and review dates.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS staff(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, team TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS policies(id TEXT PRIMARY KEY, title TEXT UNIQUE NOT NULL, team TEXT NOT NULL DEFAULT '', months INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'drafting', draft TEXT NOT NULL, author TEXT NOT NULL, live INTEGER, review TEXT);
CREATE TABLE IF NOT EXISTS versions(policy TEXT NOT NULL REFERENCES policies(id), v INTEGER NOT NULL, body TEXT NOT NULL, change TEXT NOT NULL, approved_by TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(policy, v));
CREATE TABLE IF NOT EXISTS reads(policy TEXT NOT NULL, v INTEGER NOT NULL, person TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL, typed TEXT NOT NULL, PRIMARY KEY(policy, v, person));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'rulebook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3081), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Larkfield Care' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company'] })
  const today = () => isoDay(now())

  const policy = (p) => { const x = get('SELECT * FROM policies WHERE id=?', String(p)); must(x, 'Policy not found', 404); return x }
  const audience = (p) => all("SELECT * FROM staff WHERE active=1 AND (?='' OR team=?) ORDER BY name", p.team, p.team)
  const readers = (p) => { const due = p.live ? audience(p) : []; const done = new Map(all('SELECT person, at FROM reads WHERE policy=? AND v=?', p.id, p.live ?? 0).map((r) => [r.person, r.at])); return due.map((s) => ({ id: s.id, name: s.name, team: s.team, at: done.get(s.id) ?? null })) }
  const addMonths = (date, m) => { const d = new Date(date + 'T12:00:00Z'), dom = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + m); if (d.getUTCDate() !== dom) d.setUTCDate(0); return d.toISOString().slice(0, 10) }
  const shape = (p) => { const r = readers(p); const status = p.stage === 'published' && p.review <= today() ? 'due review' : p.stage; return { ...p, status, total: r.length, confirmed: r.filter((x) => x.at).length } }
  const policies = () => all('SELECT * FROM policies ORDER BY title').map(shape)

  const create = (b, user) => tx(() => { const title = str(b.title, 'Title', 120); must(!get('SELECT 1 FROM policies WHERE title=?', title), 'A policy has that title', 409); const pid = id(); run('INSERT INTO policies(id,title,team,months,draft,author) VALUES(?,?,?,?,?,?)', pid, title, text(b.team, 40), int(b.months ?? 12, 'Review every (months)', 1, 60), str(b.body, 'Wording', 100000), user.name); return { id: pid } })
  const revise = (pid, body, user) => tx(() => { const p = policy(pid); must(p.stage !== 'approval', 'It is waiting for approval', 409); run("UPDATE policies SET draft=?, author=?, stage='drafting' WHERE id=?", str(body, 'Wording', 100000), user.name, p.id) })
  const submit = (pid) => { const p = policy(pid); must(p.stage === 'drafting', 'Nothing new to approve', 409); run("UPDATE policies SET stage='approval' WHERE id=?", p.id) }
  // Publishing makes a new version, so everyone confirms the new wording again.
  const publish = (pid, b, user) => tx(() => {
    const p = policy(pid); must(p.stage === 'approval', 'Not waiting for approval', 409); must(p.author !== user.name || user.role === 'owner', 'Someone else must approve it', 403)
    const v = (p.live ?? 0) + 1
    run('INSERT INTO versions VALUES(?,?,?,?,?,?)', p.id, v, p.draft, str(b.change, 'What changed', 300), user.name, today())
    run("UPDATE policies SET stage='published', live=?, review=? WHERE id=?", v, addMonths(today(), p.months), p.id)
    for (const s of audience(p)) notify(s.email, `Please read: ${p.title}`, `/?me=${s.token}`)
    audit(user.name, `published ${p.title} v${v}`); emit('policy.published', { title: p.title, version: v })
  })
  const confirmStill = (pid, user) => { const p = policy(pid); must(p.stage === 'published', 'Not published', 409); run('UPDATE policies SET review=? WHERE id=?', addMonths(today(), p.months), p.id); audit(user.name, `reviewed ${p.title}, no change`) }
  const remind = (pid, user) => { const p = policy(pid); must(p.live, 'Not published', 409); const missing = readers(p).filter((r) => !r.at); must(missing.length, 'Everyone has confirmed', 409); for (const r of missing) { const s = get('SELECT * FROM staff WHERE id=?', r.id); notify(s.email, `Reminder: please read ${p.title}`, `/?me=${s.token}`) } audit(user.name, `reminded ${missing.length} about ${p.title}`); return { reminded: missing.length } }

  route('GET', '/api/library', 'staff', () => ({ policies: policies(), people: all('SELECT * FROM staff WHERE active=1 ORDER BY name') }))
  route('GET', '/api/policies/:id', 'staff', ({ params }) => { const p = policy(params.id); return { ...shape(p), readers: readers(p), versions: all('SELECT v, change, approved_by, date, body FROM versions WHERE policy=? ORDER BY v DESC', p.id) } })
  route('POST', '/api/policies', 'staff', ({ body, user }) => create(body, user))
  route('POST', '/api/policies/:id/revise', 'staff', ({ params, body, user }) => revise(params.id, body.body, user))
  route('POST', '/api/policies/:id/submit', 'staff', ({ params }) => submit(params.id))
  route('POST', '/api/policies/:id/publish', 'staff', ({ params, body, user }) => publish(params.id, body, user))
  route('POST', '/api/policies/:id/reviewed', 'owner', ({ params, user }) => confirmStill(params.id, user))
  route('POST', '/api/policies/:id/remind', 'staff', ({ params, user }) => remind(params.id, user))
  route('POST', '/api/team', 'owner', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM staff WHERE email=?', to), 'Already added', 409); run('INSERT INTO staff(id,token,name,email,team) VALUES(?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), to, str(body.team, 'Team', 40)) })
  route('POST', '/api/team/:id/leave', 'owner', ({ params, user }) => { const r = run('UPDATE staff SET active=0, token=? WHERE id=? AND active=1', id() + id(), params.id); must(r.changes, 'Not found', 404); audit(user.name, 'marked someone as left') })

  const byToken = (t) => { const s = get('SELECT * FROM staff WHERE token=? AND active=1', t); must(s, 'That link does not work', 404); return s }
  const mine = (s) => ({ company: setting('company'), name: s.name, policies: all("SELECT * FROM policies WHERE live IS NOT NULL AND (team='' OR team=?) ORDER BY title", s.team).map((p) => { const v = get('SELECT * FROM versions WHERE policy=? AND v=?', p.id, p.live); const read = get('SELECT at FROM reads WHERE policy=? AND v=? AND person=?', p.id, p.live, s.id); return { id: p.id, title: p.title, version: p.live, body: v.body, change: v.change, date: v.date, confirmedAt: read?.at ?? null } }) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 60); const s = byToken(params.token); const p = policy(body.policy); must(p.live && (!p.team || p.team === s.team), 'Policy not found', 404); must(body.version === p.live, 'A newer version has been published: reload', 409); must(str(body.typed, 'Your name', 120).toLowerCase() === s.name.toLowerCase(), 'Type your name as it appears above'); run('INSERT OR IGNORE INTO reads VALUES(?,?,?,?,?)', p.id, p.live, s.id, now().getTime(), body.typed.trim()); return mine(s) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'policies', description: 'Policies with status, review date and confirmations', inputSchema: object({}), run: () => policies().map((p) => ({ title: p.title, status: p.status, version: p.live, review: p.review, confirmed: `${p.confirmed}/${p.total}` })) },
    { name: 'not_yet_read', description: 'Who has not confirmed which policy', inputSchema: object({}), run: () => policies().filter((p) => p.live).map((p) => ({ title: p.title, missing: readers(p).filter((r) => !r.at).map((r) => r.name) })).filter((x) => x.missing.length) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Rulebook is running: http://localhost:${await build().listen()}`)
