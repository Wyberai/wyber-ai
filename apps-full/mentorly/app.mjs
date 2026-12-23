// Mentorly: mentoring programme. Sign-up with topics, suggested matches with a
// capacity limit, meetings logged by either side, private reflections, and the
// pairs that have gone quiet.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, role TEXT NOT NULL, topics TEXT NOT NULL, about TEXT NOT NULL, capacity INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pairs(id TEXT PRIMARY KEY, mentor TEXT NOT NULL REFERENCES members(id), mentee TEXT NOT NULL REFERENCES members(id), started TEXT NOT NULL, ended TEXT, goal TEXT NOT NULL DEFAULT '', intro INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS meetings(id TEXT PRIMARY KEY, pair TEXT NOT NULL REFERENCES pairs(id), date TEXT NOT NULL, minutes INTEGER NOT NULL, by TEXT NOT NULL, note TEXT NOT NULL);
`
export const topics = (s) => [...new Set(String(s ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 8)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'mentorly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3099), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { programme: 'Stepping Stones Mentoring', months: '6', quiet: '35' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['programme', 'months', 'quiet'] })
  const today = () => isoDay(now())

  const member = (m) => { const x = get('SELECT * FROM members WHERE id=?', String(m)); must(x, 'Person not found', 404); return { ...x, topics: JSON.parse(x.topics) } }
  const load = (mid) => get('SELECT COUNT(*) n FROM pairs WHERE (mentor=? OR mentee=?) AND ended IS NULL', mid, mid).n
  const members = () => all('SELECT id FROM members ORDER BY name').map((x) => { const m = member(x.id); return { ...m, active: load(m.id), free: m.capacity - load(m.id) } })
  const pairShape = (p) => { const meetings = all('SELECT id, date, minutes, by FROM meetings WHERE pair=? ORDER BY date DESC', p.id); const a = member(p.mentor), b = member(p.mentee); const last = meetings[0]?.date ?? null; const quiet = !p.ended && addDays(last ?? p.started, Number(setting('quiet'))) < today(); const stage = p.ended ? 'completed' : meetings.length ? 'meeting' : p.intro ? 'introduced' : 'matched'; return { ...p, mentorName: a.name, menteeName: b.name, meetings: meetings.length, last, quiet, stage } }
  const pairs = () => all('SELECT * FROM pairs ORDER BY ended IS NOT NULL, started DESC').map(pairShape)
  // Mentors with room, ranked by shared topics then by how free they are. Past pairs are not repeated.
  const suggest = (mid) => { const m = member(mid); must(m.role === 'mentee', 'Suggestions are for mentees'); const past = new Set(all('SELECT mentor FROM pairs WHERE mentee=?', m.id).map((p) => p.mentor)); return members().filter((x) => x.role === 'mentor' && x.free > 0 && !past.has(x.id)).map((x) => ({ id: x.id, name: x.name, shared: x.topics.filter((t) => m.topics.includes(t)), free: x.free })).filter((x) => x.shared.length).sort((a, b) => b.shared.length - a.shared.length || b.free - a.free) }

  const join_ = (b) => tx(() => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'That email has already signed up', 409); must(['mentor', 'mentee'].includes(b.role), 'Mentor or mentee'); const t = topics(b.topics); must(t.length, 'Add at least one topic'); const token = id() + id(); run('INSERT INTO members VALUES(?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 80), to, b.role, JSON.stringify(t), str(b.about, 'A few words about you', 600), b.role === 'mentor' ? int(b.capacity ?? 1, 'How many you can take', 1, 5) : 1); notify(to, `Welcome to ${setting('programme')}`, `/?me=${token}`); return { ok: true } })
  const match = (mentee, mentor, user) => tx(() => { const a = member(mentor), b = member(mentee); must(a.role === 'mentor' && b.role === 'mentee', 'Pick a mentor and a mentee'); must(load(a.id) < a.capacity, `${a.name} has no room`, 409); must(load(b.id) < 1, `${b.name} already has a mentor`, 409); run('INSERT INTO pairs(id,mentor,mentee,started) VALUES(?,?,?,?)', id(), a.id, b.id, today()); for (const [who, other] of [[a, b], [b, a]]) notify(who.email, `You have been matched with ${other.name}`, `/?me=${who.token}`); audit(user.name, `matched ${b.name} with ${a.name}`); emit('pair.matched', { mentor: a.name, mentee: b.name }) })
  const end = (pid, user) => { const r = run('UPDATE pairs SET ended=? WHERE id=? AND ended IS NULL', today(), pid); must(r.changes, 'Already ended', 409); audit(user.name, 'closed a pairing') }
  const nudge = (user) => tx(() => { const q = pairs().filter((p) => p.quiet); for (const p of q) for (const mid of [p.mentor, p.mentee]) { const m = member(mid); notify(m.email, 'Time to meet again?', `/?me=${m.token}`) } audit(user.name, `nudged ${q.length} pair(s)`); return { nudged: q.length } })

  route('GET', '/api/programme', 'staff', () => { const list = pairs(); return { today: today(), members: members(), pairs: list, stats: { active: list.filter((p) => !p.ended).length, quiet: list.filter((p) => p.quiet).length, meetings: get('SELECT COUNT(*) n FROM meetings').n, waiting: members().filter((m) => m.role === 'mentee' && !m.active && !list.some((p) => p.mentee === m.id)).length } } })
  route('GET', '/api/members/:id/suggestions', 'staff', ({ params }) => suggest(params.id))
  route('POST', '/api/pairs', 'staff', ({ body, user }) => match(body.mentee, body.mentor, user))
  route('POST', '/api/pairs/:id/end', 'staff', ({ params, user }) => end(params.id, user))
  route('POST', '/api/nudge', 'staff', ({ user }) => nudge(user))

  route('GET', '/api/public/programme', 'anyone', () => ({ programme: setting('programme'), months: Number(setting('months')) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 6); return join_(body) })
  const byToken = (t) => { const x = get('SELECT id FROM members WHERE token=?', t); must(x, 'That link does not work', 404); return member(x.id) }
  // Each person sees their own notes; the other side's notes stay private.
  const mine = (m) => ({ programme: setting('programme'), today: today(), name: m.name, role: m.role, pairs: all('SELECT * FROM pairs WHERE mentor=? OR mentee=? ORDER BY ended IS NOT NULL, started DESC', m.id, m.id).map((p) => { const other = member(p.mentor === m.id ? p.mentee : p.mentor); return { id: p.id, with: other.name, email: p.ended ? '' : other.email, about: other.about, topics: other.topics, goal: p.goal, started: p.started, ends: addDays(p.started, Number(setting('months')) * 30), ended: p.ended, meetings: all('SELECT date, minutes, by, note FROM meetings WHERE pair=? ORDER BY date DESC', p.id).map((x) => ({ date: x.date, minutes: x.minutes, note: x.by === m.id ? x.note : '', mine: x.by === m.id })) } }) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const m = byToken(params.token); tx(() => { const p = get('SELECT * FROM pairs WHERE id=? AND (mentor=? OR mentee=?)', String(body.pair), m.id, m.id); must(p, 'Pairing not found', 404); must(!p.ended, 'This pairing has finished', 409); if (body.action === 'goal') run('UPDATE pairs SET goal=?, intro=1 WHERE id=?', str(body.goal, 'Goal', 500), p.id); else if (body.action === 'intro') run('UPDATE pairs SET intro=1 WHERE id=?', p.id); else { const date = day(body.date); must(date <= today() && date >= p.started, 'Log a meeting that has happened'); must(!get('SELECT 1 FROM meetings WHERE pair=? AND date=?', p.id, date), 'A meeting is already logged that day', 409); run('INSERT INTO meetings VALUES(?,?,?,?,?,?)', id(), p.id, date, int(body.minutes, 'Minutes', 10, 480), m.id, text(body.note, 2000)) } }); return mine(m) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'pairs', description: 'Pairings with stage, meetings and whether gone quiet', inputSchema: object({}), run: () => pairs().map((p) => ({ mentor: p.mentorName, mentee: p.menteeName, stage: p.stage, meetings: p.meetings, last: p.last, quiet: p.quiet })) },
    { name: 'waiting_mentees', description: 'Mentees without a mentor, with best suggested matches', inputSchema: object({}), run: () => members().filter((m) => m.role === 'mentee' && !m.active).map((m) => ({ name: m.name, topics: m.topics, suggestions: suggest(m.id).slice(0, 3).map((s) => ({ name: s.name, shared: s.shared })) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Mentorly is running: http://localhost:${await build().listen()}`)
