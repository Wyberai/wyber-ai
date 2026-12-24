// Guitar Ten: practice that moves forward. Ten minutes picked from your drills,
// weakest and longest-left first, a metronome, the clean tempo for each drill,
// a target to reach, and the line going up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS drills(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, minutes INTEGER NOT NULL, target INTEGER NOT NULL, note TEXT NOT NULL, UNIQUE(person, name));
CREATE TABLE IF NOT EXISTS plays(id TEXT PRIMARY KEY, drill TEXT NOT NULL REFERENCES drills(id) ON DELETE CASCADE, date TEXT NOT NULL, bpm INTEGER NOT NULL, clean INTEGER NOT NULL);
`
const KINDS = ['warm-up', 'chords', 'scale', 'rhythm', 'riff', 'ear']
const STARTERS = [['Chromatic warm-up', 'warm-up', 2, 100, 'One finger per fret, strict alternate picking'], ['Chord changes G C D', 'chords', 3, 80, 'Change on the beat, every string ringing'], ['Minor pentatonic, box one', 'scale', 3, 120, 'Up and down without looking'], ['Down-up strumming', 'rhythm', 2, 110, 'Keep the hand moving through the misses']]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'guitar-ten', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3259), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { room: 'Guitar Ten' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['room'], onRemove: (pid) => run('DELETE FROM drills WHERE person=?', pid) })
  const today = () => isoDay(now())
  const view = (d) => { const plays = all('SELECT date, bpm, clean FROM plays WHERE drill=? ORDER BY rowid', d.id); const clean = plays.filter((p) => p.clean); const best = clean.length ? Math.max(...clean.map((p) => p.bpm)) : 0; return { ...d, best, last: plays.at(-1)?.date ?? null, tempo: best ? best + 4 : Math.round(d.target * 0.6), history: clean.slice(-10).map((p) => ({ name: p.date.slice(5), value: p.bpm })), stage: !plays.length ? 'new' : best >= d.target ? 'practised' : 'shaky' } }
  const drills = (pid) => all('SELECT * FROM drills WHERE person=? ORDER BY rowid', pid).map(view)
  // Ten minutes: warm up first, then whatever is furthest from target and
  // longest untouched.
  const session = (pid) => { const need = (d) => (d.last === today() ? -1000 : 0) + (1 - Math.min(1, d.best / d.target)) * 10 + (d.last ? Math.min(14, (Date.parse(today()) - Date.parse(d.last)) / 86400000) : 14); const list = drills(pid); const warm = list.find((d) => d.kind === 'warm-up'); const rest = list.filter((d) => d !== warm).sort((a, b) => need(b) - need(a)); const out = []; let total = 0; for (const d of [warm, ...rest].filter(Boolean)) if (total + d.minutes <= 10) { out.push(d.id); total += d.minutes } return { ids: out, minutes: total } }
  const streak = (pid) => { const days = new Set(all('SELECT DISTINCT p.date FROM plays p JOIN drills d ON d.id=p.drill WHERE d.person=?', pid).map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1); let n = 0; while (days.has(d)) { n++; d = addDays(d, -1) } return n }
  const mine = (did, pid) => { const d = get('SELECT * FROM drills WHERE id=? AND person=?', String(did), pid); must(d, 'Drill not found', 404); return d }
  const add = (b, pid) => { const name = str(b.name, 'Drill', 60); must(KINDS.includes(b.kind), 'Pick a kind'); must(!get('SELECT 1 FROM drills WHERE person=? AND name=?', pid, name), 'Already there', 409); run('INSERT INTO drills VALUES(?,?,?,?,?,?,?)', id(), pid, name, b.kind, int(b.minutes, 'Minutes', 1, 10), int(b.target, 'Target tempo', 30, 300), text(b.note, 150)) }

  route('GET', '/api/practice', 'staff', ({ user }) => ({ today: today(), kinds: KINDS, drills: drills(user.id), session: session(user.id), streak: streak(user.id), doneToday: get('SELECT COUNT(DISTINCT p.drill) n FROM plays p JOIN drills d ON d.id=p.drill WHERE d.person=? AND p.date=?', user.id, today()).n }))
  route('POST', '/api/starters', 'staff', ({ user }) => tx(() => { for (const [name, kind, minutes, target, note] of STARTERS) if (!get('SELECT 1 FROM drills WHERE person=? AND name=?', user.id, name)) add({ name, kind, minutes, target, note }, user.id) }))
  route('POST', '/api/drills', 'staff', ({ body, user }) => add(body, user.id))
  route('POST', '/api/drills/:id/play', 'staff', ({ params, body, user }) => { run('INSERT INTO plays VALUES(?,?,?,?,?)', id(), mine(params.id, user.id).id, today(), int(body.bpm, 'Tempo', 30, 300), body.clean ? 1 : 0) })
  route('DELETE', '/api/drills/:id', 'staff', ({ params, user }) => { run('DELETE FROM drills WHERE id=?', mine(params.id, user.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'practice_progress', description: 'Each drill’s best clean tempo against its target, today’s plan and the streak', inputSchema: object({}), run: () => { const list = drills(owner()); return { streak: streak(owner()), today: session(owner()).ids.map((i) => list.find((d) => d.id === i).name), drills: list.map(({ name, best, target, stage }) => ({ name, best, target, stage })) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Guitar Ten is running: http://localhost:${await build().listen()}`)
