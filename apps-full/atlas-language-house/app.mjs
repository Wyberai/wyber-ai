// Atlas Language House: speak on day one. A short level check, classes of eight
// at most matched to language and level, a waiting list, and a tally of how much
// each learner has actually spoken.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, name TEXT NOT NULL, language TEXT NOT NULL, level TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, price INTEGER NOT NULL, weeks INTEGER NOT NULL, starts TEXT NOT NULL, size INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS learners(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, language TEXT NOT NULL, level TEXT NOT NULL, UNIQUE(email, language));
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, class TEXT NOT NULL REFERENCES classes(id), learner TEXT NOT NULL REFERENCES learners(id) ON DELETE CASCADE, state TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, UNIQUE(class, learner));
CREATE TABLE IF NOT EXISTS sessions_(class TEXT NOT NULL REFERENCES classes(id), learner TEXT NOT NULL REFERENCES learners(id) ON DELETE CASCADE, date TEXT NOT NULL, here INTEGER NOT NULL, spoke INTEGER NOT NULL, PRIMARY KEY(class, learner, date));
`
export const LANGUAGES = ['Spanish', 'French', 'German', 'Japanese']
export const LEVELS = ['New', 'Getting by', 'Comfortable']
// Three plain questions; the level is how many they can already do.
export const QUESTIONS = ['I can order food and ask the price', 'I can talk about what I did last weekend', 'I can follow people chatting at normal speed']
export const levelFor = (yes) => (yes >= 3 ? 'Comfortable' : yes >= 1 ? 'Getting by' : 'New')
const CLASSES = [['Beginner evenings', 'Spanish', 'New', 2, '18:30', 14000, 10, 8], ['Beginner evenings', 'French', 'New', 3, '18:30', 14000, 10, 8], ['Weekend intensive', 'German', 'New', 6, '10:00', 18000, 4, 8], ['Conversation club', 'Spanish', 'Getting by', 4, '19:00', 9000, 8, 8], ['Exam prep', 'French', 'Comfortable', 1, '18:00', 22000, 12, 6], ['Business language', 'German', 'Getting by', 2, '08:00', 26000, 10, 6], ['Holiday survival', 'Japanese', 'New', 4, '18:30', 9500, 6, 8], ['Teen class', 'Japanese', 'Getting by', 6, '13:00', 12000, 10, 8]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'atlas-language-house', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3320), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Atlas Language House', currency: 'GBP' }); if (!get('SELECT 1 FROM classes LIMIT 1')) { const t = options.now ? options.now() : new Date(); for (const [name, lang, level, wd, time, price, weeks, size] of CLASSES) { let d = addDays(isoDay(t), 7); while (new Date(d + 'T12:00:00').getDay() !== wd) d = addDays(d, 1); run('INSERT INTO classes VALUES(?,?,?,?,?,?,?,?,?,?)', id(), name, lang, level, wd, time, price, weeks, d, size) } } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency'] })
  const today = () => isoDay(now())
  const ends = (c) => addDays(c.starts, (c.weeks - 1) * 7)
  const seated = (cid) => get("SELECT COUNT(*) n FROM places WHERE class=? AND state='in'", cid).n
  const open = () => all('SELECT * FROM classes ORDER BY starts, time').filter((c) => ends(c) >= today()).map((c) => ({ ...c, ends: ends(c), left: c.size - seated(c.id) }))
  const klass = (cid) => { const c = get('SELECT * FROM classes WHERE id=?', String(cid)); must(c, 'Class not found', 404); return c }
  const seat = (l, c) => { must(c.language === l.language && c.level === l.level, `That class is for ${c.level.toLowerCase()} ${c.language} speakers`, 409); must(ends(c) >= today(), 'That course has finished', 409); must(!get('SELECT 1 FROM places WHERE class=? AND learner=?', c.id, l.id), 'You already have that class', 409); const state = seated(c.id) < c.size ? 'in' : 'wait'; run('INSERT INTO places(id,class,learner,state,at) VALUES(?,?,?,?,?)', id(), c.id, l.id, state, now().getTime()); return state }
  const join_ = (b) => tx(() => {
    must(LANGUAGES.includes(b.language), 'Which language?')
    const yes = Array.isArray(b.can) ? new Set(b.can.map(Number).filter((n) => n >= 0 && n < QUESTIONS.length)).size : 0
    const mail = email(b.email); must(!get('SELECT 1 FROM learners WHERE email=? AND language=?', mail, b.language), 'You have a learner page already. Use its link.', 409)
    const token = id() + id(), lid = id()
    run('INSERT INTO learners VALUES(?,?,?,?,?,?)', lid, token, str(b.name, 'Your name', 80), mail, b.language, levelFor(yes))
    notify(mail, 'Your level and classes', 'Your page shows what fits.')
    emit('learner.added', { language: b.language })
    return { token }
  })
  // Leaving a class gives the seat to whoever has waited longest.
  const drop = (l, cid) => tx(() => { const p = get('SELECT * FROM places WHERE class=? AND learner=?', String(cid), l.id); must(p, 'Not in that class', 404); run('DELETE FROM places WHERE id=?', p.id); if (p.state !== 'in') return; const next = get("SELECT p.id, x.email FROM places p JOIN learners x ON x.id=p.learner WHERE p.class=? AND p.state='wait' ORDER BY p.at, p.rowid LIMIT 1", p.class); if (next) { run("UPDATE places SET state='in' WHERE id=?", next.id); notify(next.email, 'A place has opened', 'You are in the class.') } })
  const register = (cid, b, user) => tx(() => { const c = klass(cid), date = day(b.date); must(date >= c.starts && date <= ends(c) && date <= today() && new Date(date + 'T12:00:00').getDay() === c.weekday, 'Not a lesson date for this class', 409); must(Array.isArray(b.rows), 'No register'); for (const r of b.rows) { must(get("SELECT 1 FROM places WHERE class=? AND learner=? AND state='in'", c.id, String(r.learner)), 'Not in this class', 404); run('INSERT INTO sessions_ VALUES(?,?,?,?,?) ON CONFLICT(class,learner,date) DO UPDATE SET here=excluded.here, spoke=excluded.spoke', c.id, r.learner, date, r.here ? 1 : 0, r.here ? int(r.spoke || 0, 'Times spoken', 0, 99) : 0) } audit(user.name, `register for ${c.name}`) })
  const own = (token) => { const l = get('SELECT * FROM learners WHERE token=?', token); must(l, 'Not found', 404); return l }
  const theirs = (l) => ({ school: setting('school'), currency: setting('currency'), name: l.name, language: l.language, level: l.level, classes: open().filter((c) => c.language === l.language && c.level === l.level).map((c) => ({ ...c, mine: get('SELECT state, paid FROM places WHERE class=? AND learner=?', c.id, l.id) ?? null })), history: all('SELECT date, here, spoke FROM sessions_ WHERE learner=? ORDER BY date', l.id) })

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), currency: setting('currency'), languages: LANGUAGES, questions: QUESTIONS, classes: open() }))
  route('POST', '/api/public/learners', 'anyone', ({ body, req }) => { limit('l:' + req.socket.remoteAddress, 20); return join_(body) })
  route('GET', '/api/public/learner/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/learner/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const l = own(params.token); if (body.what === 'join') tx(() => seat(l, klass(body.class))); else { must(body.what === 'leave', 'Unknown action'); drop(l, body.class) } return theirs(own(params.token)) })
  route('GET', '/api/house', 'staff', () => ({ today: today(), currency: setting('currency'), languages: LANGUAGES, levels: LEVELS, classes: open().map((c) => ({ ...c, people: all('SELECT l.id, l.name, l.email, p.state, p.paid, p.id place, (SELECT COALESCE(SUM(spoke),0) FROM sessions_ s WHERE s.learner=l.id AND s.class=p.class) spoke, (SELECT COALESCE(SUM(here),0) FROM sessions_ s WHERE s.learner=l.id AND s.class=p.class) attended FROM places p JOIN learners l ON l.id=p.learner WHERE p.class=? ORDER BY p.state, p.at', c.id) })), learners: all('SELECT id, name, email, language, level FROM learners ORDER BY rowid DESC') }))
  route('POST', '/api/classes/:id/register', 'staff', ({ params, body, user }) => register(params.id, body, user))
  route('POST', '/api/learners/:id/level', 'staff', ({ params, body }) => { must(LEVELS.includes(body.level), 'Which level?'); must(run('UPDATE learners SET level=? WHERE id=?', body.level, params.id).changes, 'Not found', 404) })
  route('POST', '/api/places/:id/paid', 'owner', ({ params }) => { must(run('UPDATE places SET paid=1-paid WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/classes', 'owner', ({ body }) => { must(LANGUAGES.includes(body.language) && LEVELS.includes(body.level), 'Language and level'); const starts = day(body.starts); must(starts > today(), 'Start in the future'); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time), 'Time as 18:30'); run('INSERT INTO classes VALUES(?,?,?,?,?,?,?,?,?,?)', id(), str(body.name, 'Class name', 60), body.language, body.level, new Date(starts + 'T12:00:00').getDay(), body.time, int(body.price, 'Price', 0, 1e8), int(body.weeks, 'Weeks', 1, 52), starts, int(body.size, 'Places', 1, 8)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'open_classes', description: 'Courses still running with places left and waiting numbers', inputSchema: object({}), run: () => open().map((c) => ({ class: c.name, language: c.language, level: c.level, starts: c.starts, time: c.time, places_left: c.left, waiting: get("SELECT COUNT(*) n FROM places WHERE class=? AND state='wait'", c.id).n })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Atlas Language House is running: http://localhost:${await build().listen()}`)
