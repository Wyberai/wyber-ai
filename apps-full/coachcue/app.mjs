// Coachcue: your plan in your pocket. The coach writes sessions for each
// athlete, the athlete sees what is next, starts it, ticks the parts, says how
// hard it felt, and the coach sees who is keeping up and who is overdoing it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, athlete TEXT NOT NULL, date TEXT NOT NULL, title TEXT NOT NULL, minutes INTEGER NOT NULL, parts TEXT NOT NULL, ticked TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL DEFAULT 'planned', effort INTEGER, took INTEGER, note TEXT NOT NULL DEFAULT '', reply TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'coachcue', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3218), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Coachcue' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => run("DELETE FROM sessions_ WHERE athlete=? AND state<>'completed'", pid) })
  const today = () => isoDay(now())
  const athletes = () => all('SELECT id, name, role FROM users WHERE active=1 ORDER BY name')
  const view = (s) => ({ ...s, parts: JSON.parse(s.parts), ticked: JSON.parse(s.ticked), missed: s.state === 'planned' && s.date < today(), athlete_name: get('SELECT name FROM users WHERE id=?', s.athlete)?.name })
  // Load is minutes times effort; a week far above the usual is worth a word.
  const load = (pid, from, to) => get("SELECT COALESCE(SUM(took*effort),0) n FROM sessions_ WHERE athlete=? AND state='completed' AND date>=? AND date<=?", pid, from, to).n
  const summary = (p) => { const week = load(p.id, addDays(today(), -6), today()), usual = Math.round(load(p.id, addDays(today(), -34), addDays(today(), -7)) / 4); const due = get("SELECT COUNT(*) n FROM sessions_ WHERE athlete=? AND date>=? AND date<?", p.id, addDays(today(), -13), today()).n, done = get("SELECT COUNT(*) n FROM sessions_ WHERE athlete=? AND date>=? AND date<? AND state='completed'", p.id, addDays(today(), -13), today()).n; return { id: p.id, name: p.name, week, usual, jump: usual > 0 && week > usual * 1.5, kept: due ? Math.round((done / due) * 100) : null } }
  const session = (sid, user) => { const s = get('SELECT * FROM sessions_ WHERE id=?', String(sid)); must(s && (user.role === 'owner' || s.athlete === user.id), 'Session not found', 404); return s }
  const write = (b) => tx(() => { const who = (Array.isArray(b.athletes) ? b.athletes : []).filter((a) => get('SELECT 1 FROM users WHERE id=? AND active=1', a)); must(who.length, 'Pick at least one person'); const date = day(b.date); must(date >= today(), 'That day has passed'); const parts = (Array.isArray(b.parts) ? b.parts : []).map((p) => str(p, 'Part', 100)); must(parts.length >= 1 && parts.length <= 15, 'One to fifteen parts'); const title = str(b.title, 'Title', 60), minutes = int(b.minutes, 'Minutes', 5, 600); for (const a of who) run('INSERT INTO sessions_(id,athlete,date,title,minutes,parts) VALUES(?,?,?,?,?,?)', id(), a, date, title, minutes, JSON.stringify(parts)); return { made: who.length } })
  const start = (s) => { must(s.state === 'planned', 'Already started', 409); must(s.date <= addDays(today(), 1), 'That one is for later', 409); run("UPDATE sessions_ SET state='started' WHERE id=?", s.id) }
  const tickPart = (s, i) => { must(s.state === 'started', 'Start the session first', 409); const n = int(i, 'Part', 0, JSON.parse(s.parts).length - 1), done = new Set(JSON.parse(s.ticked)); if (done.has(n)) done.delete(n); else done.add(n); run('UPDATE sessions_ SET ticked=? WHERE id=?', JSON.stringify([...done]), s.id) }
  const finish = (s, b, user) => { must(s.state === 'started', 'Start the session first', 409); run("UPDATE sessions_ SET state='completed', effort=?, took=?, note=?, date=? WHERE id=?", int(b.effort, 'How hard, 1 to 10', 1, 10), int(b.took, 'Minutes', 1, 600), text(b.note, 300), today(), s.id); emit('session.completed', { athlete: user.name, title: s.title }) }

  route('GET', '/api/plan', 'staff', ({ user }) => { const coach = user.role === 'owner'; return { today: today(), coach, mine: all("SELECT * FROM sessions_ WHERE athlete=? AND (state<>'completed' AND date>=?) ORDER BY date", user.id, addDays(today(), -7)).map(view), done: all("SELECT * FROM sessions_ WHERE athlete=? AND state='completed' ORDER BY date DESC LIMIT 20", user.id).map(view), me: summary({ id: user.id, name: user.name }), athletes: coach ? athletes() : [], squad: coach ? athletes().map(summary) : [], upcoming: coach ? all("SELECT * FROM sessions_ WHERE date>=? AND state<>'completed' ORDER BY date LIMIT 40", today()).map(view) : [], notes: coach ? all("SELECT * FROM sessions_ WHERE state='completed' AND note<>'' ORDER BY date DESC LIMIT 15").map(view) : [] } })
  route('POST', '/api/sessions_', 'owner', ({ body }) => write(body))
  route('POST', '/api/sessions_/:id/start', 'staff', ({ params, user }) => start(session(params.id, user)))
  route('POST', '/api/sessions_/:id/part', 'staff', ({ params, body, user }) => tickPart(session(params.id, user), body.part))
  route('POST', '/api/sessions_/:id/finish', 'staff', ({ params, body, user }) => finish(session(params.id, user), body, user))
  route('POST', '/api/sessions_/:id/reply', 'owner', ({ params, body, user }) => { const s = session(params.id, user); run('UPDATE sessions_ SET reply=? WHERE id=?', str(body.reply, 'Reply', 300), s.id) })
  route('DELETE', '/api/sessions_/:id', 'owner', ({ params, user }) => { const s = session(params.id, user); must(s.state !== 'completed', 'It has been done', 409); run('DELETE FROM sessions_ WHERE id=?', s.id); audit(user.name, `removed ${s.title}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'squad_summary', description: 'Each athlete’s training load this week, usual load and sessions kept', inputSchema: object({}), run: () => athletes().map(summary).map(({ id: _, ...s }) => s) },
    { name: 'upcoming_sessions', description: 'Planned sessions from today', inputSchema: object({}), run: () => all("SELECT * FROM sessions_ WHERE date>=? AND state<>'completed' ORDER BY date LIMIT 30", today()).map(view).map(({ athlete_name, date, title, minutes, state }) => ({ athlete: athlete_name, date, title, minutes, state })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Coachcue is running: http://localhost:${await build().listen()}`)
