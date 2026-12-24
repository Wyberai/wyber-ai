// Quiet Harbour Hypnotherapy: one habit at a time. A free first talk that may end
// in an honest "not for you", one agreed goal with a score, sessions with a
// recording to listen to, and progress the client can see.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, programme TEXT NOT NULL, story TEXT NOT NULL, screen TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'talk', date TEXT, time TEXT, goal TEXT NOT NULL DEFAULT '', start_score INTEGER, sessions INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL DEFAULT 0, advice TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS appointments(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, date TEXT NOT NULL, time TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, script TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS logs(client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, date TEXT NOT NULL, score INTEGER NOT NULL, listened INTEGER NOT NULL, PRIMARY KEY(client, date));
`
export const PROGRAMMES = ['Sleep programme', 'Stop smoking', 'Exam nerves', 'Flying fear', 'Public speaking', 'Stress reset', 'Sports focus', 'Single session']
// Conditions where hypnotherapy needs a doctor's say first.
export const SCREEN = ['Epilepsy', 'Psychosis or schizophrenia', 'Bipolar disorder', 'Recent head injury']
const TIMES = ['09:30', '11:00', '13:30', '15:00', '18:00']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'quiet-harbour-hypnotherapy', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3367), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { practice: 'Quiet Harbour Hypnotherapy', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const taken = (date, time) => !!get("SELECT 1 FROM clients WHERE state='talk' AND date=? AND time=? UNION SELECT 1 FROM appointments WHERE date=? AND time=?", date, time, date, time)
  const slots = () => { const out = []; for (let i = 1; out.length < 15 && i < 30; i++) { const date = addDays(today(), i); if ([0].includes(new Date(date + 'T12:00:00').getDay())) continue; for (const time of TIMES) if (!taken(date, time)) out.push({ date, time }) } return out }
  const free = (b) => must(slots().some((s) => s.date === b.date && s.time === b.time), 'That time has gone', 409)
  const client = (cid) => { const c = get('SELECT * FROM clients WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const appts = (c) => all('SELECT id, date, time, done, paid, script, note FROM appointments WHERE client=? ORDER BY date, time', c.id)
  const logs = (c) => all('SELECT date, score, listened FROM logs WHERE client=? ORDER BY date', c.id)
  const book = (b) => tx(() => { free(b); must(PROGRAMMES.includes(b.programme), 'Choose a programme'); const flagged = (Array.isArray(b.screen) ? b.screen : []).filter((x) => SCREEN.includes(x)); const token = id() + id(), mail = email(b.email); run('INSERT INTO clients(id,token,name,email,phone,programme,story,screen,date,time,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.programme, str(b.story, 'What would you like to change', 1000), flagged.join(', '), b.date, b.time, now().getTime()); notify(mail, `Free first talk ${b.date} at ${b.time}`, `Your page: /?me=${token}`); emit('talk.booked', { date: b.date }); return { token, flagged: flagged.length > 0 } })
  const move = (cid, b, user) => tx(() => {
    const c = client(cid)
    if (b.what === 'agree') { must(c.state === 'talk', 'Already decided', 409); must(!c.screen || b.cleared, `${c.screen}: a doctor's agreement is needed first`, 409); run("UPDATE clients SET state='agreed', goal=?, start_score=?, sessions=?, price=?, date=NULL, time=NULL WHERE id=?", str(b.goal, 'The goal, in their words', 300), int(b.score, 'Score today', 0, 10), int(b.sessions, 'Sessions', 1, 8), int(b.price, 'Price each', 0, 1e6), c.id); notify(c.email, 'Your goal', 'Book your sessions on your page.') }
    else if (b.what === 'decline') { must(c.state === 'talk', 'Already decided', 409); run("UPDATE clients SET state='declined', advice=?, date=NULL, time=NULL WHERE id=?", str(b.advice, 'What might help instead', 600), c.id); notify(c.email, 'After our talk', b.advice) }
    else {
      must(c.state === 'agreed', 'Not on a programme', 409)
      if (b.what === 'done') { const a = get('SELECT * FROM appointments WHERE id=? AND client=? AND done=0', String(b.appointment), c.id); must(a, 'Nothing to complete', 409); must(a.date <= today(), 'Not yet', 409); run('UPDATE appointments SET done=1, script=?, note=? WHERE id=?', str(b.script, 'Words for their recording', 4000), text(b.note, 1000), a.id); notify(c.email, 'Your recording words', 'Listen each night this week.') }
      else if (b.what === 'paid') { must(run('UPDATE appointments SET paid=1 WHERE id=? AND client=? AND paid=0', String(b.appointment), c.id).changes, 'Nothing to record', 409) }
      else { must(b.what === 'finish', 'Unknown action'); run("UPDATE clients SET state='finished' WHERE id=?", c.id) }
    }
    audit(user.name, `${b.what} ${c.id.slice(0, 6)}`)
  })
  const own = (token) => { const c = get('SELECT * FROM clients WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => { const list = appts(c); const canBook = c.state === 'agreed' && list.length < c.sessions && list.every((a) => a.done); return { practice: setting('practice'), phone: setting('phone'), currency: setting('currency'), today: today(), name: c.name, programme: c.programme, state: c.state, date: c.date, time: c.time, goal: c.goal, startScore: c.start_score, sessions: c.sessions, price: c.price, advice: c.advice, appointments: list.map(({ note, ...a }) => a), logs: logs(c), canBook, slots: canBook ? slots() : [] } }

  route('GET', '/api/public/practice', 'anyone', () => ({ practice: setting('practice'), phone: setting('phone'), programmes: PROGRAMMES, screen: SCREEN, slots: slots() }))
  route('POST', '/api/public/clients', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); const c = own(params.token); tx(() => { must(c.state === 'agreed', 'Your programme is not open', 409); if (body.what === 'book') { must(theirs(c).canBook, 'One session at a time', 409); free(body); run('INSERT INTO appointments(id,client,date,time) VALUES(?,?,?,?)', id(), c.id, body.date, body.time) } else { must(body.what === 'log', 'Unknown action'); run('INSERT INTO logs VALUES(?,?,?,?) ON CONFLICT(client,date) DO UPDATE SET score=excluded.score, listened=excluded.listened', c.id, today(), int(body.score, 'Score', 0, 10), body.listened ? 1 : 0) } }); return theirs(own(params.token)) })
  route('GET', '/api/practice', 'staff', () => ({ today: today(), currency: setting('currency'), clients: all('SELECT * FROM clients ORDER BY date IS NULL, date, time, at DESC').map(({ token, ...c }) => ({ ...c, appointments: appts(c), logs: logs(c) })) }))
  route('POST', '/api/clients/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'talk_slots', description: 'Free first talk times', inputSchema: object({}), run: () => slots() })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Quiet Harbour Hypnotherapy is running: http://localhost:${await build().listen()}`)
