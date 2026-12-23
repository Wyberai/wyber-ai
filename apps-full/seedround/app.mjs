// Seedround: raising a round. Investor pipeline with follow-ups, commitments
// against the target and dilution, monthly updates and a data room you can watch.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS investors(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, firm TEXT NOT NULL DEFAULT '', email TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'target', amount INTEGER NOT NULL DEFAULT 0, next TEXT NOT NULL DEFAULT '', next_on TEXT, owner_id TEXT, updates INTEGER NOT NULL DEFAULT 1, access INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS touches(id TEXT PRIMARY KEY, investor_id TEXT NOT NULL REFERENCES investors(id), note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, name TEXT NOT NULL, link TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS views(id TEXT PRIMARY KEY, investor_id TEXT NOT NULL, document_id TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS updates(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, asks TEXT NOT NULL DEFAULT '', sent_at INTEGER, recipients INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
`
export const STAGES = ['target', 'intro', 'meeting', 'diligence', 'committed', 'passed']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'seedround', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3040), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Your company', currency: 'USD', target: '100000000', premoney: '600000000' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'target', 'premoney'] })
  const today = () => isoDay(now())

  const investor = (iid) => { const i = get('SELECT * FROM investors WHERE id=?', String(iid)); must(i, 'Investor not found', 404); return i }
  const shape = ({ token, ...i }) => ({ ...i, late: !['committed', 'passed'].includes(i.stage) && !!i.next_on && i.next_on < today(), cold: !['target', 'committed', 'passed'].includes(i.stage) && (get('SELECT MAX(at) t FROM touches WHERE investor_id=?', i.id).t ?? 0) < now().getTime() - 14 * 864e5, views: get('SELECT COUNT(*) n FROM views WHERE investor_id=?', i.id).n })
  const investors = () => all('SELECT * FROM investors ORDER BY next_on IS NULL, next_on, name').map(shape)
  const touch = (iid, note, who) => run('INSERT INTO touches VALUES(?,?,?,?,?)', id(), iid, note, who, now().getTime())
  const add = (b, user) => tx(() => {
    const to = email(b.email)
    must(!get('SELECT 1 FROM investors WHERE email=?', to), 'That address is already in the list', 409)
    const iid = id()
    run('INSERT INTO investors(id,token,name,firm,email,owner_id) VALUES(?,?,?,?,?,?)', iid, id() + id(), str(b.name, 'Name', 120), text(b.firm, 120), to, user.id)
    return { id: iid }
  })
  // A live conversation must always have a next step, and a commitment an amount.
  const move = (iid, b, user) => tx(() => {
    const i = investor(iid)
    must(STAGES.includes(b.stage), 'Unknown stage')
    const amount = b.amount != null ? int(b.amount, 'Amount', 0, 1e12) : i.amount
    let next = text(b.next ?? i.next, 200), on = b.nextOn ? day(b.nextOn) : i.next_on
    if (['committed', 'passed'].includes(b.stage)) { next = ''; on = null }
    else if (b.stage !== 'target') must(next && on && on >= today(), 'Set the next step and a date for it')
    must(b.stage !== 'committed' || amount > 0, 'How much are they committing?')
    run('UPDATE investors SET stage=?, amount=?, next=?, next_on=? WHERE id=?', b.stage, amount, next, on, i.id)
    if (b.stage !== i.stage) { touch(i.id, `Moved from ${i.stage} to ${b.stage}`, user.name); audit(user.name, `${i.name}: ${b.stage}`) }
    if (b.stage === 'committed' && i.stage !== 'committed') emit('investor.committed', { name: i.name, amount })
  })
  const round = () => {
    const rows = all('SELECT stage, amount FROM investors')
    const sum = (s) => rows.filter((r) => r.stage === s).reduce((t, r) => t + r.amount, 0)
    const target = Number(setting('target')), pre = Number(setting('premoney')), committed = sum('committed')
    const raise = Math.max(committed, target)
    return { target, committed, inDiligence: sum('diligence'), premoney: pre, dilution: Math.round(raise / (pre + raise) * 1000) / 10, counts: Object.fromEntries(STAGES.map((s) => [s, rows.filter((r) => r.stage === s).length])) }
  }
  const send = (uid, user) => tx(() => {
    const u = get('SELECT * FROM updates WHERE id=?', uid)
    must(u, 'Update not found', 404)
    must(!u.sent_at, 'Already sent', 409)
    const to = all("SELECT * FROM investors WHERE updates=1 AND stage<>'passed'")
    must(to.length, 'Nobody is on the list', 409)
    for (const i of to) notify(i.email, `${setting('company')}: ${u.title}`, `${u.body}${u.asks ? '\n\nHow you can help:\n' + u.asks : ''}\n\nStop these updates: /?room=${i.token}`)
    run('UPDATE updates SET sent_at=?, recipients=? WHERE id=?', now().getTime(), to.length, u.id)
    audit(user.name, `sent update "${u.title}" to ${to.length}`)
    return { recipients: to.length }
  })

  route('GET', '/api/investors', 'staff', investors)
  route('GET', '/api/investors/:id', 'staff', ({ params }) => { const i = investor(params.id); return { ...shape(i), token: i.token, touches: all('SELECT note, who, at FROM touches WHERE investor_id=? ORDER BY at DESC, rowid DESC', i.id), seen: all('SELECT d.name, v.at FROM views v LEFT JOIN documents d ON d.id=v.document_id WHERE investor_id=? ORDER BY v.at DESC LIMIT 30', i.id) } })
  route('POST', '/api/investors', 'staff', ({ body, user }) => add(body, user))
  route('POST', '/api/investors/:id/move', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/investors/:id/touch', 'staff', ({ params, body, user }) => touch(investor(params.id).id, str(body.note, 'Note', 2000), user.name))
  route('POST', '/api/investors/:id/access', 'owner', ({ params, body, user }) => { const i = investor(params.id); run('UPDATE investors SET access=? WHERE id=?', body.on ? 1 : 0, i.id); audit(user.name, `${body.on ? 'opened' : 'closed'} the data room for ${i.name}`); if (body.on) notify(i.email, `${setting('company')} data room`, `Your private link: /?room=${i.token}`) })
  route('GET', '/api/round', 'staff', round)
  route('GET', '/api/documents', 'staff', () => all('SELECT d.*, (SELECT COUNT(*) FROM views v WHERE v.document_id=d.id) views FROM documents d ORDER BY name'))
  route('POST', '/api/documents', 'owner', ({ body }) => { const link = str(body.link, 'Link', 500); must(/^https?:\/\//.test(link), 'The link must start with http:// or https://'); run('INSERT INTO documents VALUES(?,?,?)', id(), str(body.name, 'Name', 120), link) })
  route('DELETE', '/api/documents/:id', 'owner', ({ params }) => { run('DELETE FROM documents WHERE id=?', params.id) })
  route('GET', '/api/updates', 'staff', () => all('SELECT * FROM updates ORDER BY created DESC'))
  route('POST', '/api/updates', 'staff', ({ body }) => { const uid = id(); run('INSERT INTO updates(id,title,body,asks,created) VALUES(?,?,?,?,?)', uid, str(body.title, 'Title', 160), str(body.body, 'Update', 8000), text(body.asks, 2000), now().getTime()); return { id: uid } })
  route('POST', '/api/updates/:id/send', 'owner', ({ params, user }) => { must(!user.viaKey, 'Sending is done by a person', 403); return send(params.id, user) })

  const byToken = (t) => { const i = get('SELECT * FROM investors WHERE token=?', t); must(i, 'That link does not work', 404); return i }
  route('GET', '/api/public/room/:token', 'anyone', ({ params }) => { const i = byToken(params.token); if (i.access) run('INSERT INTO views VALUES(?,?,NULL,?)', id(), i.id, now().getTime()); return { company: setting('company'), name: i.name, access: !!i.access, updates: !!i.updates, documents: i.access ? all('SELECT id, name FROM documents ORDER BY name') : [], sent: i.access ? all('SELECT title, body, sent_at FROM updates WHERE sent_at IS NOT NULL ORDER BY sent_at DESC LIMIT 6') : [] } })
  route('POST', '/api/public/room/:token', 'anyone', ({ params, body }) => tx(() => {
    const i = byToken(params.token)
    if (body.stop) { run('UPDATE investors SET updates=0 WHERE id=?', i.id); return { stopped: true } }
    must(i.access, 'Access has been closed', 403)
    const d = get('SELECT * FROM documents WHERE id=?', String(body.document))
    must(d, 'Document not found', 404)
    run('INSERT INTO views VALUES(?,?,?,?)', id(), i.id, d.id, now().getTime())
    emit('document.viewed', { investor: i.name, document: d.name })
    return { link: d.link }
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'pipeline', description: 'Investors with stage, amount in cents, next step and whether it is late', inputSchema: object({}), run: () => investors() },
    { name: 'round_status', description: 'Target, committed, in diligence and dilution', inputSchema: object({}), run: () => round() },
    { name: 'log_contact', description: 'Add a note about an investor', inputSchema: object({ investorId: s, note: s }, ['investorId', 'note']), run: (a, _c, user) => { touch(investor(a.investorId).id, str(a.note, 'Note', 2000), user.name); return { ok: true } } },
    { name: 'draft_update', description: 'Save a draft investor update; a person sends it', inputSchema: object({ title: s, body: s }, ['title', 'body']), run: (a) => { const uid = id(); run('INSERT INTO updates(id,title,body,created) VALUES(?,?,?,?)', uid, str(a.title, 'Title', 160), str(a.body, 'Update', 8000), now().getTime()); return { id: uid } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Seedround is running: http://localhost:${await build().listen()}`)
