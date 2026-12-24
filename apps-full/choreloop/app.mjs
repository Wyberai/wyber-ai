// Choreloop: fair shares at home. Jobs with how often and how much effort, each
// time given to whoever has done least lately, people away are skipped, swaps
// can be taken up, and everyone can see the split.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS chores(id TEXT PRIMARY KEY, name TEXT NOT NULL, every INTEGER NOT NULL, effort INTEGER NOT NULL, next TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS turns(id TEXT PRIMARY KEY, chore TEXT NOT NULL REFERENCES chores(id), person TEXT NOT NULL, due TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'to do', done TEXT, up INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS away(person TEXT PRIMARY KEY, until TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'choreloop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3207), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Our place' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['home'], onRemove: (pid) => run("DELETE FROM turns WHERE person=? AND state<>'done'", pid) })
  const today = () => isoDay(now())
  const people = () => all('SELECT id, name FROM users WHERE active=1 ORDER BY rowid')
  const here_ = (pid, date) => !(get('SELECT until FROM away WHERE person=?', pid)?.until >= date)
  // Effort carried in the last four weeks, counting what is still waiting.
  const load = (pid) => get("SELECT COALESCE(SUM(c.effort),0) n FROM turns t JOIN chores c ON c.id=t.chore WHERE t.person=? AND (t.state<>'done' OR t.done>=?)", pid, addDays(today(), -28)).n
  const pick = (date, not) => { const able = people().filter((p) => here_(p.id, date)); const pool = able.length ? able : people(); const others = pool.filter((p) => p.id !== not); return (others.length ? others : pool).map((p, i) => ({ ...p, load: load(p.id), i })).sort((a, b) => a.load - b.load || a.i - b.i)[0] }
  // One open turn per chore, made when its day is within a week.
  const plan = () => tx(() => { if (!people().length) return; for (const c of all('SELECT * FROM chores WHERE off=0 AND next<=?', addDays(today(), 7))) { if (get("SELECT 1 FROM turns WHERE chore=? AND state<>'done'", c.id)) continue; const due = c.next < today() ? today() : c.next; const previous = get('SELECT person FROM turns WHERE chore=? ORDER BY rowid DESC LIMIT 1', c.id)?.person; run('INSERT INTO turns(id,chore,person,due) VALUES(?,?,?,?)', id(), c.id, pick(due, previous).id, due) } })
  const turns = () => all("SELECT t.*, c.name chore_name, c.effort, c.every, u.name person_name FROM turns t JOIN chores c ON c.id=t.chore JOIN users u ON u.id=t.person WHERE t.state<>'done' AND c.off=0 ORDER BY t.due, c.name").map((t) => ({ ...t, late: t.due < today() }))
  const board = (user) => { plan(); return { home: setting('home'), today: today(), me: user.id, turns: turns(), chores: all('SELECT * FROM chores WHERE off=0 ORDER BY name'), split: people().map((p) => ({ name: p.name, effort: get("SELECT COALESCE(SUM(c.effort),0) n FROM turns t JOIN chores c ON c.id=t.chore WHERE t.person=? AND t.state='done' AND t.done>=?", p.id, addDays(today(), -28)).n, away: get('SELECT until FROM away WHERE person=? AND until>=?', p.id, today())?.until ?? null, id: p.id })), recent: all("SELECT c.name chore_name, u.name person_name, t.done FROM turns t JOIN chores c ON c.id=t.chore JOIN users u ON u.id=t.person WHERE t.state='done' ORDER BY t.done DESC, t.rowid DESC LIMIT 15") } }
  const turn = (tid) => { const t = get("SELECT * FROM turns WHERE id=? AND state<>'done'", String(tid)); must(t, 'That turn is finished', 409); return t }
  const act = (tid, name, user) => tx(() => { const t = turn(tid); if (name === 'take') { must(t.person !== user.id, 'It is already yours', 409); must(t.up, 'They have not offered it', 409); run('UPDATE turns SET person=?, up=0 WHERE id=?', user.id, t.id) } else { must(t.person === user.id || user.role === 'owner', 'That is someone else’s job', 403); if (name === 'start') { must(t.state === 'to do', 'Already started', 409); run("UPDATE turns SET state='doing' WHERE id=?", t.id) } else if (name === 'offer') run('UPDATE turns SET up=? WHERE id=?', t.up ? 0 : 1, t.id); else { must(name === 'done', 'Unknown action'); const c = get('SELECT * FROM chores WHERE id=?', t.chore); run("UPDATE turns SET state='done', done=?, up=0 WHERE id=?", today(), t.id); run('UPDATE chores SET next=? WHERE id=?', addDays(today(), c.every), c.id); emit('chore.done', { chore: c.name, by: user.name }) } } })
  const addChore = (b) => { const next = b.first ? day(b.first) : today(); must(next >= today(), 'Start today or later'); run('INSERT INTO chores(id,name,every,effort,next) VALUES(?,?,?,?,?)', id(), str(b.name, 'Job', 60), int(b.every, 'Every how many days', 1, 365), int(b.effort, 'Effort', 1, 5), next) }
  const goAway = (user, b) => tx(() => { if (!b.until) { run('DELETE FROM away WHERE person=?', user.id); return } const until = day(b.until); must(until >= today() && until <= addDays(today(), 90), 'Within three months'); run('INSERT INTO away VALUES(?,?) ON CONFLICT(person) DO UPDATE SET until=excluded.until', user.id, until); for (const t of all("SELECT * FROM turns WHERE person=? AND state='to do' AND due<=?", user.id, until)) { const to = pick(t.due, user.id); if (to.id !== user.id) run('UPDATE turns SET person=?, up=0 WHERE id=?', to.id, t.id) } })

  route('GET', '/api/board', 'staff', ({ user }) => board(user))
  route('POST', '/api/turns/:id/:action', 'staff', ({ params, user }) => act(params.id, params.action, user))
  route('POST', '/api/chores', 'staff', ({ body }) => addChore(body))
  route('DELETE', '/api/chores/:id', 'owner', ({ params, user }) => { run('UPDATE chores SET off=1 WHERE id=?', params.id); audit(user.name, 'removed a chore') })
  route('POST', '/api/away', 'staff', ({ user, body }) => goAway(user, body))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'chores_due', description: 'Jobs waiting at home and whose turn each is', inputSchema: object({}), run: () => { plan(); return turns().map(({ chore_name, person_name, due, state, late }) => ({ chore: chore_name, who: person_name, due, state, late })) } },
    { name: 'add_chore', description: 'Add a repeating job', inputSchema: object({ name: { type: 'string' }, every: { type: 'number' }, effort: { type: 'number' } }, ['name', 'every', 'effort']), run: (a) => addChore(a) ?? { added: a.name } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Choreloop is running: http://localhost:${await build().listen()}`)
