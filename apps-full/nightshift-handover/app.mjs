// Nightshift Handover: what the next shift must know. Notes by area and priority,
// personal acknowledgement, actions carried over until closed, signed handovers.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS areas(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, area TEXT NOT NULL, priority TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'open', owner TEXT, closed_at INTEGER, outcome TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS acks(note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(note, who));
CREATE TABLE IF NOT EXISTS comments(note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS handovers(id TEXT PRIMARY KEY, at INTEGER NOT NULL, outgoing TEXT NOT NULL, summary TEXT NOT NULL, carried TEXT NOT NULL, incoming TEXT, accepted INTEGER);
`
export const PRIORITIES = ['urgent', 'important', 'for information']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'nightshift-handover', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3097), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { site: 'Northgate Depot' }); for (const a of ['Gate and security', 'Plant', 'Loading bay', 'Building']) run('INSERT OR IGNORE INTO areas VALUES(?)', a) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['site'] })

  const note = (n) => { const x = get('SELECT * FROM notes WHERE id=?', String(n)); must(x, 'Note not found', 404); return x }
  const shape = (n, me) => ({ ...n, acks: all('SELECT who, at FROM acks WHERE note=? ORDER BY at', n.id), comments: all('SELECT who, at, body FROM comments WHERE note=? ORDER BY at', n.id), seen: n.who === me || !!get('SELECT 1 FROM acks WHERE note=? AND who=?', n.id, me), hours: Math.round((now().getTime() - n.at) / 36e5) })
  const live = (me) => all("SELECT * FROM notes WHERE stage<>'closed' ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'important' THEN 1 ELSE 2 END, at DESC").map((n) => shape(n, me))
  const unread = (me) => live(me).filter((n) => !n.seen && n.priority !== 'for information')

  const write = (b, user) => { must(get('SELECT 1 FROM areas WHERE name=?', String(b.area)), 'Choose an area'); must(PRIORITIES.includes(b.priority), 'Choose a priority'); const nid = id(); run('INSERT INTO notes(id,area,priority,title,body,who,at) VALUES(?,?,?,?,?,?,?)', nid, b.area, b.priority, str(b.title, 'Title', 120), str(b.body, 'Details', 3000), user.name, now().getTime()); if (b.priority === 'urgent') emit('note.urgent', { area: b.area, title: b.title }); return { id: nid } }
  const ack = (nid, user) => { const n = note(nid); run('INSERT OR IGNORE INTO acks VALUES(?,?,?)', n.id, user.name, now().getTime()); if (n.stage === 'open') run("UPDATE notes SET stage='acknowledged' WHERE id=?", n.id) }
  const take = (nid, user) => tx(() => { const n = note(nid); must(n.stage !== 'closed', 'Closed', 409); ack(n.id, user); run("UPDATE notes SET stage='acting', owner=? WHERE id=?", user.name, n.id) })
  const say = (nid, body, user) => { const n = note(nid); must(n.stage !== 'closed', 'Closed', 409); run('INSERT INTO comments VALUES(?,?,?,?)', n.id, user.name, now().getTime(), str(body, 'Comment', 1000)) }
  const close = (nid, outcome, user) => { const n = note(nid); must(n.stage !== 'closed', 'Already closed', 409); run("UPDATE notes SET stage='closed', closed_at=?, outcome=? WHERE id=?", now().getTime(), `${user.name}: ${str(outcome, 'What was done', 1000)}`, n.id); audit(user.name, `closed ${n.title}`) }
  // A handover cannot be given with urgent items you have not read yourself,
  // and the next person signs for everything still open.
  const hand = (b, user) => tx(() => { must(!get('SELECT 1 FROM handovers WHERE incoming IS NULL'), 'The last handover has not been accepted', 409); must(!live(user.name).some((n) => n.priority === 'urgent' && !n.seen), 'Read the urgent notes first', 409); const open = live(user.name).map((n) => n.id); run('INSERT INTO handovers(id,at,outgoing,summary,carried) VALUES(?,?,?,?,?)', id(), now().getTime(), user.name, str(b.summary, 'Summary', 2000), JSON.stringify(open)); emit('handover.given', { by: user.name, open: open.length }) })
  const accept = (hid, user) => tx(() => { const h = get('SELECT * FROM handovers WHERE id=? AND incoming IS NULL', String(hid)); must(h, 'Already accepted', 409); must(h.outgoing !== user.name, 'Someone else must accept it', 403); const missing = JSON.parse(h.carried).map((n) => shape(note(n), user.name)).filter((n) => n.stage !== 'closed' && n.priority !== 'for information' && !n.seen); must(!missing.length, `Acknowledge first: ${missing.map((n) => n.title).join(', ')}`, 409); run('UPDATE handovers SET incoming=?, accepted=? WHERE id=?', user.name, now().getTime(), h.id); audit(user.name, `accepted handover from ${h.outgoing}`) })
  const handovers = () => all('SELECT * FROM handovers ORDER BY at DESC LIMIT 20').map((h) => ({ ...h, carried: JSON.parse(h.carried).map((n) => { const x = note(n); return { title: x.title, priority: x.priority } }) }))

  route('GET', '/api/shift', 'staff', ({ user }) => ({ today: isoDay(now()), me: user.name, areas: all('SELECT name FROM areas ORDER BY name').map((a) => a.name), priorities: PRIORITIES, notes: live(user.name), unread: unread(user.name).length, handovers: handovers() }))
  route('GET', '/api/history', 'staff', ({ query, user }) => { const q = '%' + String(query.q ?? '').replace(/[%_]/g, '') + '%'; return all('SELECT * FROM notes WHERE title LIKE ? OR body LIKE ? OR area LIKE ? ORDER BY at DESC LIMIT 100', q, q, q).map((n) => shape(n, user.name)) })
  route('POST', '/api/notes', 'staff', ({ body, user }) => write(body, user))
  route('POST', '/api/notes/:id/ack', 'staff', ({ params, user }) => ack(params.id, user))
  route('POST', '/api/notes/:id/take', 'staff', ({ params, user }) => take(params.id, user))
  route('POST', '/api/notes/:id/comment', 'staff', ({ params, body, user }) => say(params.id, body.body, user))
  route('POST', '/api/notes/:id/close', 'staff', ({ params, body, user }) => close(params.id, body.outcome, user))
  route('POST', '/api/handovers', 'staff', ({ body, user }) => hand(body, user))
  route('POST', '/api/handovers/:id/accept', 'staff', ({ params, user }) => accept(params.id, user))
  route('POST', '/api/areas', 'owner', ({ body }) => { run('INSERT OR IGNORE INTO areas VALUES(?)', str(body.name, 'Area', 60)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_notes', description: 'Notes still open, urgent first', inputSchema: object({}), run: () => live('').map((n) => ({ area: n.area, priority: n.priority, title: n.title, stage: n.stage, owner: n.owner, hoursOpen: n.hours })) },
    { name: 'last_handover', description: 'The most recent handover summary', inputSchema: object({}), run: () => handovers()[0] ?? null },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Nightshift Handover is running: http://localhost:${await build().listen()}`)
