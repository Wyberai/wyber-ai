// Showtrack: where you are in every series. Series with their season lengths,
// one tap for the next episode across season ends, who you watch it with, a
// queue, ratings, and new seasons when they arrive.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS series(id TEXT PRIMARY KEY, person TEXT NOT NULL, title TEXT NOT NULL, where_ TEXT NOT NULL, with_ TEXT NOT NULL, seasons TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, score INTEGER, next_date TEXT NOT NULL DEFAULT '', UNIQUE(person, title));
CREATE TABLE IF NOT EXISTS watched(series TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE, date TEXT NOT NULL, n INTEGER NOT NULL);
`
const lengths = (v) => { const a = String(v ?? '').split(/[, ]+/).filter(Boolean).map(Number); must(a.length >= 1 && a.length <= 60 && a.every((n) => Number.isInteger(n) && n >= 1 && n <= 500), 'Episodes per season, like 10, 8, 8'); return a }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'showtrack', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3257), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Showtrack' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['home'], onRemove: (pid) => run('DELETE FROM series WHERE person=?', pid) })
  const today = () => isoDay(now())
  // "seen" counts episodes; the season and episode are worked out from it.
  const place = (seasons, n) => { let left = n; for (let s = 0; s < seasons.length; s++) { if (left < seasons[s]) return { season: s + 1, episode: left + 1 }; left -= seasons[s] } return null }
  const view = (x) => { const seasons = JSON.parse(x.seasons); const total = seasons.reduce((a, b) => a + b, 0); const next = place(seasons, x.seen); return { ...x, seasons, total, next, left: total - x.seen, stage: x.seen === 0 ? 'queued' : x.seen < total ? 'watching' : 'watched', arrived: !!x.next_date && x.next_date <= today() } }
  const mine = (pid) => all('SELECT * FROM series WHERE person=? ORDER BY rowid DESC', pid).map(view)
  const one = (sid, pid) => { const x = get('SELECT * FROM series WHERE id=? AND person=?', String(sid), pid); must(x, 'Series not found', 404); return x }
  const watch = (sid, b, pid) => tx(() => { const x = one(sid, pid), v = view(x); const n = int(b.n ?? 1, 'Episodes', -500, 500); must(n !== 0 && x.seen + n >= 0 && x.seen + n <= v.total, n > 0 ? 'No more episodes' : 'Nothing to take back', 409); run('UPDATE series SET seen=seen+? WHERE id=?', n, x.id); run('INSERT INTO watched VALUES(?,?,?)', x.id, today(), n) })
  const week = (pid) => get('SELECT COALESCE(SUM(w.n),0) n FROM watched w JOIN series s ON s.id=w.series WHERE s.person=? AND w.date>?', pid, addDays(today(), -7)).n

  route('GET', '/api/shows', 'staff', ({ user }) => ({ today: today(), shows: mine(user.id), week: week(user.id) }))
  route('POST', '/api/shows', 'staff', ({ body, user }) => { const title = str(body.title, 'Title', 80); must(!get('SELECT 1 FROM series WHERE person=? AND title=?', user.id, title), 'Already on your list', 409); run('INSERT INTO series(id,person,title,where_,with_,seasons) VALUES(?,?,?,?,?,?)', id(), user.id, title, text(body.where_, 40), text(body.with_, 40), JSON.stringify(lengths(body.seasons))) })
  route('POST', '/api/shows/:id/watch', 'staff', ({ params, body, user }) => watch(params.id, body, user.id))
  route('POST', '/api/shows/:id/season', 'staff', ({ params, body, user }) => tx(() => { const x = one(params.id, user.id); if (body.date) { const d = day(body.date); run('UPDATE series SET next_date=? WHERE id=?', d, x.id) } else { const list = JSON.parse(x.seasons); must(list.length < 60, 'Too many seasons'); list.push(int(body.episodes, 'Episodes', 1, 500)); run("UPDATE series SET seasons=?, next_date='' WHERE id=?", JSON.stringify(list), x.id) } }))
  route('POST', '/api/shows/:id/score', 'staff', ({ params, body, user }) => { run('UPDATE series SET score=? WHERE id=?', int(body.score, 'Score 1 to 10', 1, 10), one(params.id, user.id).id) })
  route('DELETE', '/api/shows/:id', 'staff', ({ params, user }) => { run('DELETE FROM series WHERE id=?', one(params.id, user.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'where_am_i', description: 'The owner’s series being watched and the next episode of each', inputSchema: object({}), run: () => mine(owner()).filter((s) => s.stage === 'watching').map((s) => ({ title: s.title, season: s.next.season, episode: s.next.episode, on: s.where_, left: s.left })) },
    { name: 'mark_watched', description: 'Mark the next episode of a series watched, by title', inputSchema: object({ title: { type: 'string' } }, ['title']), run: (a) => { const s = mine(owner()).find((x) => x.title.toLowerCase() === String(a.title).toLowerCase()); must(s, 'Not on the list', 404); watch(s.id, {}, owner()); return view(one(s.id, owner())).next ?? { finished: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Showtrack is running: http://localhost:${await build().listen()}`)
