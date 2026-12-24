// Minutely: meetings that end in actions. Agenda, decisions, actions with one
// owner and a date, acceptance, carry over into the next meeting and follow-through.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS people_list(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS meetings(id TEXT PRIMARY KEY, title TEXT NOT NULL, series TEXT NOT NULL, date TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', closed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS agenda(id TEXT PRIMARY KEY, meeting TEXT NOT NULL REFERENCES meetings(id), topic TEXT NOT NULL, minutes INTEGER NOT NULL, decision TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS actions(n INTEGER PRIMARY KEY AUTOINCREMENT, meeting TEXT NOT NULL REFERENCES meetings(id), what TEXT NOT NULL, owner TEXT NOT NULL REFERENCES people_list(id), due TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'raised', done_on TEXT, moved INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'minutely', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3076), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { team: 'Operations team' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['team'] })
  const today = () => isoDay(now())

  const meeting = (m) => { const x = get('SELECT * FROM meetings WHERE id=?', String(m)); must(x, 'Meeting not found', 404); return x }
  const action = (n) => { const x = get('SELECT * FROM actions WHERE n=?', Number(n)); must(x, 'Action not found', 404); return x }
  const open = (m) => { const x = meeting(m); must(!x.closed, 'The minutes are closed', 409); return x }
  const rows = (where, ...args) => all(`SELECT a.*, p.name ownerName, m.title meeting_title, m.series, m.date FROM actions a JOIN people_list p ON p.id=a.owner JOIN meetings m ON m.id=a.meeting WHERE ${where} ORDER BY a.due, a.n`, ...args).map((a) => ({ ...a, late: a.stage !== 'done' && a.due < today() }))
  const LIVE = "a.stage IN ('raised','accepted','in progress')"
  const score = () => all('SELECT p.id, p.name, COUNT(a.n) total, COALESCE(SUM(a.stage=\'done\' AND a.done_on<=a.due),0) ontime, COALESCE(SUM(a.stage=\'done\'),0) done, COALESCE(SUM(a.stage<>\'done\' AND a.due<?),0) late FROM people_list p LEFT JOIN actions a ON a.owner=p.id GROUP BY p.id ORDER BY p.name', today())
  const full = (mid) => { const m = meeting(mid); return { ...m, agenda: all('SELECT * FROM agenda WHERE meeting=? ORDER BY rowid', m.id), actions: rows('a.meeting=?', m.id), carried: rows(`${LIVE} AND m.series=? AND m.id<>? AND m.created<?`, m.series, m.id, m.created) } }

  const create = (b) => tx(() => { const title = str(b.title, 'Title', 120), mid = id(); run('INSERT INTO meetings(id,title,series,date,created) VALUES(?,?,?,?,?)', mid, title, str(b.series || title, 'Series', 120), day(b.date), now().getTime() + get('SELECT COUNT(*) n FROM meetings').n); return { id: mid } })
  const addAction = (mid, b) => tx(() => { const m = open(mid); const p = get('SELECT * FROM people_list WHERE id=?', String(b.owner)); must(p, 'Every action needs one owner'); const due = day(b.due); must(due >= m.date, 'Due on or after the meeting'); run('INSERT INTO actions(meeting,what,owner,due) VALUES(?,?,?,?)', m.id, str(b.what, 'Action', 300), p.id, due) })
  const advance = (n, to, note, by) => tx(() => {
    const a = action(n), path = { raised: ['accepted'], accepted: ['in progress', 'done'], 'in progress': ['done'] }
    must(path[a.stage]?.includes(to), `Cannot go from ${a.stage} to ${to}`, 409)
    run('UPDATE actions SET stage=?, done_on=?, note=COALESCE(NULLIF(?,\'\'),note) WHERE n=?', to, to === 'done' ? today() : null, text(note, 500), a.n)
    audit(by, `action ${a.n}: ${to}`); if (to === 'done') emit('action.done', { number: a.n })
  })
  // A date can move, but the move is counted and needs a reason.
  const move = (n, due, reason, by) => tx(() => { const a = action(n); must(a.stage !== 'done', 'Already done', 409); const d = day(due); must(d >= today() && d !== a.due, 'Pick a new date from today'); run('UPDATE actions SET due=?, moved=moved+1, note=? WHERE n=?', d, str(reason, 'Why it moved', 300), a.n); audit(by, `moved action ${a.n} to ${d}`) })
  const close = (mid, user) => tx(() => { const m = open(mid); const acts = rows('a.meeting=?', m.id); must(acts.length || all('SELECT 1 FROM agenda WHERE meeting=? AND decision<>\'\'', m.id).length, 'Record a decision or an action first', 409); run('UPDATE meetings SET closed=1 WHERE id=?', m.id); for (const p of all('SELECT DISTINCT p.* FROM actions a JOIN people_list p ON p.id=a.owner WHERE a.meeting=?', m.id)) notify(p.email, `Your actions from ${m.title}`, `${acts.filter((a) => a.owner === p.id).map((a) => `- ${a.what} (by ${a.due})`).join('\n')}\n\n/?mine=${p.token}`); audit(user.name, `closed minutes: ${m.title}`); emit('minutes.published', { title: m.title }) })

  route('GET', '/api/board', 'staff', () => ({ today: today(), meetings: all('SELECT m.*, (SELECT COUNT(*) FROM actions WHERE meeting=m.id) actions FROM meetings m ORDER BY date DESC, created DESC LIMIT 40'), open: rows(LIVE), people: all('SELECT * FROM people_list ORDER BY name'), score: score() }))
  route('GET', '/api/meetings/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/meetings', 'staff', ({ body }) => create(body))
  route('POST', '/api/meetings/:id/agenda', 'staff', ({ params, body }) => { const m = open(params.id); run('INSERT INTO agenda(id,meeting,topic,minutes) VALUES(?,?,?,?)', id(), m.id, str(body.topic, 'Topic', 200), int(body.minutes ?? 10, 'Minutes', 1, 600)) })
  route('POST', '/api/agenda/:id/decision', 'staff', ({ params, body }) => { const i = get('SELECT * FROM agenda WHERE id=?', params.id); must(i, 'Item not found', 404); open(i.meeting); run('UPDATE agenda SET decision=? WHERE id=?', text(body.decision, 1000), i.id) })
  route('POST', '/api/meetings/:id/notes', 'staff', ({ params, body }) => { const m = open(params.id); run('UPDATE meetings SET notes=? WHERE id=?', text(body.notes, 20000), m.id) })
  route('POST', '/api/meetings/:id/actions', 'staff', ({ params, body }) => addAction(params.id, body))
  route('POST', '/api/meetings/:id/close', 'staff', ({ params, user }) => close(params.id, user))
  route('POST', '/api/actions/:n/stage', 'staff', ({ params, body, user }) => advance(params.n, body.stage, body.note, user.name))
  route('POST', '/api/actions/:n/move', 'staff', ({ params, body, user }) => move(params.n, body.due, body.reason, user.name))
  route('POST', '/api/team', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM people_list WHERE email=?', to), 'Already added', 409); run('INSERT INTO people_list VALUES(?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), to) })

  const byToken = (t) => { const p = get('SELECT * FROM people_list WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const mine = (p) => ({ team: setting('team'), today: today(), name: p.name, actions: rows('a.owner=? AND (a.stage<>\'done\' OR a.done_on>=?)', p.id, addDays(today(), -14)).map((a) => ({ n: a.n, what: a.what, due: a.due, stage: a.stage, late: a.late, meeting: a.meeting_title })) })
  route('GET', '/api/public/mine/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/mine/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 60); const p = byToken(params.token); const a = action(body.n); must(a.owner === p.id, 'Not your action', 404); if (body.due) move(a.n, body.due, body.reason, p.name); else advance(a.n, body.stage, body.note, p.name); return mine(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_actions', description: 'Actions not yet done, with owner and lateness', inputSchema: object({}), run: () => rows(LIVE).map((a) => ({ number: a.n, what: a.what, owner: a.ownerName, due: a.due, stage: a.stage, late: a.late, meeting: a.meeting_title })) },
    { name: 'follow_through', description: 'Per person: done, on time and late', inputSchema: object({}), run: () => score().map(({ id: _, ...r }) => r) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Minutely is running: http://localhost:${await build().listen()}`)
