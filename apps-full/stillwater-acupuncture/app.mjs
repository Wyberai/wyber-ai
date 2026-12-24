// Stillwater Acupuncture: unhurried treatment, clear expectations. Booked
// sessions, a health screen that stops unsafe bookings, a score before each
// session, and a review point that stops a course which is not helping.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS patients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, born TEXT NOT NULL, aim TEXT NOT NULL, flags TEXT NOT NULL, cleared TEXT, review_after INTEGER NOT NULL DEFAULT 4, stopped TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, kind TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, price INTEGER NOT NULL, score INTEGER, state TEXT NOT NULL DEFAULT 'booked', notes TEXT NOT NULL DEFAULT '', advice TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS reviews(patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, date TEXT NOT NULL, outcome TEXT NOT NULL, note TEXT NOT NULL);
`
export const KINDS = { 'First session': 7500, 'Follow up': 5500, 'Cupping': 4800, 'Back pain plan': 5500, 'Migraine support': 5500, 'Sleep plan': 5500, 'Community clinic': 3800, 'Home visit': 9000 }
export const FLAGS = { pregnant: 'Pregnant, or might be', thinners: 'Taking blood thinners', pacemaker: 'Pacemaker or implanted device', epilepsy: 'Epilepsy', infection: 'Fever or skin infection now' }
export const SLOTS = ['09:00', '10:15', '11:30', '14:00', '15:15', '16:30', '17:45']
export const OUTCOMES = ['Helping, carry on', 'Some help, try two more', 'Not helping, stop']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stillwater-acupuncture', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3394), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { clinic: 'Stillwater Acupuncture', currency: 'GBP', phone: '01234 000000', registration: 'Add your professional registration here' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['clinic', 'currency', 'phone', 'registration'] })
  const today = () => isoDay(now())
  const free = (date) => { const d = day(date); must(d > today() && d <= addDays(today(), 60), 'A date in the next two months'); if (new Date(d + 'T12:00:00').getDay() === 0) return []; return SLOTS.filter((t) => !get("SELECT 1 FROM sessions_ WHERE date=? AND time=? AND state<>'cancelled'", d, t)) }
  const addSession = (p, b) => { must(Object.hasOwn(KINDS, b.kind), 'Which session?'); must(free(b.date).includes(b.time), 'That time has gone', 409); run('INSERT INTO sessions_(id,patient,kind,date,time,price) VALUES(?,?,?,?,?,?)', id(), p, b.kind, b.date, b.time, KINDS[b.kind]) }
  const book = (b) => tx(() => {
    const mail = email(b.email); must(!get('SELECT 1 FROM patients WHERE email=?', mail), `You are already with us: use the link we sent, or ring ${setting('phone')}`, 409)
    const born = day(b.born); must((Date.parse(today()) - Date.parse(born)) / 31557600000 >= 18, 'We treat adults only; please ring about under 18s', 409)
    const flags = Object.keys(FLAGS).filter((f) => (b.flags ?? []).includes(f)); const pid = id(), token = id() + id()
    run('INSERT INTO patients(id,token,name,email,phone,born,aim,flags) VALUES(?,?,?,?,?,?,?,?)', pid, token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), born, str(b.aim, 'What would you like help with', 600), JSON.stringify(flags))
    addSession(pid, { ...b, kind: 'First session' }); notify(mail, `First session ${b.date} at ${b.time}`, `Your page: /?me=${token}`); emit('patient.new', {}); return { token, checkFirst: flags.length > 0 }
  })
  const own = (token) => { const p = get('SELECT * FROM patients WHERE token=?', token); must(p, 'Not found', 404); return p }
  const sessions = (p) => all('SELECT * FROM sessions_ WHERE patient=? ORDER BY date DESC, time DESC', p.id)
  const reviews = (p) => all('SELECT date, outcome, note FROM reviews WHERE patient=? ORDER BY date DESC, rowid DESC', p.id)
  const done = (p) => get("SELECT COUNT(*) n FROM sessions_ WHERE patient=? AND state='done'", p.id).n
  const reviewDue = (p) => !p.stopped && done(p) >= p.review_after
  const theirs = (p) => ({ clinic: setting('clinic'), phone: setting('phone'), registration: setting('registration'), currency: setting('currency'), today: today(), name: p.name, aim: p.aim, kinds: Object.keys(KINDS).filter((k) => k !== 'First session'), stopped: p.stopped, reviewAfter: p.review_after, done: done(p), reviews: reviews(p), sessions: sessions(p).map((s) => ({ id: s.id, kind: s.kind, date: s.date, time: s.time, price: s.price, score: s.score, state: s.state, advice: s.advice, paid: !!s.paid })) })
  const act = (p, b) => tx(() => {
    if (b.what === 'book') { must(!p.stopped, 'This course has ended: please ring us to talk', 409); must(!reviewDue(p), 'Your review comes first', 409); must(!get("SELECT 1 FROM sessions_ WHERE patient=? AND state='booked'", p.id), 'A session is already booked', 409); addSession(p.id, b) }
    else if (b.what === 'score') { must(run("UPDATE sessions_ SET score=? WHERE id=? AND patient=? AND state='booked'", int(b.score, 'Score 0 to 10', 0, 10), String(b.session), p.id).changes, 'Nothing to score', 404) }
    else { must(b.what === 'cancel', 'Unknown action'); const s = get("SELECT * FROM sessions_ WHERE id=? AND patient=? AND state='booked'", String(b.session), p.id); must(s, 'Nothing to cancel', 404); must(s.date > addDays(today(), 1), 'Within a day, please ring', 409); run("UPDATE sessions_ SET state='cancelled' WHERE id=?", s.id) }
  })
  route('GET', '/api/public/clinic', 'anyone', () => ({ clinic: setting('clinic'), phone: setting('phone'), registration: setting('registration'), currency: setting('currency'), today: today(), kinds: KINDS, flags: FLAGS }))
  route('GET', '/api/public/free', 'anyone', ({ query, req }) => { limit('f:' + req.socket.remoteAddress, 60); return free(query.date) })
  route('POST', '/api/public/patients', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); act(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/clinic', 'staff', () => ({ today: today(), currency: setting('currency'), outcomes: OUTCOMES, diary: all("SELECT s.id, s.kind, s.date, s.time, s.score, s.patient, p.name, p.phone, p.flags, p.cleared FROM sessions_ s JOIN patients p ON p.id=s.patient WHERE s.state='booked' ORDER BY s.date, s.time").map((s) => ({ ...s, flags: JSON.parse(s.flags).map((f) => FLAGS[f]) })), patients: all('SELECT * FROM patients ORDER BY name').map(({ token, ...p }) => ({ ...p, flags: JSON.parse(p.flags).map((f) => FLAGS[f]), done: done(p), due: reviewDue(p), sessions: sessions(p), reviews: reviews(p) })) }))
  route('POST', '/api/patients/:id', 'staff', ({ params, body, user }) => tx(() => {
    const p = get('SELECT * FROM patients WHERE id=?', params.id); must(p, 'Not found', 404)
    if (body.what === 'clear') { must(JSON.parse(p.flags).length && !p.cleared, 'Nothing to clear', 409); run('UPDATE patients SET cleared=? WHERE id=?', `${today()} ${user.name}: ${str(body.note, 'What you checked', 400)}`, p.id) }
    else if (body.what === 'review') { must(done(p) > 0, 'No sessions yet', 409); must(OUTCOMES.includes(body.outcome), 'What is the outcome?'); run('INSERT INTO reviews VALUES(?,?,?,?)', p.id, today(), body.outcome, str(body.note, 'What you agreed', 600)); if (body.outcome === OUTCOMES[2]) { run('UPDATE patients SET stopped=? WHERE id=?', today(), p.id); run("UPDATE sessions_ SET state='cancelled' WHERE patient=? AND state='booked'", p.id) } else run('UPDATE patients SET review_after=?, stopped=\'\' WHERE id=?', done(p) + (body.outcome === OUTCOMES[1] ? 2 : 4), p.id); notify(p.email, 'Your review', body.outcome) }
    else { const s = get('SELECT * FROM sessions_ WHERE id=? AND patient=?', String(body.session), p.id); must(s, 'Not found', 404); if (body.what === 'done') { must(s.state === 'booked' && s.date <= today(), 'Not yet', 409); must(!JSON.parse(p.flags).length || p.cleared, 'Check the health flags and record it first', 409); run("UPDATE sessions_ SET state='done', notes=?, advice=? WHERE id=?", str(body.notes, 'Treatment notes', 1500), text(body.advice, 600), s.id) } else if (body.what === 'paid') { must(s.state === 'done' && !s.paid, 'Nothing owed', 409); run('UPDATE sessions_ SET paid=1 WHERE id=?', s.id) } else { must(body.what === 'cancel' && s.state === 'booked', 'Unknown action', 409); run("UPDATE sessions_ SET state='cancelled' WHERE id=?", s.id) } }
    audit(user.name, `${body.what} patient ${p.id}`)
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_times', description: 'Free session times on a date. No patient details.', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => free(a.date) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stillwater Acupuncture is running: http://localhost:${await build().listen()}`)
