// Wordnest: ten new words that stick. Your own word lists, ten new a day at
// most, and each word comes back at widening gaps until it is learned. Get one
// wrong and it starts again sooner.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS words(id TEXT PRIMARY KEY, person TEXT NOT NULL, list TEXT NOT NULL, word TEXT NOT NULL, meaning TEXT NOT NULL, example TEXT NOT NULL DEFAULT '', box INTEGER NOT NULL DEFAULT 0, due TEXT, started TEXT, seen INTEGER NOT NULL DEFAULT 0, right_ INTEGER NOT NULL DEFAULT 0, UNIQUE(person, list, word));
CREATE TABLE IF NOT EXISTS reviews(person TEXT NOT NULL, date TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(person, date));
`
// Days until a word returns after each correct answer; past the last it is learned.
export const GAPS = [1, 2, 4, 9, 21]
const stageOf = (w) => (!w.started ? 'new' : w.box > GAPS.length ? 'learned' : 'practising')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'wordnest', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3212), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Wordnest', perDay: '10' }) })
  const { route, all, get, run, tx, emit, now } = app
  const { setting } = common(app, { editable: ['home', 'perDay'] })
  const today = () => isoDay(now())
  // Reviews that are due come first, then new words up to the day's allowance.
  const session = (pid) => { const due = all('SELECT * FROM words WHERE person=? AND started IS NOT NULL AND box<=? AND due<=? ORDER BY due, rowid LIMIT 40', pid, GAPS.length, today()); const begun = get('SELECT COUNT(*) n FROM words WHERE person=? AND started=?', pid, today()).n; const fresh = all('SELECT * FROM words WHERE person=? AND started IS NULL ORDER BY rowid LIMIT ?', pid, Math.max(0, Number(setting('perDay')) - begun)); return [...due, ...fresh] }
  const stats = (pid) => { const words = all('SELECT * FROM words WHERE person=?', pid); let streak = 0; for (let d = get('SELECT 1 FROM reviews WHERE person=? AND date=?', pid, today()) ? today() : addDays(today(), -1); get('SELECT 1 FROM reviews WHERE person=? AND date=?', pid, d); d = addDays(d, -1)) streak++; const seen = words.reduce((s, w) => s + w.seen, 0); return { new: words.filter((w) => !w.started).length, practising: words.filter((w) => stageOf(w) === 'practising').length, learned: words.filter((w) => stageOf(w) === 'learned').length, accuracy: seen ? Math.round((words.reduce((s, w) => s + w.right_, 0) / seen) * 100) : 0, streak } }
  const overview = (pid) => ({ queue: session(pid).map((w) => ({ id: w.id, word: w.word, meaning: w.meaning, example: w.example, stage: stageOf(w), list: w.list })), stats: stats(pid), words: all('SELECT * FROM words WHERE person=? ORDER BY list, word', pid).map((w) => ({ id: w.id, list: w.list, word: w.word, meaning: w.meaning, stage: stageOf(w), due: w.due })) })
  const add = (pid, list, rows) => tx(() => { const name = str(list, 'List', 40); must(Array.isArray(rows) && rows.length >= 1 && rows.length <= 200, 'One to two hundred words at a time'); must(get('SELECT COUNT(*) n FROM words WHERE person=?', pid).n + rows.length <= 5000, 'That is a lot of words', 409); let added = 0; for (const r of rows) added += run('INSERT OR IGNORE INTO words(id,person,list,word,meaning,example) VALUES(?,?,?,?,?,?)', id(), pid, name, str(r.word, 'Word', 80), str(r.meaning, 'Meaning', 200), text(r.example, 300)).changes; return { added: Number(added) } })
  const answer = (pid, wid, right) => tx(() => { const w = get('SELECT * FROM words WHERE id=? AND person=?', String(wid), pid); must(w, 'Word not found', 404); must(session(pid).some((x) => x.id === w.id), 'That word is not due yet', 409); const box = right ? w.box + 1 : 0; const due = box > GAPS.length ? null : right ? addDays(today(), GAPS[box - 1]) : today(); run('UPDATE words SET box=?, due=?, started=COALESCE(started,?), seen=seen+1, right_=right_+? WHERE id=?', box, due, today(), right ? 1 : 0, w.id); run('INSERT INTO reviews VALUES(?,?,1) ON CONFLICT(person,date) DO UPDATE SET n=n+1', pid, today()); if (box === GAPS.length + 1) emit('word.learned', { word: w.word }); return { stage: box > GAPS.length ? 'learned' : 'practising', due } })

  route('GET', '/api/overview', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/words', 'staff', ({ user, body }) => add(user.id, body.list, body.words))
  route('POST', '/api/words/:id/answer', 'staff', ({ user, params, body }) => answer(user.id, params.id, !!body.right))
  route('DELETE', '/api/words/:id', 'staff', ({ user, params }) => { run('DELETE FROM words WHERE id=? AND person=?', params.id, user.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'word_progress', description: 'How many of the owner’s words are new, practising and learned', inputSchema: object({}), run: () => stats(owner()) },
    { name: 'add_words', description: 'Add words with meanings to one of the owner’s lists', inputSchema: object({ list: { type: 'string' }, words: { type: 'array', items: object({ word: { type: 'string' }, meaning: { type: 'string' }, example: { type: 'string' } }, ['word', 'meaning']) } }, ['list', 'words']), run: (a) => add(owner(), a.list, a.words) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Wordnest is running: http://localhost:${await build().listen()}`)
