// Moodmap: notice how you really are. A check-in of mood, energy and what was
// going on, a private line, patterns by activity, and the choice to share a
// single check-in with someone by a link that you can take back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS checkins(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, at INTEGER NOT NULL, mood INTEGER NOT NULL, energy INTEGER NOT NULL, tags TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', reflection TEXT NOT NULL DEFAULT '', share TEXT UNIQUE);
`
const TAGS = ['work', 'family', 'friends', 'exercise', 'outdoors', 'sleep', 'food', 'screens', 'rest', 'money']
const mean = (list) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'moodmap', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3206), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Moodmap' }) })
  const { route, all, get, run, now, limit } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const view = (c) => ({ id: c.id, date: c.date, at: c.at, mood: c.mood, energy: c.energy, tags: c.tags ? c.tags.split(',') : [], note: c.note, reflection: c.reflection, share: c.share, stage: c.share ? 'shared' : c.reflection ? 'reflected' : 'fresh' })
  const entries = (pid) => all('SELECT * FROM checkins WHERE person=? ORDER BY at DESC, rowid DESC LIMIT 400', pid).map(view)
  // A pattern is only shown once there are a few check-ins with and without it.
  const patterns = (list) => TAGS.map((tag) => { const with_ = list.filter((c) => c.tags.includes(tag)).map((c) => c.mood), without = list.filter((c) => !c.tags.includes(tag)).map((c) => c.mood); return with_.length >= 3 && without.length >= 3 ? { tag, with: mean(with_), without: mean(without), difference: Math.round((mean(with_) - mean(without)) * 10) / 10, times: with_.length } : null }).filter(Boolean).sort((a, b) => b.difference - a.difference)
  const overview = (pid) => { const list = entries(pid); return { today: today(), tags: TAGS, entries: list.slice(0, 40), patterns: patterns(list), days: Array.from({ length: 28 }, (_, i) => addDays(today(), i - 27)).map((date) => ({ date, mood: mean(list.filter((c) => c.date === date).map((c) => c.mood)) })), lowRun: (() => { const days = [...new Set(list.map((c) => c.date))].slice(0, 5); return days.length === 5 && days.every((d) => mean(list.filter((c) => c.date === d).map((c) => c.mood)) <= 2) })() } }
  const checkIn = (pid, b) => { const tags = [...new Set(Array.isArray(b.tags) ? b.tags : [])].filter((t) => TAGS.includes(t)); must(get('SELECT COUNT(*) n FROM checkins WHERE person=? AND date=?', pid, today()).n < 12, 'That is plenty for one day', 409); run('INSERT INTO checkins(id,person,date,at,mood,energy,tags,note) VALUES(?,?,?,?,?,?,?,?)', id(), pid, today(), now().getTime(), int(b.mood, 'Mood', 1, 5), int(b.energy, 'Energy', 1, 5), tags.join(','), text(b.note, 1000)) }
  const mine = (pid, cid) => { const c = get('SELECT * FROM checkins WHERE id=? AND person=?', String(cid), pid); must(c, 'Not found', 404); return c }

  route('GET', '/api/overview', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/checkins', 'staff', ({ user, body }) => checkIn(user.id, body))
  route('POST', '/api/checkins/:id/reflect', 'staff', ({ user, params, body }) => { run('UPDATE checkins SET reflection=? WHERE id=?', str(body.reflection, 'Reflection', 1000), mine(user.id, params.id).id) })
  route('POST', '/api/checkins/:id/share', 'staff', ({ user, params, body }) => { const c = mine(user.id, params.id); const token = body.on ? c.share ?? id() + id() : null; run('UPDATE checkins SET share=? WHERE id=?', token, c.id); return { share: token } })
  route('DELETE', '/api/checkins/:id', 'staff', ({ user, params }) => { run('DELETE FROM checkins WHERE id=?', mine(user.id, params.id).id) })
  route('GET', '/api/public/shared/:token', 'anyone', ({ params, req }) => { limit('mood:' + req.socket.remoteAddress, 30); const c = get('SELECT c.*, u.name FROM checkins c JOIN users u ON u.id=c.person WHERE c.share=?', params.token); must(c, 'This is no longer shared', 404); return { name: c.name, date: c.date, mood: c.mood, energy: c.energy, tags: view(c).tags, note: c.note } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  // Written notes stay with the person: an assistant sees scores and tags only.
  tools.push(
    { name: 'mood_patterns', description: 'How the owner’s mood differs with each activity, without any written notes', inputSchema: object({}), run: () => patterns(entries(owner())) },
    { name: 'mood_days', description: 'The owner’s average mood for each of the last 28 days', inputSchema: object({}), run: () => overview(owner()).days.filter((d) => d.mood !== null) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Moodmap is running: http://localhost:${await build().listen()}`)
