// Loopback: product feedback. A public board with voting and duplicate merging,
// a roadmap, weighted demand, and everyone who asked told when it ships.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS ideas(id TEXT PRIMARY KEY, title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'under review', public INTEGER NOT NULL DEFAULT 0, effort INTEGER NOT NULL DEFAULT 3, reply TEXT NOT NULL DEFAULT '', merged_into TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS votes(idea_id TEXT NOT NULL REFERENCES ideas(id), email TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY(idea_id, email));
CREATE TABLE IF NOT EXISTS customers(email TEXT PRIMARY KEY, company TEXT NOT NULL, monthly INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
`
export const STAGES = ['under review', 'planned', 'building', 'released', 'declined']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'loopback', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3048), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { product: 'Your product', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['product', 'currency'] })

  const idea = (iid) => { const i = get('SELECT * FROM ideas WHERE id=?', String(iid)); must(i, 'Idea not found', 404); return i }
  // Demand counts people, and the monthly value of the customers among them.
  const shape = (i) => {
    const v = get('SELECT COUNT(*) votes, COALESCE(SUM(c.monthly),0) value FROM votes v LEFT JOIN customers c ON c.email=v.email WHERE idea_id=?', i.id)
    return { ...i, ...v, score: Math.round((v.votes * 10 + v.value / 1000) / i.effort * 10) / 10 }
  }
  const ideas = () => all('SELECT * FROM ideas WHERE merged_into IS NULL').map(shape).sort((a, b) => b.score - a.score || b.created - a.created)
  const vote = (iid, b) => { const i = idea(iid); must(!i.merged_into && !['released', 'declined'].includes(i.stage), 'Voting is closed on this one', 409); run('INSERT INTO votes VALUES(?,?,?,?) ON CONFLICT(idea_id,email) DO UPDATE SET note=CASE WHEN excluded.note<>\'\' THEN excluded.note ELSE votes.note END', i.id, email(b.email), text(b.note, 1000), now().getTime()) }
  function add(b, visible) {
    const iid = id()
    run('INSERT INTO ideas(id,title,detail,public,created) VALUES(?,?,?,?,?)', iid, str(b.title, 'The idea', 140), text(b.detail, 2000), visible ? 1 : 0, now().getTime())
    if (b.email) vote(iid, b)
    emit('idea.added', { title: b.title })
    return iid
  }
  const merge = (from, into, user) => tx(() => {
    const a = idea(from), b = idea(into)
    must(a.id !== b.id && !a.merged_into && !b.merged_into, 'Choose two separate ideas', 409)
    for (const v of all('SELECT * FROM votes WHERE idea_id=?', a.id)) run('INSERT OR IGNORE INTO votes VALUES(?,?,?,?)', b.id, v.email, v.note, v.at)
    run('DELETE FROM votes WHERE idea_id=?', a.id)
    run('UPDATE ideas SET merged_into=? WHERE id=?', b.id, a.id)
    audit(user.name, `merged "${a.title}" into "${b.title}"`)
  })
  const update = (iid, b, user) => tx(() => {
    const i = idea(iid)
    must(!i.merged_into, 'This was merged', 409)
    const stage = b.stage ?? i.stage
    must(STAGES.includes(stage), 'Unknown stage')
    const reply = b.reply != null ? text(b.reply, 2000) : i.reply
    must(stage !== 'declined' || reply, 'Tell people why it will not happen')
    const visible = b.public != null ? (b.public ? 1 : 0) : i.public
    run('UPDATE ideas SET stage=?, public=?, effort=?, reply=? WHERE id=?', stage, visible, b.effort != null ? int(b.effort, 'Effort', 1, 8) : i.effort, reply, i.id)
    // Telling people is the point: everyone who asked hears once when it changes.
    if (stage !== i.stage && ['planned', 'released', 'declined'].includes(stage)) {
      for (const v of all('SELECT email FROM votes WHERE idea_id=?', i.id)) notify(v.email, `${setting('product')}: ${i.title} is ${stage}`, reply || `You asked for this. It is now ${stage}.`)
      if (stage === 'released') run('INSERT INTO releases VALUES(?,?,?,?)', id(), i.title, reply || i.detail, now().getTime())
      emit('idea.' + stage, { title: i.title })
    }
    if (stage !== i.stage) audit(user.name, `${i.title}: ${stage}`)
  })
  const detail = (iid) => { const i = idea(iid); return { ...shape(i), voters: all('SELECT v.email, v.note, c.company, c.monthly FROM votes v LEFT JOIN customers c ON c.email=v.email WHERE idea_id=? ORDER BY c.monthly DESC, v.at', i.id) } }

  route('GET', '/api/ideas', 'staff', ideas)
  route('GET', '/api/ideas/:id', 'staff', ({ params }) => detail(params.id))
  route('POST', '/api/ideas', 'staff', ({ body }) => tx(() => ({ id: add(body, false) })))
  route('POST', '/api/ideas/:id/vote', 'staff', ({ params, body }) => vote(params.id, body))
  route('PATCH', '/api/ideas/:id', 'staff', ({ params, body, user }) => update(params.id, body, user))
  route('POST', '/api/ideas/:id/merge', 'staff', ({ params, body, user }) => merge(params.id, body.into, user))
  route('GET', '/api/customers', 'owner', () => all('SELECT * FROM customers ORDER BY monthly DESC'))
  route('POST', '/api/customers', 'owner', ({ body }) => { run('INSERT INTO customers VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET company=excluded.company, monthly=excluded.monthly', email(body.email), str(body.company, 'Company', 120), int(body.monthly, 'Monthly value', 0, 1e10)) })

  // The public board shows counts only: never who voted or what they pay.
  const who = (req) => createHash('sha256').update(req.socket.remoteAddress ?? '').digest('hex').slice(0, 12)
  const board = () => ({ product: setting('product'), ideas: all('SELECT * FROM ideas WHERE public=1 AND merged_into IS NULL').map((i) => ({ id: i.id, title: i.title, detail: i.detail, stage: i.stage, reply: i.reply, votes: get('SELECT COUNT(*) n FROM votes WHERE idea_id=?', i.id).n })).sort((a, b) => b.votes - a.votes), releases: all('SELECT title, body, at FROM releases ORDER BY at DESC LIMIT 10') })
  route('GET', '/api/public/board', 'anyone', board)
  route('POST', '/api/public/ideas', 'anyone', ({ body, req }) => { limit('idea:' + who(req), 5); must(body.email, 'Leave your email so we can tell you'); tx(() => add(body, false)); return { ok: true } })
  route('POST', '/api/public/ideas/:id/vote', 'anyone', ({ params, body, req }) => { limit('vote:' + who(req), 30); must(idea(params.id).public, 'Idea not found', 404); tx(() => vote(params.id, body)); return board() })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'ideas', description: 'Ideas ranked by demand against effort', inputSchema: object({}), run: () => ideas() },
    { name: 'idea', description: 'One idea with who asked and why', inputSchema: object({ ideaId: s }, ['ideaId']), run: (a) => detail(a.ideaId) },
    { name: 'log_feedback', description: 'Record what a customer asked for: title, detail, email', inputSchema: object({ title: s, detail: s, email: s }, ['title', 'email']), run: (a) => tx(() => ({ id: add(a, false) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Loopback is running: http://localhost:${await build().listen()}`)
