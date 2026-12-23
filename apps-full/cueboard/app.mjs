// Cueboard: an editorial calendar. Pitches, assignments with word count and fee,
// drafts that keep every version, edit sign-off, a dated calendar and pay.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS writers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS stories(id TEXT PRIMARY KEY, title TEXT NOT NULL, angle TEXT NOT NULL DEFAULT '', section TEXT NOT NULL, writer_id TEXT REFERENCES writers(id), editor_id TEXT, stage TEXT NOT NULL DEFAULT 'pitched', words INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0, due TEXT, publish TEXT, url TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY, story_id TEXT NOT NULL REFERENCES stories(id), n INTEGER NOT NULL, body TEXT NOT NULL, words INTEGER NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, story_id TEXT NOT NULL REFERENCES stories(id), note TEXT NOT NULL, who TEXT NOT NULL, shared INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
`
export const countWords = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cueboard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3047), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { title: 'The Allotment Quarterly', currency: 'USD', sections: 'Features,News,Reviews,Columns' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['title', 'currency', 'sections'] })
  const today = () => isoDay(now())
  const sections = () => setting('sections').split(',').map((s) => s.trim()).filter(Boolean)

  const story = (sid) => { const s = get('SELECT s.*, w.name writer, u.name editor FROM stories s LEFT JOIN writers w ON w.id=s.writer_id LEFT JOIN users u ON u.id=s.editor_id WHERE s.id=?', String(sid)); must(s, 'Story not found', 404); return s }
  const latest = (sid) => get('SELECT * FROM drafts WHERE story_id=? ORDER BY n DESC LIMIT 1', sid)
  const shape = (s) => { const d = latest(s.id); return { ...s, draftWords: d?.words ?? 0, over: !!d && s.words > 0 && d.words > s.words * 1.1, late: !!s.due && ['commissioned', 'writing'].includes(s.stage) && s.due < today() } }
  const stories = () => all('SELECT id FROM stories ORDER BY publish IS NULL, publish, created').map((x) => shape(story(x.id)))
  const addNote = (sid, note, who, shared) => run('INSERT INTO notes VALUES(?,?,?,?,?,?)', id(), sid, note, who, shared ? 1 : 0, now().getTime())
  function pitch(b, writerId) {
    must(sections().includes(b.section), 'Choose a section')
    const sid = id()
    run('INSERT INTO stories(id,title,angle,section,writer_id,created) VALUES(?,?,?,?,?,?)', sid, str(b.title, 'Headline', 160), str(b.angle, 'The angle', 2000), b.section, writerId || null, now().getTime())
    emit('story.pitched', { title: b.title })
    return sid
  }
  const commission = (sid, b, user) => tx(() => {
    const s = story(sid)
    must(s.stage === 'pitched', 'Already commissioned', 409)
    const w = get('SELECT * FROM writers WHERE id=?', String(b.writerId))
    must(w, 'Choose a writer')
    const words = int(b.words, 'Words', 50, 50000), fee = int(b.fee, 'Fee', 0, 1e9), due = day(b.due)
    must(due >= today(), 'The deadline has passed')
    run("UPDATE stories SET stage='writing', writer_id=?, editor_id=?, words=?, fee=?, due=? WHERE id=?", w.id, user.id, words, fee, due, s.id)
    notify(w.email, `Commission: ${s.title}`, `${words} words by ${due}. File here: /?writer=${w.token}`)
    audit(user.name, `commissioned ${s.title}`)
  })
  // Every filing is kept; nothing is overwritten.
  function file(sid, body, who) {
    const s = story(sid)
    must(['writing', 'editing'].includes(s.stage), 'This story is not open for drafts', 409)
    const t = str(body, 'The draft', 150_000)
    run('INSERT INTO drafts VALUES(?,?,?,?,?,?,?)', id(), s.id, (latest(s.id)?.n ?? 0) + 1, t, countWords(t), who, now().getTime())
    run("UPDATE stories SET stage='editing' WHERE id=?", s.id)
    emit('draft.filed', { title: s.title, words: countWords(t) })
  }
  const back = (sid, note, user) => tx(() => {
    const s = story(sid)
    must(s.stage === 'editing', 'Nothing is in edit', 409)
    const words = str(note, 'What needs doing', 2000)
    run("UPDATE stories SET stage='writing' WHERE id=?", s.id)
    addNote(s.id, words, user.name, true)
    const w = get('SELECT * FROM writers WHERE id=?', s.writer_id)
    notify(w.email, `Back to you: ${s.title}`, words)
  })
  const schedule = (sid, b) => { const s = story(sid); must(s.stage !== 'published', 'Already published', 409); run('UPDATE stories SET publish=? WHERE id=?', b.publish ? day(b.publish) : null, s.id) }
  const publish = (sid, url, user) => tx(() => {
    const s = story(sid)
    must(s.stage === 'editing', 'It needs a draft in edit', 409)
    must(user.role === 'owner' || user.id !== s.editor_id || all('SELECT id FROM users').length === 1, 'Ask the chief editor to pass this', 403)
    const link = text(url, 500)
    must(!link || /^https?:\/\//.test(link), 'The link must start with http:// or https://')
    run("UPDATE stories SET stage='published', url=?, publish=COALESCE(publish, ?) WHERE id=?", link, today(), s.id)
    audit(user.name, `published ${s.title}`)
    emit('story.published', { title: s.title, url: link })
  })
  const full = (sid) => { const s = story(sid); return { ...shape(s), drafts: all('SELECT n, body, words, who, at FROM drafts WHERE story_id=? ORDER BY n DESC', s.id), notes: all('SELECT note, who, shared, at FROM notes WHERE story_id=? ORDER BY at DESC, rowid DESC', s.id) } }

  route('GET', '/api/stories', 'staff', stories)
  route('GET', '/api/stories/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/stories', 'staff', ({ body }) => ({ id: pitch(body, body.writerId) }))
  route('POST', '/api/stories/:id/commission', 'owner', ({ params, body, user }) => commission(params.id, body, user))
  route('POST', '/api/stories/:id/draft', 'staff', ({ params, body, user }) => tx(() => file(params.id, body.body, user.name)))
  route('POST', '/api/stories/:id/back', 'staff', ({ params, body, user }) => back(params.id, body.note, user))
  route('POST', '/api/stories/:id/schedule', 'staff', ({ params, body }) => schedule(params.id, body))
  route('POST', '/api/stories/:id/publish', 'staff', ({ params, body, user }) => publish(params.id, body.url, user))
  route('POST', '/api/stories/:id/note', 'staff', ({ params, body, user }) => { addNote(story(params.id).id, str(body.note, 'Note', 2000), user.name, false) })
  route('GET', '/api/writers', 'staff', () => all('SELECT * FROM writers ORDER BY name').map((w) => ({ ...w, ...get("SELECT COALESCE(SUM(CASE WHEN stage='published' AND paid=0 THEN fee END),0) owed, COALESCE(SUM(CASE WHEN paid=1 THEN fee END),0) paid, COALESCE(SUM(stage IN ('writing','editing')),0) open FROM stories WHERE writer_id=?", w.id) })))
  route('POST', '/api/writers', 'owner', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM writers WHERE email=?', to), 'That writer is already here', 409); run('INSERT INTO writers VALUES(?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 120), to) })
  route('POST', '/api/writers/:id/pay', 'owner', ({ params, user }) => tx(() => { const r = run("UPDATE stories SET paid=1 WHERE writer_id=? AND stage='published' AND paid=0", params.id); must(r.changes, 'Nothing is owed', 409); audit(user.name, 'marked fees paid') }))

  const byToken = (t) => { const w = get('SELECT * FROM writers WHERE token=?', t); must(w, 'That link does not work', 404); return w }
  const desk = (w) => ({ name: w.name, title: setting('title'), currency: setting('currency'), sections: sections(), stories: all('SELECT id FROM stories WHERE writer_id=? ORDER BY created DESC LIMIT 30', w.id).map((x) => { const s = story(x.id); const d = latest(s.id); return { id: s.id, title: s.title, stage: s.stage, words: s.words, fee: s.fee, due: s.due, paid: !!s.paid, draft: d?.body ?? '', notes: all('SELECT note, who, at FROM notes WHERE story_id=? AND shared=1 ORDER BY at DESC', s.id) } }) })
  route('GET', '/api/public/writer/:token', 'anyone', ({ params }) => desk(byToken(params.token)))
  route('POST', '/api/public/writer/:token', 'anyone', ({ params, body, req }) => tx(() => {
    limit('writer:' + req.socket.remoteAddress, 30)
    const w = byToken(params.token)
    if (body.pitch) pitch(body.pitch, w.id)
    else { must(story(body.story).writer_id === w.id, 'Story not found', 404); file(body.story, body.body, w.name) }
    return desk(w)
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'stories', description: 'Stories with stage, deadline, publish date and word counts', inputSchema: object({}), run: () => stories() },
    { name: 'story', description: 'One story with its drafts and notes', inputSchema: object({ storyId: s }, ['storyId']), run: (a) => full(a.storyId) },
    { name: 'pitch_story', description: 'Add a pitch', inputSchema: object({ title: s, angle: s, section: s }, ['title', 'angle', 'section']), run: (a) => ({ id: pitch(a) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cueboard is running: http://localhost:${await build().listen()}`)
