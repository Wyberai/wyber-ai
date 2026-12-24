// Focusforest: one deep block at a time. Queue blocks of work, grow a tree for
// each one you finish, lose it if you give up, note what pulled you away, and
// see the forest and your best hours.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS blocks(id TEXT PRIMARY KEY, person TEXT NOT NULL, title TEXT NOT NULL, minutes INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued', started INTEGER, date TEXT, hour INTEGER, pulls TEXT NOT NULL DEFAULT '[]');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'focusforest', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3221), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Focusforest', dailyGoal: '4' }) })
  const { route, all, get, run, tx, emit, now } = app
  const { setting } = common(app, { editable: ['home', 'dailyGoal'], onRemove: (pid) => run('DELETE FROM blocks WHERE person=?', pid) })
  const today = () => isoDay(now())
  const view = (b) => ({ ...b, pulls: JSON.parse(b.pulls) })
  const block = (pid, bid) => { const b = get('SELECT * FROM blocks WHERE id=? AND person=?', String(bid), pid); must(b, 'Block not found', 404); return b }
  const queue = (pid, b) => { must(get("SELECT COUNT(*) n FROM blocks WHERE person=? AND state='queued'", pid).n < 30, 'Finish some first', 409); run('INSERT INTO blocks(id,person,title,minutes) VALUES(?,?,?,?)', id(), pid, str(b.title, 'What will you do', 80), int(b.minutes || 25, 'Minutes', 5, 180)) }
  const start = (pid, bid) => tx(() => { const b = block(pid, bid); must(b.state === 'queued', 'Already started', 409); must(!get("SELECT 1 FROM blocks WHERE person=? AND state='focusing'", pid), 'One block at a time', 409); run("UPDATE blocks SET state='focusing', started=?, date=?, hour=? WHERE id=?", now().getTime(), today(), now().getHours(), b.id) })
  // A tree only grows if the whole block was sat out.
  const finish = (pid, bid) => tx(() => { const b = block(pid, bid); must(b.state === 'focusing', 'Not running', 409); must(now().getTime() - b.started >= b.minutes * 60000 - 2000, 'Not time yet', 409); run("UPDATE blocks SET state='finished' WHERE id=?", b.id); emit('block.finished', { title: b.title, minutes: b.minutes }) })
  const giveUp = (pid, bid) => { const b = block(pid, bid); must(b.state === 'focusing', 'Not running', 409); run("UPDATE blocks SET state='withered' WHERE id=?", b.id) }
  const pull = (pid, bid, b) => { const x = block(pid, bid); must(x.state === 'focusing', 'Not running', 409); const list = JSON.parse(x.pulls); must(list.length < 30, 'That is a lot', 409); list.push(str(b.what, 'What was it', 80)); run('UPDATE blocks SET pulls=? WHERE id=?', JSON.stringify(list), x.id) }
  const forest = (pid) => { const done = all("SELECT * FROM blocks WHERE person=? AND state='finished' ORDER BY started", pid); const byHour = {}; for (const b of done) byHour[b.hour] = (byHour[b.hour] || 0) + b.minutes; const best = Object.entries(byHour).sort((a, b) => b[1] - a[1])[0]; let streak = 0; const did = (d) => done.some((b) => b.date === d); for (let d = did(today()) ? today() : addDays(today(), -1); did(d); d = addDays(d, -1)) streak++; const counts = {}; for (const b of all('SELECT pulls FROM blocks WHERE person=? AND date>=?', pid, addDays(today(), -29))) for (const p of JSON.parse(b.pulls)) counts[p.toLowerCase()] = (counts[p.toLowerCase()] || 0) + 1; return { trees: done.length, minutes: done.reduce((s, b) => s + b.minutes, 0), today: done.filter((b) => b.date === today()).length, goal: Number(setting('dailyGoal')), streak, bestHour: best ? Number(best[0]) : null, week: Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((date) => ({ date, minutes: done.filter((b) => b.date === date).reduce((s, b) => s + b.minutes, 0) })), grove: all("SELECT id, title, state, minutes FROM blocks WHERE person=? AND state IN ('finished','withered') ORDER BY started DESC LIMIT 36", pid), pulls: Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 5) } }

  route('GET', '/api/focus', 'staff', ({ user }) => ({ now: now().getTime(), blocks: all("SELECT * FROM blocks WHERE person=? AND state IN ('queued','focusing') ORDER BY state, rowid", user.id).map(view), forest: forest(user.id) }))
  route('POST', '/api/blocks', 'staff', ({ user, body }) => queue(user.id, body))
  route('POST', '/api/blocks/:id/start', 'staff', ({ user, params }) => start(user.id, params.id))
  route('POST', '/api/blocks/:id/finish', 'staff', ({ user, params }) => finish(user.id, params.id))
  route('POST', '/api/blocks/:id/giveup', 'staff', ({ user, params }) => giveUp(user.id, params.id))
  route('POST', '/api/blocks/:id/pull', 'staff', ({ user, params, body }) => pull(user.id, params.id, body))
  route('DELETE', '/api/blocks/:id', 'staff', ({ user, params }) => { const b = block(user.id, params.id); must(b.state === 'queued', 'Only queued blocks can be removed', 409); run('DELETE FROM blocks WHERE id=?', b.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'queue_block', description: 'Queue a focus block for the account owner', inputSchema: object({ title: { type: 'string' }, minutes: { type: 'integer' } }, ['title']), run: (a) => { queue(owner(), a); return { queued: a.title } } },
    { name: 'focus_report', description: 'The owner’s trees, minutes, streak and main distractions', inputSchema: object({}), run: () => { const { grove: _, ...f } = forest(owner()); return f } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Focusforest is running: http://localhost:${await build().listen()}`)
