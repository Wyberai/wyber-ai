// Spark Ideas: catch it before it goes. One box to capture, tags read from the
// text, ideas grown with next steps, linked to each other, resurfaced when they
// have been left alone, and shipped.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sparks(id TEXT PRIMARY KEY, person TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'caught', caught TEXT NOT NULL, touched TEXT NOT NULL, shipped TEXT, ref TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS steps(id TEXT PRIMARY KEY, spark TEXT NOT NULL REFERENCES sparks(id) ON DELETE CASCADE, what TEXT NOT NULL, done TEXT);
CREATE TABLE IF NOT EXISTS links(a TEXT NOT NULL REFERENCES sparks(id) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES sparks(id) ON DELETE CASCADE, PRIMARY KEY(a, b));
`
export const tagsOf = (body) => [...new Set((String(body).match(/#[\p{L}\p{N}_-]{2,30}/gu) ?? []).map((t) => t.slice(1).toLowerCase()))]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'spark-ideas', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3293), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { space: 'Spark Ideas' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['space'], onRemove: (pid) => { run('DELETE FROM sparks WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const view = (s) => ({ ...s, stage: s.state, tags: tagsOf(s.body), steps: all('SELECT id, what, done FROM steps WHERE spark=? ORDER BY rowid', s.id), links: all('SELECT x.id, x.body FROM links l JOIN sparks x ON x.id = CASE WHEN l.a=? THEN l.b ELSE l.a END WHERE l.a=? OR l.b=?', s.id, s.id, s.id) })
  const sparks = (pid) => all('SELECT * FROM sparks WHERE person=? ORDER BY touched DESC, rowid DESC', pid).map(view)
  // One old, unshipped idea a day, chosen by the date so it holds still.
  const resurface = (pid) => { const old = all("SELECT * FROM sparks WHERE person=? AND state<>'shipped' AND touched<=? ORDER BY touched, rowid", pid, addDays(today(), -14)); if (!old.length) return null; return view(old[Math.floor(Date.parse(today()) / 86400000) % old.length]) }
  const mine = (sid, pid) => { const s = get('SELECT * FROM sparks WHERE id=? AND person=?', String(sid), pid); must(s, 'Idea not found', 404); return s }
  const touch = (sid) => run('UPDATE sparks SET touched=? WHERE id=?', today(), sid)
  const capture = (b, pid) => { const ref = b.ref ? str(b.ref, 'Reference', 40) : null; if (ref && get('SELECT 1 FROM sparks WHERE ref=?', ref)) return; run('INSERT INTO sparks(id,person,body,caught,touched,ref) VALUES(?,?,?,?,?,?)', id(), pid, str(b.body, 'The idea', 1000), today(), today(), ref) }
  const step = (sid, b, pid) => tx(() => { const s = mine(sid, pid); if (b.tick) { const st = get('SELECT * FROM steps WHERE id=? AND spark=?', String(b.tick), s.id); must(st, 'Step not found', 404); run('UPDATE steps SET done=? WHERE id=?', st.done ? null : today(), st.id) } else { run('INSERT INTO steps(id,spark,what) VALUES(?,?,?)', id(), s.id, str(b.what, 'Next step', 150)); if (s.state === 'caught') run("UPDATE sparks SET state='growing' WHERE id=?", s.id) } touch(s.id) })

  route('GET', '/api/ideas', 'staff', ({ user }) => ({ today: today(), sparks: sparks(user.id), resurface: resurface(user.id) }))
  route('POST', '/api/sparks', 'staff', ({ body, user }) => capture(body, user.id))
  route('POST', '/api/sparks/:id', 'staff', ({ params, body, user }) => { const s = mine(params.id, user.id); run('UPDATE sparks SET body=?, touched=? WHERE id=?', str(body.body, 'The idea', 1000), today(), s.id) })
  route('POST', '/api/sparks/:id/step', 'staff', ({ params, body, user }) => step(params.id, body, user.id))
  route('POST', '/api/sparks/:id/link', 'staff', ({ params, body, user }) => { const a = mine(params.id, user.id), b = mine(body.to, user.id); must(a.id !== b.id, 'Pick a different idea'); const [x, y] = [a.id, b.id].sort(); if (!run('DELETE FROM links WHERE a=? AND b=?', x, y).changes) run('INSERT INTO links VALUES(?,?)', x, y) })
  route('POST', '/api/sparks/:id/ship', 'staff', ({ params, body, user }) => { const s = mine(params.id, user.id); if (body.undo) return run("UPDATE sparks SET state='growing', shipped=NULL, touched=? WHERE id=?", today(), s.id) && undefined; must(s.state !== 'shipped', 'Already shipped', 409); run("UPDATE sparks SET state='shipped', shipped=?, touched=? WHERE id=?", today(), today(), s.id) })
  route('DELETE', '/api/sparks/:id', 'staff', ({ params, user }) => { run('DELETE FROM sparks WHERE id=?', mine(params.id, user.id).id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['caught', 'state', 'idea', 'tags', 'steps', 'shipped'], ...sparks(user.id).map((s) => [s.caught, s.state, s.body, s.tags.join(' '), s.steps.map((x) => `${x.done ? '[x]' : '[ ]'} ${x.what}`).join('; '), s.shipped ?? ''])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'catch_idea', description: 'Save a new idea, with #tags in the text if wanted', inputSchema: object({ body: { type: 'string' } }, ['body']), run: (a) => { capture({ body: a.body }, owner()); return { caught: true } } },
    { name: 'search_ideas', description: 'Search the owner’s ideas by word or tag', inputSchema: object({ q: { type: 'string' } }, ['q']), run: (a) => { const q = String(a.q).toLowerCase().replace(/^#/, ''); return sparks(owner()).filter((s) => s.body.toLowerCase().includes(q) || s.tags.includes(q)).slice(0, 20).map((s) => ({ idea: s.body, state: s.state, caught: s.caught, open_steps: s.steps.filter((x) => !x.done).map((x) => x.what) })) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Spark Ideas is running: http://localhost:${await build().listen()}`)
