// Journal Jar: one line a day. A line and a mood each day, private to each
// person, a jar that fills, the same day in other years, search, a shake of the
// jar for an old line, and your words back as a file.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, line TEXT NOT NULL, mood INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'saved', UNIQUE(person, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'journal-jar', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3256), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { jar: 'Journal Jar' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['jar'], onRemove: (pid) => run('DELETE FROM entries WHERE person=?', pid) })
  const today = () => isoDay(now())
  // Every query is by person: nobody, the owner included, reads another's lines.
  const save = (b, pid) => tx(() => { const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not happened yet'); const state = b.draft ? 'draft' : 'saved'; run('INSERT INTO entries VALUES(?,?,?,?,?,?) ON CONFLICT(person,date) DO UPDATE SET line=excluded.line, mood=excluded.mood, state=excluded.state', id(), pid, date, str(b.line, 'Your line', 280), int(b.mood || 3, 'Mood', 1, 5), state); return { date, stage: state } })
  const streak = (pid) => { const days = new Set(all("SELECT date FROM entries WHERE person=? AND state='saved'", pid).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1); let n = 0; while (days.has(d)) { n++; d = addDays(d, -1) } return n }
  const jar = (pid) => { const list = all('SELECT id, date, line, mood, state FROM entries WHERE person=? ORDER BY date DESC', pid); const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(today() + 'T12:00:00'); d.setDate(1); d.setMonth(d.getMonth() - (5 - i)); const key = isoDay(d).slice(0, 7); const mine = list.filter((e) => e.date.startsWith(key)); return { name: key, value: mine.length ? Math.round((mine.reduce((s, e) => s + e.mood, 0) / mine.length) * 10) / 10 : 0 } }); return { today: today(), todays: list.find((e) => e.date === today()) ?? null, recent: list.slice(0, 30), count: list.length, moods: list.slice(0, 60).map((e) => e.mood), streak: streak(pid), onThisDay: list.filter((e) => e.date.slice(5) === today().slice(5) && e.date < today()), months } }
  const search = (q, pid) => { const s = String(q ?? '').trim(); must(s.length >= 2, 'Type at least two letters'); return all("SELECT date, line, mood FROM entries WHERE person=? AND instr(lower(line), lower(?))>0 ORDER BY date DESC LIMIT 100", pid, s) }

  route('GET', '/api/jar', 'staff', ({ user }) => jar(user.id))
  route('POST', '/api/entries', 'staff', ({ body, user }) => save(body, user.id))
  route('GET', '/api/search', 'staff', ({ query, user }) => ({ found: search(query.q, user.id) }))
  route('GET', '/api/shake', 'staff', ({ user }) => { const older = all('SELECT date, line, mood FROM entries WHERE person=? AND date<?', user.id, today()); must(older.length, 'Nothing older in the jar yet', 404); return older[Math.floor(Math.random() * older.length)] })
  route('DELETE', '/api/entries/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM entries WHERE id=? AND person=?', params.id, user.id).changes, 'Not found', 404) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'mood 1-5', 'line'], ...all('SELECT date, mood, line FROM entries WHERE person=? ORDER BY date', user.id).map((e) => [e.date, e.mood, e.line])] }))

  // The assistant is the owner's, and sees only the owner's lines.
  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'search_my_journal', description: 'Find the owner’s lines containing some words', inputSchema: object({ words: { type: 'string' } }, ['words']), run: (a) => search(a.words, owner()) },
    { name: 'mood_by_month', description: 'The owner’s average mood (1 to 5) over six months and the streak', inputSchema: object({}), run: () => { const j = jar(owner()); return { months: j.months, streak: j.streak, entries: j.count } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Journal Jar is running: http://localhost:${await build().listen()}`)
