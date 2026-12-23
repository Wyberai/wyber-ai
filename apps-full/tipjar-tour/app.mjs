// Tipjar Tour: buskers' sets and takings. Pitches with their rules, sets planned
// without clashing, the songs played, the hat counted afterwards, and which
// pitch and hour actually pays.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pitches(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, rules TEXT NOT NULL, max_minutes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY, title TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS sets_(id TEXT PRIMARY KEY, pitch TEXT NOT NULL REFERENCES pitches(id), date TEXT NOT NULL, time TEXT NOT NULL, minutes INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'planned', started INTEGER, cash INTEGER NOT NULL DEFAULT 0, card INTEGER NOT NULL DEFAULT 0, crowd INTEGER, weather TEXT NOT NULL DEFAULT '', songs TEXT NOT NULL DEFAULT '[]');
`
const mins = (t) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), 'A time like 14:00'); return Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tipjar-tour', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3238), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { act: 'Tipjar Tour', currency: 'USD' }) })
  const { route, all, get, run, tx, emit, now, limit } = app
  const { setting } = common(app, { editable: ['act', 'currency'] })
  const today = () => isoDay(now())
  const pitches = () => all('SELECT * FROM pitches ORDER BY name')
  const songs = () => all('SELECT * FROM songs ORDER BY title')
  const view = (s) => ({ ...s, songs: JSON.parse(s.songs), pitch_name: get('SELECT name FROM pitches WHERE id=?', s.pitch).name, total: s.cash + s.card })
  const one = (sid) => { const s = get('SELECT * FROM sets_ WHERE id=?', String(sid)); must(s, 'Set not found', 404); return s }
  const coming = () => all("SELECT * FROM sets_ WHERE state<>'played' ORDER BY date, time LIMIT 40").map(view)
  const played = () => all("SELECT * FROM sets_ WHERE state='played' ORDER BY date DESC, time DESC LIMIT 30").map(view)
  const plan = (b) => tx(() => { const p = get('SELECT * FROM pitches WHERE id=?', String(b.pitch)); must(p, 'Which pitch?', 404); const date = day(b.date), start = mins(b.time), length = int(b.minutes, 'Minutes', 10, 480); must(date >= today(), 'That day has passed'); must(length <= p.max_minutes, `${p.name} allows ${p.max_minutes} minutes at most`); must(!all('SELECT * FROM sets_ WHERE date=?', date).some((s) => mins(s.time) < start + length && start < mins(s.time) + s.minutes), 'That clashes with another set', 409); run('INSERT INTO sets_(id,pitch,date,time,minutes) VALUES(?,?,?,?,?)', id(), p.id, date, b.time, length) })
  const start = (sid) => tx(() => { const s = one(sid); must(s.state === 'planned' && s.date === today(), 'Only today’s planned set', 409); must(!get("SELECT 1 FROM sets_ WHERE state='playing'"), 'Finish the set you are playing', 409); run("UPDATE sets_ SET state='playing', started=? WHERE id=?", now().getTime(), s.id) })
  const song = (sid, b) => { const s = one(sid); must(s.state === 'playing', 'Not playing', 409); const title = str(b.title, 'Song', 80); const list = JSON.parse(s.songs); must(list.length < 100, 'That is a long set', 409); list.push(title); run('UPDATE sets_ SET songs=? WHERE id=?', JSON.stringify(list), s.id) }
  const finish = (sid, b) => { const s = one(sid); must(s.state === 'playing' || (s.state === 'planned' && s.date <= today()), 'Nothing to count yet', 409); run("UPDATE sets_ SET state='played', cash=?, card=?, crowd=?, weather=? WHERE id=?", int(b.cash || 0, 'Cash', 0, 1e8), int(b.card || 0, 'Card', 0, 1e8), b.crowd ? int(b.crowd, 'Crowd', 0, 100000) : null, text(b.weather, 30), s.id); emit('set.played', { date: s.date }) }
  // Takings per hour of playing, by pitch and by starting hour.
  const worth = () => { const list = all("SELECT * FROM sets_ WHERE state='played'").map(view); const rank = (key) => { const m = new Map(); for (const s of list) { const k = key(s); const v = m.get(k) ?? { money: 0, minutes: 0, sets: 0 }; v.money += s.total; v.minutes += s.minutes; v.sets++; m.set(k, v) } return [...m].map(([name, v]) => ({ name, value: Math.round((v.money * 60) / v.minutes), sets: v.sets })).sort((a, b) => b.value - a.value) }; const counts = {}; for (const s of list) for (const t of s.songs) counts[t] = (counts[t] || 0) + 1; return { pitches: rank((s) => s.pitch_name), hours: rank((s) => s.time.slice(0, 2) + ':00'), total: list.reduce((t, s) => t + s.total, 0), songs: Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 8) } }

  route('GET', '/api/tour', 'staff', () => ({ today: today(), currency: setting('currency'), pitches: pitches(), songs: songs(), coming: coming(), played: played(), worth: worth() }))
  route('POST', '/api/pitches', 'staff', ({ body }) => { run('INSERT INTO pitches VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET rules=excluded.rules, max_minutes=excluded.max_minutes', id(), str(body.name, 'Pitch', 60), text(body.rules, 200), int(body.max_minutes || 60, 'Longest set', 10, 480)) })
  route('POST', '/api/songs', 'staff', ({ body }) => { const title = str(body.title, 'Song', 80); must(!get('SELECT 1 FROM songs WHERE title=?', title), 'Already there', 409); run('INSERT INTO songs VALUES(?,?)', id(), title) })
  route('POST', '/api/sets_', 'staff', ({ body }) => plan(body))
  route('POST', '/api/sets_/:id/start', 'staff', ({ params }) => start(params.id))
  route('POST', '/api/sets_/:id/song', 'staff', ({ params, body }) => song(params.id, body))
  route('POST', '/api/sets_/:id/finish', 'staff', ({ params, body }) => finish(params.id, body))
  route('DELETE', '/api/sets_/:id', 'staff', ({ params }) => { const s = one(params.id); must(s.state !== 'played', 'Played sets stay', 409); run('DELETE FROM sets_ WHERE id=?', s.id) })
  // A page for the public: where to catch the act next, and what is playing now.
  route('GET', '/api/public/gigs', 'anyone', ({ req }) => { limit('tip:' + req.socket.remoteAddress, 120); const live = get("SELECT * FROM sets_ WHERE state='playing'"); return { act: setting('act'), now: live ? { pitch: view(live).pitch_name, song: view(live).songs.at(-1) ?? null } : null, coming: coming().filter((s) => s.state === 'planned' && s.date >= today()).slice(0, 8).map(({ date, time, pitch_name }) => ({ date, time, pitch: pitch_name })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'best_pitches', description: 'Takings per hour by pitch and by starting hour', inputSchema: object({}), run: () => { const w = worth(); return { pitches: w.pitches.map((p) => ({ ...p, value: p.value / 100 })), hours: w.hours.map((p) => ({ ...p, value: p.value / 100 })) } } },
    { name: 'coming_sets', description: 'Planned sets', inputSchema: object({}), run: () => coming().map(({ date, time, minutes, pitch_name }) => ({ date, time, minutes, pitch: pitch_name })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tipjar Tour is running: http://localhost:${await build().listen()}`)
