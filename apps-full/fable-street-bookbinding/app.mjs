// Fable Street Bookbinding: your pages, sewn and covered. Projects are described,
// quoted with a sample, approved along with the exact lettering, taken in by the
// bench in order and finished to a real date.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, kind TEXT NOT NULL, cover TEXT NOT NULL, copies INTEGER NOT NULL, pages INTEGER NOT NULL, detail TEXT NOT NULL, lettering TEXT NOT NULL, needed TEXT, state TEXT NOT NULL DEFAULT 'asked', price INTEGER, hours REAL, sample TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0, received TEXT, ready TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, who TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
`
export const KINDS = ['Thesis binding', 'Guest book', 'Photo album', 'Family recipes', 'Repair a spine', 'Journal set', 'Presentation box', 'Gilt lettering']
export const COVERS = ['Cloth', 'Leather', 'Paper']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fable-street-bookbinding', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3360), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { bindery: 'Fable Street Bookbinding', currency: 'GBP', hoursPerDay: '6' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['bindery', 'currency', 'hoursPerDay'] })
  const today = () => isoDay(now())
  const weekend = (d) => [0, 6].includes(new Date(d + 'T12:00:00').getDay())
  // Work booked on the bench, in hours, turned into a working date.
  const queue = () => get("SELECT COALESCE(SUM(hours),0) n FROM projects WHERE state='bench'").n
  const dateFor = (hours) => { let left = Math.max(1, Math.ceil(hours / Number(setting('hoursPerDay')))); let d = today(); while (left) { d = addDays(d, 1); if (!weekend(d)) left-- } return d }
  const project = (pid) => { const p = get('SELECT * FROM projects WHERE id=?', String(pid)); must(p, 'Not found', 404); return p }
  const talk = (p) => all('SELECT who, body, at FROM messages WHERE project=? ORDER BY at, rowid', p.id)
  const ask = (b) => tx(() => { must(KINDS.includes(b.kind), 'What shall we make?'); must(COVERS.includes(b.cover), 'Cloth, leather or paper?'); const token = id() + id(), mail = email(b.email), needed = b.needed ? day(b.needed) : null; must(!needed || needed > today(), 'Needed by a future date'); run('INSERT INTO projects(id,token,name,email,kind,cover,copies,pages,detail,lettering,needed,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, b.kind, b.cover, int(b.copies || 1, 'Copies', 1, 200), int(b.pages || 0, 'Pages', 0, 2000), str(b.detail, 'Describe the book', 1500), text(b.lettering, 200), needed, now().getTime()); notify(mail, 'We have your project', `Your page: /?project=${token}`); emit('project.asked', { kind: b.kind }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = project(pid)
    must(!['gone', 'declined'].includes(p.state), 'This project is closed', 409)
    if (b.what === 'quote') { must(['asked', 'quoted'].includes(p.state), 'Already approved', 409); const hours = Number(b.hours); must(hours > 0 && hours <= 500, 'Bench hours, up to 500'); run("UPDATE projects SET price=?, hours=?, sample=?, state='quoted' WHERE id=?", int(b.price, 'Price', 100, 1e8), hours, str(b.sample, 'Sample: materials you propose', 600), p.id); notify(p.email, 'Your quote and sample', `If approved today it would be ready about ${dateFor(queue() + hours)}.`) }
    else if (b.what === 'received') { must(p.state === 'approved', 'Waiting for approval', 409); must(p.paid * 2 >= p.price, 'Half is needed first', 409); const ready = dateFor(queue() + p.hours); run("UPDATE projects SET state='bench', received=?, ready=? WHERE id=?", today(), ready, p.id); notify(p.email, 'On the bench', `Ready about ${ready}.`) }
    else if (b.what === 'payment') { must(p.price && !['asked', 'quoted'].includes(p.state), 'Nothing agreed yet', 409); run('UPDATE projects SET paid=paid+? WHERE id=?', int(b.amount, 'Amount', 1, p.price - p.paid), p.id) }
    else if (b.what === 'finished') { must(p.state === 'bench', 'Not on the bench', 409); run("UPDATE projects SET state='finished' WHERE id=?", p.id); notify(p.email, 'Your book is finished', 'Pay the balance and collect, or we post it.') }
    else if (b.what === 'out') { must(p.state === 'finished', 'Not finished', 409); must(p.paid === p.price, 'Balance owing', 409); run("UPDATE projects SET state='gone' WHERE id=?", p.id) }
    else if (b.what === 'decline') { must(['asked', 'quoted'].includes(p.state), 'Too late to decline', 409); run("UPDATE projects SET state='declined' WHERE id=?", p.id); notify(p.email, 'About your project', str(b.why, 'Why', 400)) }
    else { must(b.what === 'say', 'Unknown action'); const body = str(b.body, 'Message', 1000); run('INSERT INTO messages VALUES(?,?,?,?)', p.id, 'bindery', body, now().getTime()); notify(p.email, 'A question about your book', body) }
    audit(user.name, `${b.what} ${p.name}`)
  })
  const own = (token) => { const p = get('SELECT * FROM projects WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ bindery: setting('bindery'), currency: setting('currency'), name: p.name, kind: p.kind, cover: p.cover, copies: p.copies, detail: p.detail, lettering: p.lettering, state: p.state, price: p.price, paid: p.paid, sample: p.sample, ready: p.ready, about: p.state === 'quoted' ? dateFor(queue() + p.hours) : null, talk: talk(p) })

  route('GET', '/api/public/bindery', 'anyone', () => ({ bindery: setting('bindery'), currency: setting('currency'), kinds: KINDS, covers: COVERS, next: dateFor(queue() + 6) }))
  route('POST', '/api/public/projects', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/project/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/project/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const p = own(params.token); tx(() => {
    if (body.what === 'say') run('INSERT INTO messages VALUES(?,?,?,?)', p.id, 'you', str(body.body, 'Message', 1000), now().getTime())
    else { must(body.what === 'approve' && p.state === 'quoted', 'Nothing to approve', 409); const lettering = text(body.lettering, 200); must(!p.lettering && !lettering || body.proofed === true || body.proofed === 'on', 'Please confirm the lettering letter by letter'); run("UPDATE projects SET state='approved', lettering=? WHERE id=?", lettering, p.id); emit('quote.approved', {}) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', () => ({ currency: setting('currency'), queue: queue(), next: dateFor(queue() + 6), projects: all("SELECT * FROM projects WHERE state NOT IN ('gone','declined') ORDER BY CASE state WHEN 'bench' THEN 0 ELSE 1 END, COALESCE(ready, needed, '9999'), at").map(({ token, ...p }) => ({ ...p, talk: talk(p), late: !!p.needed && !!p.ready && p.ready > p.needed })) }))
  route('POST', '/api/projects/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'bench_queue', description: 'Hours on the bench and when new work could be ready', inputSchema: object({ hours: { type: 'number' } }), run: (a) => ({ hours_queued: queue(), ready_about: dateFor(queue() + (Number(a.hours) || 6)) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fable Street Bookbinding is running: http://localhost:${await build().listen()}`)
