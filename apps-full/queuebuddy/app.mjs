// Queuebuddy: take a number, go for coffee. Visitors join from their phone and
// watch their place with a wait worked out from how fast the queue has really
// moved; staff call, serve and mark no-shows.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS lines_(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, letter TEXT NOT NULL, minutes INTEGER NOT NULL, open INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, line TEXT NOT NULL, date TEXT NOT NULL, number INTEGER NOT NULL, name TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', joined INTEGER NOT NULL, called INTEGER, done INTEGER, desk TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'queuebuddy', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3231), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { place: 'Queuebuddy' }); if (!all('SELECT 1 FROM lines_').length) run('INSERT INTO lines_(id,name,letter,minutes) VALUES(?,?,?,?)', id(), 'Front desk', 'A', 5) } })
  const { route, all, get, run, tx, emit, now, limit } = app
  const { setting } = common(app, { editable: ['place'] })
  const today = () => isoDay(now())
  const ms = () => now().getTime()
  const line = (lid) => { const l = get('SELECT * FROM lines_ WHERE id=?', String(lid)); must(l, 'Queue not found', 404); return l }
  const code = (t) => line(t.line).letter + String(t.number).padStart(3, '0')
  // Minutes per person from today's last ten served, or the owner's figure.
  const pace = (l) => { const done = all("SELECT called, done FROM tickets WHERE line=? AND date=? AND state='served' AND done IS NOT NULL ORDER BY done DESC LIMIT 10", l.id, today()); return done.length < 3 ? l.minutes : Math.max(1, Math.round(done.reduce((s, t) => s + (t.done - t.called), 0) / done.length / 60000)) }
  const waiting = (lid) => all("SELECT * FROM tickets WHERE line=? AND date=? AND state='waiting' ORDER BY number", lid, today())
  const lines = () => all('SELECT * FROM lines_ ORDER BY rowid').map((l) => ({ ...l, pace: pace(l), waiting: waiting(l.id).map((t) => ({ id: t.id, code: code(t), name: t.name, minutes: Math.round((ms() - t.joined) / 60000) })), called: all("SELECT * FROM tickets WHERE line=? AND date=? AND state='called' ORDER BY called DESC", l.id, today()).map((t) => ({ id: t.id, code: code(t), name: t.name, desk: t.desk })), served: get("SELECT COUNT(*) n FROM tickets WHERE line=? AND date=? AND state='served'", l.id, today()).n, noShows: get("SELECT COUNT(*) n FROM tickets WHERE line=? AND date=? AND state='gone'", l.id, today()).n }))
  const join_ = (lid, name) => tx(() => { const l = line(lid); must(l.open, 'This queue is closed just now', 409); must(waiting(l.id).length < 200, 'The queue is full', 409); const number = get('SELECT COALESCE(MAX(number),0)+1 n FROM tickets WHERE line=? AND date=?', l.id, today()).n; const token = id() + id(); run('INSERT INTO tickets(id,token,line,date,number,name,joined) VALUES(?,?,?,?,?,?,?)', id(), token, l.id, today(), number, text(name, 40), ms()); return { token } })
  const callNext = (lid, desk) => tx(() => { const t = waiting(line(lid).id)[0]; must(t, 'Nobody is waiting', 409); run("UPDATE tickets SET state='called', called=?, desk=? WHERE id=?", ms(), text(desk, 30), t.id); emit('ticket.called', { code: code(t) }); return { code: code(t) } })
  const move = (tid, what) => { const t = get('SELECT * FROM tickets WHERE id=? AND date=?', String(tid), today()); must(t, 'Ticket not found', 404); if (what === 'served') { must(t.state === 'called', 'Call them first', 409); run("UPDATE tickets SET state='served', done=? WHERE id=?", ms(), t.id) } else if (what === 'gone') { must(t.state === 'called', 'Call them first', 409); run("UPDATE tickets SET state='gone', done=? WHERE id=?", ms(), t.id) } else { must(what === 'back' && ['called', 'gone'].includes(t.state), 'Cannot put that back', 409); run("UPDATE tickets SET state='waiting', called=NULL, done=NULL WHERE id=?", t.id) } }

  route('GET', '/api/queues', 'staff', () => ({ place: setting('place'), lines: lines() }))
  route('POST', '/api/lines_', 'owner', ({ body }) => { const letter = str(body.letter, 'Letter', 1).toUpperCase(); must(/^[A-Z]$/.test(letter), 'One letter'); run('INSERT INTO lines_(id,name,letter,minutes) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET letter=excluded.letter, minutes=excluded.minutes', id(), str(body.name, 'Queue', 40), letter, int(body.minutes, 'Minutes each', 1, 240)) })
  route('POST', '/api/lines_/:id/open', 'staff', ({ params }) => { run('UPDATE lines_ SET open=1-open WHERE id=?', line(params.id).id) })
  route('POST', '/api/lines_/:id/next', 'staff', ({ params, body }) => callNext(params.id, body.desk))
  route('POST', '/api/lines_/:id/walkin', 'staff', ({ params, body }) => { join_(params.id, body.name) })
  route('POST', '/api/tickets/:id/:what', 'staff', ({ params }) => move(params.id, params.what))

  const ticketView = (token) => { const t = get('SELECT * FROM tickets WHERE token=?', token); must(t && t.date === today(), 'That ticket has run out', 404); const l = line(t.line); const ahead = t.state === 'waiting' ? waiting(l.id).filter((x) => x.number < t.number).length : 0; return { place: setting('place'), line: l.name, code: code(t), state: t.state, desk: t.desk, ahead, wait: t.state === 'waiting' ? (ahead + 1) * pace(l) : 0, now: get("SELECT number FROM tickets WHERE line=? AND date=? AND state IN ('called','served') ORDER BY called DESC LIMIT 1", l.id, today())?.number ?? null } }
  route('GET', '/api/public/lines', 'anyone', ({ req }) => { limit('qview:' + req.socket.remoteAddress, 120); return { place: setting('place'), lines: all('SELECT * FROM lines_ WHERE open=1 ORDER BY rowid').map((l) => ({ id: l.id, name: l.name, waiting: waiting(l.id).length, wait: (waiting(l.id).length + 1) * pace(l) })) } })
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('qjoin:' + req.socket.remoteAddress, 6); return join_(body.line, body.name) })
  route('GET', '/api/public/ticket/:token', 'anyone', ({ params, req }) => { limit('qt:' + req.socket.remoteAddress, 200); return ticketView(params.token) })
  route('POST', '/api/public/ticket/:token/leave', 'anyone', ({ params, req }) => { limit('qleave:' + req.socket.remoteAddress, 20); const v = ticketView(params.token); must(['waiting', 'called'].includes(v.state), 'Already done', 409); run("UPDATE tickets SET state='left', done=? WHERE token=?", ms(), params.token); return ticketView(params.token) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'queue_status', description: 'How many are waiting, the pace and today’s served and no-shows for each queue', inputSchema: object({}), run: () => lines().map(({ name, open, waiting: w, pace: p, served, noShows }) => ({ queue: name, open: !!open, waiting: w.length, minutes_each: p, served, no_shows: noShows })) },
    { name: 'call_next', description: 'Call the next ticket in a queue by name', inputSchema: object({ queue: { type: 'string' } }, ['queue']), run: (a) => { const l = lines().find((x) => x.name.toLowerCase() === String(a.queue).toLowerCase()); must(l, 'No queue by that name', 404); return callNext(l.id, '') } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Queuebuddy is running: http://localhost:${await build().listen()}`)
