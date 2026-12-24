// Rosterpal: your shifts and swaps. The manager offers shifts, staff confirm
// them, ask to swap, and a colleague picks one up with the manager's say-so.
// Clashes are refused and hours are totted per week.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end_ TEXT NOT NULL, role TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'offered', why TEXT NOT NULL DEFAULT '', taker TEXT);
`
const mins = (t) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), 'A time like 09:00'); return Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) }
// Minutes since 1970 for both ends; a shift that ends earlier than it starts runs overnight.
export const span = (s) => { const base = Date.parse(s.date) / 60000, a = base + mins(s.start); let b = base + mins(s.end_); if (b <= a) b += 1440; return [a, b] }
export const clashes = (x, y) => { const [a, b] = span(x), [c, d] = span(y); return a < d && c < b }

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'rosterpal', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3233), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { workplace: 'Rosterpal' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['workplace'], onRemove: (pid) => run('DELETE FROM shifts WHERE person=? AND date>=?', pid, isoDay(now())) })
  const today = () => isoDay(now())
  const person = (pid) => get('SELECT id, name, email FROM users WHERE id=? AND active=1', String(pid))
  const view = (s) => ({ ...s, who: get('SELECT name FROM users WHERE id=?', s.person)?.name, taker_name: s.taker ? get('SELECT name FROM users WHERE id=?', s.taker)?.name : null, hours: (span(s)[1] - span(s)[0]) / 60 })
  const shift = (sid) => { const s = get('SELECT * FROM shifts WHERE id=?', String(sid)); must(s, 'Shift not found', 404); return s }
  const clashFor = (pid, candidate) => all('SELECT * FROM shifts WHERE person=? AND id<>? AND date BETWEEN ? AND ?', pid, candidate.id ?? '', addDays(candidate.date, -1), addDays(candidate.date, 1)).find((s) => clashes(s, candidate))
  const offer = (b) => tx(() => { const p = person(b.person); must(p, 'Person not found', 404); const date = day(b.date); must(date >= today(), 'That day has passed'); mins(b.start); mins(b.end); const role = text(b.role, 40), weeks = int(b.weeks || 1, 'Weeks', 1, 12); let made = 0; for (let i = 0; i < weeks; i++) { const s = { date: addDays(date, i * 7), start: b.start, end_: b.end }; must(!clashFor(p.id, s), `${p.name} already has a shift then (${s.date})`, 409); run('INSERT INTO shifts(id,person,date,start,end_,role) VALUES(?,?,?,?,?,?)', id(), p.id, s.date, s.start, s.end_, role); made++ } notify(p.email, `${made} new shift${made > 1 ? 's' : ''} from ${date}`, `${b.start}–${b.end}. Open the app to confirm.`); return { made } })
  const act = (sid, what, body, user) => tx(() => { const s = shift(sid); must(s.date >= today(), 'That shift has passed', 409)
    if (what === 'confirm') { must(s.person === user.id, 'Not your shift', 403); must(s.state === 'offered', 'Already answered', 409); run("UPDATE shifts SET state='confirmed' WHERE id=?", s.id) }
    else if (what === 'swap') { must(s.person === user.id, 'Not your shift', 403); run("UPDATE shifts SET state='swap wanted', why=?, taker=NULL WHERE id=?", str(body.why, 'Why', 100), s.id) }
    else if (what === 'keep') { must(s.person === user.id && s.state === 'swap wanted', 'Not yours to keep', 409); run("UPDATE shifts SET state='confirmed', why='', taker=NULL WHERE id=?", s.id) }
    else if (what === 'take') { must(s.state === 'swap wanted' && !s.taker, 'Not up for grabs', 409); must(s.person !== user.id, 'It is already yours', 409); must(!clashFor(user.id, s), 'You are already working then', 409); run('UPDATE shifts SET taker=? WHERE id=?', user.id, s.id) }
    else if (what === 'approve') { must(user.role === 'owner', 'Only the manager', 403); must(s.taker, 'Nobody has offered yet', 409); must(!clashFor(s.taker, s), 'They now have a clash', 409); run("UPDATE shifts SET person=taker, taker=NULL, why='', state='confirmed' WHERE id=?", s.id); audit(user.name, `approved a swap on ${s.date}`); emit('swap.approved', { date: s.date }) }
    else { must(what === 'refuse' && user.role === 'owner' && s.taker, 'Nothing to refuse', 409); run('UPDATE shifts SET taker=NULL WHERE id=?', s.id) } })
  const hours = () => { const d = new Date(today() + 'T12:00:00'), monday = addDays(today(), -((d.getDay() + 6) % 7)); return all('SELECT id, name FROM users WHERE active=1 ORDER BY name').map((p) => ({ name: p.name, hours: all('SELECT * FROM shifts WHERE person=? AND date>=? AND date<?', p.id, monday, addDays(monday, 7)).reduce((t, s) => t + (span(s)[1] - span(s)[0]) / 60, 0) })) }
  const coming = () => all('SELECT * FROM shifts WHERE date>=? ORDER BY date, start LIMIT 200', today()).map(view)

  route('GET', '/api/roster', 'staff', ({ user }) => { const list = coming(); return { today: today(), me: user.id, manager: user.role === 'owner', mine: list.filter((s) => s.person === user.id), open: list.filter((s) => s.state === 'swap wanted' && s.person !== user.id && !s.taker), all: list, people: user.role === 'owner' ? all('SELECT id, name FROM users WHERE active=1 ORDER BY name') : [], hours: hours() } })
  route('POST', '/api/shifts', 'owner', ({ body }) => offer(body))
  route('POST', '/api/shifts/:id/:what', 'staff', ({ params, body, user }) => act(params.id, params.what, body, user))
  route('DELETE', '/api/shifts/:id', 'owner', ({ params, user }) => { const s = shift(params.id); run('DELETE FROM shifts WHERE id=?', s.id); audit(user.name, `removed a shift on ${s.date}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'coming_shifts', description: 'Shifts from today with who works them and their state', inputSchema: object({}), run: () => coming().slice(0, 40).map(({ date, start, end_, role, who, state, taker_name }) => ({ date, start, end: end_, role, who, state, offered_to_cover: taker_name })) },
    { name: 'week_hours', description: 'Rostered hours for each person this week', inputSchema: object({}), run: () => hours() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Rosterpal is running: http://localhost:${await build().listen()}`)
