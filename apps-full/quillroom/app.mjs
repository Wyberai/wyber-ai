// Quillroom: proposals. Reusable sections, priced options the client can choose,
// internal review, a private link with a record of views, and acceptance.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS blocks(id TEXT PRIMARY KEY, title TEXT UNIQUE NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS proposals(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, n INTEGER NOT NULL, title TEXT NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'draft', sections TEXT NOT NULL, items TEXT NOT NULL, valid INTEGER NOT NULL, expires TEXT, author TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', accepted TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS views(id TEXT PRIMARY KEY, proposal TEXT NOT NULL REFERENCES proposals(id), at INTEGER NOT NULL);
`
export const totals = (items, chosen = null) => { const picked = items.filter((i, n) => !i.optional || (chosen ? chosen.includes(n) : false)); return { total: picked.reduce((a, i) => a + i.qty * i.price, 0), optional: items.filter((i) => i.optional).reduce((a, i) => a + i.qty * i.price, 0) } }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'quillroom', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3070), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { company: 'Meridian Studio', currency: 'USD' })
      if (process.env.SAMPLE !== 'off') for (const [bid, title, body] of [['about', 'Who we are', 'We are a small studio that designs and builds with the people who will use the work.'], ['way', 'How we work', 'We start with a short discovery, agree the scope in writing, then deliver in two week steps you can see.'], ['terms', 'Terms', 'Half on acceptance, half on delivery. Changes to scope are quoted before we do them.']]) run('INSERT OR IGNORE INTO blocks VALUES(?,?,?)', bid, title, body)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const proposal = (p) => { const x = get('SELECT * FROM proposals WHERE id=?', String(p)); must(x, 'Proposal not found', 404); return { ...x, sections: JSON.parse(x.sections), items: JSON.parse(x.items), accepted: x.accepted && JSON.parse(x.accepted) } }
  const expired = (p) => p.stage === 'sent' && p.expires < today()
  const shape = (p) => { const v = get('SELECT COUNT(*) n, MAX(at) last FROM views WHERE proposal=?', p.id); return { ...p, ...totals(p.items, p.accepted?.options), views: v.n, lastViewed: v.last, expired: expired(p) } }
  const list = () => all('SELECT id FROM proposals ORDER BY n DESC').map((x) => shape(proposal(x.id)))
  const cleanSections = (s) => { must(Array.isArray(s) && s.length && s.length <= 30, 'Add at least one section'); return s.map((x) => ({ title: str(x.title, 'Section title', 120), body: str(x.body, 'Section text', 10000) })) }
  const cleanItems = (l) => { must(Array.isArray(l) && l.length && l.length <= 50, 'Add at least one price line'); const out = l.map((x) => ({ name: str(x.name, 'Line', 200), qty: int(x.qty, 'Quantity', 1, 100000), price: int(x.price, 'Price', 0, 1e11), optional: !!x.optional })); must(out.some((x) => !x.optional), 'At least one line must be included'); return out }
  const fields = (b) => ({ title: str(b.title, 'Title', 160), client: str(b.client, 'Client', 120), email: email(b.email), valid: int(b.valid ?? 30, 'Days valid', 1, 365), sections: JSON.stringify(cleanSections(b.sections)), items: JSON.stringify(cleanItems(b.items)) })
  const create = (b, user) => tx(() => { const f = fields(b), pid = id(), n = get('SELECT COALESCE(MAX(n),100)+1 n FROM proposals').n; run('INSERT INTO proposals(id,token,n,title,client,email,sections,items,valid,author,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', pid, id() + id(), n, f.title, f.client, f.email, f.sections, f.items, f.valid, user.name, now().getTime()); return { id: pid } })
  const edit = (pid, b) => tx(() => { const p = proposal(pid); must(['draft', 'internal review'].includes(p.stage), 'It has been sent: recall it to change it', 409); const f = fields(b); run("UPDATE proposals SET title=?, client=?, email=?, sections=?, items=?, valid=?, stage='draft' WHERE id=?", f.title, f.client, f.email, f.sections, f.items, f.valid, p.id) })
  const submit = (pid) => { const p = proposal(pid); must(p.stage === 'draft', 'Not a draft', 409); run("UPDATE proposals SET stage='internal review', note='' WHERE id=?", p.id) }
  const review = (pid, b, user) => tx(() => { const p = proposal(pid); must(p.stage === 'internal review', 'Not waiting for review', 409); must(user.role === 'owner' || p.author !== user.name, 'Someone else must review your proposal', 403); if (!b.ok) { run("UPDATE proposals SET stage='draft', note=? WHERE id=?", str(b.note, 'What needs changing', 1000), p.id); return } run("UPDATE proposals SET stage='sent', expires=? WHERE id=?", addDays(today(), p.valid), p.id); notify(p.email, `${setting('company')}: ${p.title}`, `/?p=${p.token}`); audit(user.name, `sent proposal ${p.n}`) })
  const pull = (pid, user) => { const p = proposal(pid); must(p.stage === 'sent', 'Not out with the client', 409); run("UPDATE proposals SET stage='draft', expires=NULL WHERE id=?", p.id); audit(user.name, `recalled proposal ${p.n}`) }

  const byToken = (t) => { const x = get('SELECT id FROM proposals WHERE token=?', t); must(x, 'That link does not work', 404); const p = proposal(x.id); must(['sent', 'accepted', 'declined'].includes(p.stage), 'This proposal is being revised', 404); return p }
  const view = (p) => ({ company: setting('company'), currency: setting('currency'), title: p.title, client: p.client, number: p.n, sections: p.sections, items: p.items, stage: p.stage, expires: p.expires, expired: expired(p), accepted: p.accepted })
  const answer = (token, b) => tx(() => {
    const p = byToken(token)
    must(p.stage === 'sent', 'Already answered', 409)
    must(!expired(p), 'This offer has expired: ask us for a fresh one', 409)
    if (b.decline) { run("UPDATE proposals SET stage='declined', note=? WHERE id=?", str(b.decline, 'Reason', 500), p.id); emit('proposal.declined', { number: p.n }); return }
    const options = [...new Set(Array.isArray(b.options) ? b.options : [])]
    must(options.every((n) => Number.isInteger(n) && p.items[n]?.optional), 'Unknown option')
    // The total is worked out here, never taken from the client's browser.
    const record = { name: str(b.name, 'Your name', 120), options, total: totals(p.items, options).total, date: today() }
    run("UPDATE proposals SET stage='accepted', accepted=? WHERE id=?", JSON.stringify(record), p.id)
    emit('proposal.accepted', { number: p.n, total: record.total })
    notify(p.email, `Accepted: ${p.title}`, `Thank you, ${record.name}.`)
  })
  const pipeline = () => { const l = list(); const sum = (f) => l.filter(f).reduce((a, p) => a + p.total, 0); const won = l.filter((p) => p.stage === 'accepted').length, closed = won + l.filter((p) => p.stage === 'declined' || p.expired).length; return { waiting: sum((p) => p.stage === 'sent' && !p.expired), won: sum((p) => p.stage === 'accepted'), winRate: closed ? Math.round(won / closed * 100) : null } }

  route('GET', '/api/proposals', 'staff', () => ({ proposals: list(), pipeline: pipeline(), blocks: all('SELECT * FROM blocks ORDER BY title') }))
  route('GET', '/api/proposals/:id', 'staff', ({ params }) => shape(proposal(params.id)))
  route('POST', '/api/proposals', 'staff', ({ body, user }) => create(body, user))
  route('POST', '/api/proposals/:id/edit', 'staff', ({ params, body }) => edit(params.id, body))
  route('POST', '/api/proposals/:id/submit', 'staff', ({ params }) => submit(params.id))
  route('POST', '/api/proposals/:id/review', 'staff', ({ params, body, user }) => review(params.id, body, user))
  route('POST', '/api/proposals/:id/recall', 'staff', ({ params, user }) => pull(params.id, user))
  route('POST', '/api/blocks', 'staff', ({ body }) => { run('INSERT INTO blocks VALUES(?,?,?) ON CONFLICT(title) DO UPDATE SET body=excluded.body', id(), str(body.title, 'Title', 120), str(body.body, 'Text', 10000)) })
  route('GET', '/api/public/p/:token', 'anyone', ({ params, req }) => { limit('p:' + req.socket.remoteAddress, 60); const p = byToken(params.token); run('INSERT INTO views VALUES(?,?,?)', id(), p.id, now().getTime()); return view(p) })
  route('POST', '/api/public/p/:token', 'anyone', ({ params, body, req }) => { limit('answer:' + req.socket.remoteAddress, 20); answer(params.token, body); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'proposals', description: 'Proposals with stage, total (cents) and views', inputSchema: object({}), run: () => list().map((p) => ({ number: p.n, title: p.title, client: p.client, stage: p.stage, total: p.total, views: p.views, expired: p.expired })) },
    { name: 'pipeline', description: 'Value waiting and won, and win rate', inputSchema: object({}), run: () => pipeline() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Quillroom is running: http://localhost:${await build().listen()}`)
