// Studyblocks: revision that covers everything. Subjects with exam dates,
// topics rated by confidence, spaced reviews that fall due, a timed block for
// today's list, and what is at risk of being missed before the paper.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS subjects(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, exam TEXT NOT NULL, UNIQUE(person, name));
CREATE TABLE IF NOT EXISTS topics(id TEXT PRIMARY KEY, subject TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, name TEXT NOT NULL, confidence INTEGER NOT NULL DEFAULT 0, reviews INTEGER NOT NULL DEFAULT 0, due TEXT, UNIQUE(subject, name));
CREATE TABLE IF NOT EXISTS blocks(id TEXT PRIMARY KEY, person TEXT NOT NULL, topic TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, confidence INTEGER NOT NULL);
`
// Days until a topic comes round again, longer the better it is known.
const GAPS = [1, 1, 3, 7, 14, 30]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'studyblocks', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3245), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { school: 'Studyblocks', blockMinutes: '25' }) })
  const { route, all, get, run, tx, now } = app
  const { setting } = common(app, { editable: ['school', 'blockMinutes'], onRemove: (pid) => { run('DELETE FROM blocks WHERE person=?', pid); run('DELETE FROM subjects WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 86400000)
  const stage = (t) => (t.confidence === 0 ? 'not started' : t.confidence >= 4 ? 'mastered' : 'revising')
  const subjects = (pid) => all('SELECT * FROM subjects WHERE person=? ORDER BY exam, name', pid).map((s) => { const topics = all('SELECT * FROM topics WHERE subject=? ORDER BY rowid', s.id).map((t) => ({ ...t, stage: stage(t), isDue: !!t.due && t.due <= today() })); const left = daysTo(s.exam); return { ...s, days: left, topics, ready: topics.length ? Math.round((topics.reduce((a, t) => a + Math.min(t.confidence, 4), 0) / (topics.length * 4)) * 100) : 0 } })
  // Today: due reviews first, then new topics, nearest exam first. New topics are
  // paced so that every one is started with a week to spare.
  const plan = (pid) => { const list = subjects(pid).filter((s) => s.days >= 0); const due = list.flatMap((s) => s.topics.filter((t) => t.isDue).map((t) => ({ ...t, subject_name: s.name, why: 'review' }))); const fresh = list.flatMap((s) => { const left = s.topics.filter((t) => t.confidence === 0); const perDay = Math.ceil(left.length / Math.max(1, s.days - 7)); return left.slice(0, perDay).map((t) => ({ ...t, subject_name: s.name, why: 'new' })) }); return [...due, ...fresh] }
  const atRisk = (pid) => subjects(pid).filter((s) => s.days >= 0 && s.days <= 14).map((s) => ({ name: s.name, days: s.days, topics: s.topics.filter((t) => t.confidence < 2).map((t) => t.name) })).filter((s) => s.topics.length)
  const mySubject = (sid, pid) => { const s = get('SELECT * FROM subjects WHERE id=? AND person=?', String(sid), pid); must(s, 'Subject not found', 404); return s }
  const myTopic = (tid, pid) => { const t = get('SELECT t.* FROM topics t JOIN subjects s ON s.id=t.subject WHERE t.id=? AND s.person=?', String(tid), pid); must(t, 'Topic not found', 404); return t }
  const review = (tid, b, pid) => tx(() => { const t = myTopic(tid, pid); const c = int(b.confidence, 'Confidence', 1, 5); const exam = get('SELECT exam FROM subjects WHERE id=?', t.subject).exam; let due = addDays(today(), GAPS[c]); if (due >= exam) due = addDays(exam, -1); run('UPDATE topics SET confidence=?, reviews=reviews+1, due=? WHERE id=?', c, due > today() ? due : null, t.id); run('INSERT INTO blocks VALUES(?,?,?,?,?,?)', id(), pid, t.id, today(), int(b.minutes || Number(setting('blockMinutes')), 'Minutes', 1, 600), c) })
  const minutes = (pid) => Array.from({ length: 7 }, (_, i) => { const d = addDays(today(), i - 6); return { name: d.slice(5), value: get('SELECT COALESCE(SUM(minutes),0) n FROM blocks WHERE person=? AND date=?', pid, d).n } })

  route('GET', '/api/study', 'staff', ({ user }) => ({ today: today(), blockMinutes: Number(setting('blockMinutes')), subjects: subjects(user.id), plan: plan(user.id), risk: atRisk(user.id), week: minutes(user.id) }))
  route('POST', '/api/subjects', 'staff', ({ body, user }) => { const name = str(body.name, 'Subject', 60), exam = day(body.exam); must(exam >= today(), 'That exam date has passed'); must(!get('SELECT 1 FROM subjects WHERE person=? AND name=?', user.id, name), 'Already there', 409); run('INSERT INTO subjects VALUES(?,?,?,?)', id(), user.id, name, exam) })
  // Paste a list, one topic a line.
  route('POST', '/api/subjects/:id/topics', 'staff', ({ params, body, user }) => tx(() => { const s = mySubject(params.id, user.id); const names = text(body.names, 4000).split('\n').map((x) => x.trim().slice(0, 80)).filter(Boolean); must(names.length && names.length <= 100, 'Between 1 and 100 topics'); let added = 0; for (const n of names) added += run('INSERT OR IGNORE INTO topics(id,subject,name) VALUES(?,?,?)', id(), s.id, n).changes; return { added } }))
  route('POST', '/api/topics/:id/review', 'staff', ({ params, body, user }) => review(params.id, body, user.id))
  route('DELETE', '/api/subjects/:id', 'staff', ({ params, user }) => { run('DELETE FROM subjects WHERE id=?', mySubject(params.id, user.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'todays_revision', description: 'Topics to revise today and why', inputSchema: object({}), run: () => plan(owner()).map(({ subject_name, name, why }) => ({ subject: subject_name, topic: name, why })) },
    { name: 'at_risk', description: 'Weak topics in exams within two weeks', inputSchema: object({}), run: () => atRisk(owner()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Studyblocks is running: http://localhost:${await build().listen()}`)
