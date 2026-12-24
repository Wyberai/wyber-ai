// Dropzone Kids: pickup without the doubt. Children in the club, who may
// collect each one, a parent saying they are on the way, and a handover that
// only goes to a named person who gives the family's pickup word.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, word TEXT NOT NULL, care TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, child TEXT NOT NULL REFERENCES children(id), name TEXT NOT NULL, relation TEXT NOT NULL, phone TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, child TEXT NOT NULL, date TEXT NOT NULL, arrived INTEGER NOT NULL, coming INTEGER, eta TEXT NOT NULL DEFAULT '', by_ TEXT, collected INTEGER, staff TEXT NOT NULL DEFAULT '', refused INTEGER NOT NULL DEFAULT 0, UNIQUE(child, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'dropzone-kids', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3241), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Dropzone' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['club'] })
  const today = () => isoDay(now())
  const child = (cid) => { const c = get('SELECT * FROM children WHERE id=? AND off=0', String(cid)); must(c, 'Child not found', 404); return c }
  const visit = (cid) => get('SELECT * FROM visits WHERE child=? AND date=?', cid, today())
  const stageOf = (v) => (!v ? 'not in' : v.collected ? 'collected' : v.coming ? 'on way' : 'in club')
  const view = (c) => { const v = visit(c.id); return { id: c.id, token: c.token, name: c.name, care: c.care, people: all('SELECT id, name, relation, phone FROM people WHERE child=?', c.id), stage: stageOf(v), eta: v?.eta ?? '', arrived: v?.arrived ?? null, collected: v?.collected ?? null, by: v?.by_ ? get('SELECT name FROM people WHERE id=?', v.by_)?.name : null, staff: v?.staff ?? '' } }
  const children = () => all('SELECT * FROM children WHERE off=0 ORDER BY name').map(view)
  const arrive = (cid) => { const c = child(cid); must(!visit(c.id), 'Already signed in today', 409); run('INSERT INTO visits(id,child,date,arrived) VALUES(?,?,?,?)', id(), c.id, today(), now().getTime()) }
  // The handover needs a named person for this child and the right word.
  const collect = (cid, b, user) => { const c = child(cid), v = visit(c.id); must(v && !v.collected, 'Not in the club', 409); must(v.refused < 5, 'Too many wrong words today. The manager must release this child.', 429); const p = get('SELECT * FROM people WHERE id=? AND child=?', String(b.person), c.id); must(p, 'That person is not on the list', 403); if (String(b.word ?? '').trim().toLowerCase() !== c.word.toLowerCase()) { run('UPDATE visits SET refused=refused+1 WHERE id=?', v.id); audit(user.name, `wrong pickup word for ${c.name}`); must(false, 'That is not the pickup word', 403) } run('UPDATE visits SET collected=?, by_=?, staff=? WHERE id=?', now().getTime(), p.id, user.name, v.id); emit('child.collected', { child: c.name }) }
  const release = (cid, b, user) => tx(() => { const c = child(cid), v = visit(c.id); must(v && !v.collected, 'Not in the club', 409); const p = get('SELECT * FROM people WHERE id=? AND child=?', String(b.person), c.id); must(p, 'That person is not on the list', 403); run('UPDATE visits SET collected=?, by_=?, staff=? WHERE id=?', now().getTime(), p.id, user.name, v.id); audit(user.name, `released ${c.name} without the word: ${str(b.why, 'Why', 150)}`) })
  const addChild = (b) => tx(() => { const word = str(b.word, 'Pickup word', 30); must(word.length >= 3, 'A longer pickup word'); const i = id(); run('INSERT INTO children(id,token,name,word,care) VALUES(?,?,?,?,?)', i, id() + id(), str(b.name, 'Child', 60), word, text(b.care, 200)); return { id: i } })

  route('GET', '/api/club', 'staff', () => ({ club: setting('club'), children: children() }))
  route('POST', '/api/children', 'staff', ({ body }) => addChild(body))
  route('POST', '/api/children/:id/people', 'staff', ({ params, body, user }) => { const c = child(params.id); run('INSERT INTO people VALUES(?,?,?,?,?)', id(), c.id, str(body.name, 'Name', 60), str(body.relation, 'Relation', 30), text(body.phone, 30)); audit(user.name, `added a collector for ${c.name}`) })
  route('DELETE', '/api/people_/:id', 'staff', ({ params, user }) => { run('DELETE FROM people WHERE id=?', params.id); audit(user.name, 'removed a collector') })
  route('POST', '/api/children/:id/in', 'staff', ({ params }) => arrive(params.id))
  route('POST', '/api/children/:id/collect', 'staff', ({ params, body, user }) => collect(params.id, body, user))
  route('POST', '/api/children/:id/release', 'owner', ({ params, body, user }) => release(params.id, body, user))
  route('DELETE', '/api/children/:id', 'owner', ({ params, user }) => { const c = child(params.id); run('UPDATE children SET off=1 WHERE id=?', c.id); audit(user.name, `removed ${c.name}`) })
  route('GET', '/api/export', 'owner', () => ({ rows: [['date', 'child', 'arrived', 'collected', 'by', 'staff'], ...all('SELECT v.*, c.name child_name, p.name person FROM visits v JOIN children c ON c.id=v.child LEFT JOIN people p ON p.id=v.by_ ORDER BY v.date, c.name').map((v) => [v.date, v.child_name, new Date(v.arrived).toISOString(), v.collected ? new Date(v.collected).toISOString() : '', v.person ?? '', v.staff])] }))

  // The family's link: where their child is today, and "on my way". Never the word.
  const family = (token) => { const c = get('SELECT * FROM children WHERE token=? AND off=0', token); must(c, 'Not found', 404); return c }
  const familyView = (c) => { const v = view(c); return { club: setting('club'), name: c.name, stage: v.stage, eta: v.eta, by: v.by, collected: v.collected } }
  route('GET', '/api/public/family/:token', 'anyone', ({ params, req }) => { limit('drop:' + req.socket.remoteAddress, 60); return familyView(family(params.token)) })
  route('POST', '/api/public/family/:token/coming', 'anyone', ({ params, body, req }) => { limit('dropw:' + req.socket.remoteAddress, 20); const c = family(params.token), v = visit(c.id); must(v && !v.collected, 'Not in the club just now', 409); run('UPDATE visits SET coming=?, eta=? WHERE id=?', now().getTime(), `${int(body.minutes, 'Minutes', 1, 180)} min`, v.id); return familyView(c) })

  // The assistant sees who is where, never words or phone numbers.
  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'who_is_in', description: 'Children still in the club and whether someone is on the way', inputSchema: object({}), run: () => children().filter((c) => ['in club', 'on way'].includes(c.stage)).map(({ name, stage, eta }) => ({ name, stage, eta })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Dropzone Kids is running: http://localhost:${await build().listen()}`)
