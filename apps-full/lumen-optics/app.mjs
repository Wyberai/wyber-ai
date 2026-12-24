// Lumen Optics: frames you forget you are wearing. A forty minute test, the
// prescription written up by the optician, glasses tracked from lab to fitting,
// and a recall when the next test falls due.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS patients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, born TEXT NOT NULL, recall TEXT);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, kind TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS scripts_(id TEXT PRIMARY KEY, patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, date TEXT NOT NULL, rsph REAL NOT NULL, rcyl REAL NOT NULL, raxis INTEGER NOT NULL, lsph REAL NOT NULL, lcyl REAL NOT NULL, laxis INTEGER NOT NULL, pd INTEGER NOT NULL, advice TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, frame TEXT NOT NULL, lens TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'ordered', made TEXT NOT NULL);
`
export const KINDS = ['Eye test', "Children's test", 'Contact lens fit', 'Varifocal fitting', 'Home visit']
const TIMES = ['09:00', '09:45', '10:30', '11:15', '13:30', '14:15', '15:00', '15:45', '16:30']
export const STEPS = ['ordered', 'at the lab', 'ready to fit', 'collected']
// Under 16 and over 70 are seen yearly, everyone else every two years.
export function recallDate(born, seen) {
  const age = Number(seen.slice(0, 4)) - Number(born.slice(0, 4)) - (seen.slice(5) < born.slice(5) ? 1 : 0)
  const years = age < 16 || age >= 70 ? 1 : 2
  return `${Number(seen.slice(0, 4)) + years}-${seen.slice(5) === '02-29' ? '02-28' : seen.slice(5)}`
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lumen-optics', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3330), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { practice: 'Lumen Optics', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const free = (date) => { if (date <= today() || date > addDays(today(), 60) || new Date(date + 'T12:00:00').getDay() === 0) return []; const busy = all("SELECT time FROM visits WHERE date=? AND state<>'cancelled'", date).map((v) => v.time); return TIMES.filter((t) => !busy.includes(t)) }
  const patient = (pid) => { const p = get('SELECT * FROM patients WHERE id=?', String(pid)); must(p, 'Patient not found', 404); return p }
  const book = (b) => tx(() => {
    must(KINDS.includes(b.kind), 'What kind of visit?'); const date = day(b.date); must(free(date).includes(b.time), 'That time has just gone', 409)
    const mail = email(b.email), born = day(b.born); must(born <= today(), 'Check the date of birth')
    // A returning patient keeps their private page: we never hand it to whoever types the address.
    let p = get('SELECT * FROM patients WHERE email=?', mail)
    const known = !!p
    if (!p) { const pid = id(); run('INSERT INTO patients(id,token,name,email,phone,born) VALUES(?,?,?,?,?,?)', pid, id() + id(), str(b.name, 'Name', 80), mail, str(b.phone, 'Phone', 30), born); p = patient(pid) }
    run('INSERT INTO visits(id,patient,kind,date,time) VALUES(?,?,?,?,?)', id(), p.id, b.kind, date, b.time)
    notify(mail, `${b.kind}: ${date} at ${b.time}`, `Bring your current glasses. Your page: /?me=${p.token}`)
    emit('visit.booked', { date })
    return known ? { sent: true } : { token: p.token }
  })
  const num = (v, what, min, max) => { const n = Number(v); must(v !== '' && Number.isFinite(n) && n >= min && n <= max, `${what} from ${min} to ${max}`); return Math.round(n * 4) / 4 }
  const prescribe = (p, b, user) => tx(() => { run('INSERT INTO scripts_ VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), p.id, today(), num(b.rsph, 'Right sphere', -20, 20), num(b.rcyl, 'Right cylinder', -8, 8), int(b.raxis || 0, 'Right axis', 0, 180), num(b.lsph, 'Left sphere', -20, 20), num(b.lcyl, 'Left cylinder', -8, 8), int(b.laxis || 0, 'Left axis', 0, 180), int(b.pd, 'Pupil distance', 40, 85), text(b.advice, 600)); run('UPDATE patients SET recall=? WHERE id=?', recallDate(p.born, today()), p.id); run("UPDATE visits SET state='seen' WHERE patient=? AND date<=? AND state='booked'", p.id, today()); audit(user.name, 'wrote a prescription') })
  const order = (p, b) => { must(get('SELECT 1 FROM scripts_ WHERE patient=? AND date>=?', p.id, addDays(today(), -730)), 'Needs a prescription from the last two years', 409); run('INSERT INTO orders(id,patient,frame,lens,price,made) VALUES(?,?,?,?,?,?)', id(), p.id, str(b.frame, 'Frame', 80), str(b.lens, 'Lens', 80), int(b.price, 'Price', 0, 1e7), today()) }
  const advance = (oid) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state !== 'collected', 'Nothing to move on', 409); const next = STEPS[STEPS.indexOf(o.state) + 1]; run('UPDATE orders SET state=? WHERE id=?', next, o.id); if (next === 'ready to fit') notify(patient(o.patient).email, 'Your glasses are ready', 'Come in and we will adjust them until they are right.') })
  const due = () => all('SELECT id, name, email, recall FROM patients WHERE recall IS NOT NULL AND recall<=? ORDER BY recall', addDays(today(), 30)).filter((p) => !get("SELECT 1 FROM visits WHERE patient=? AND state='booked' AND date>=?", p.id, today()))
  const own = (token) => { const p = get('SELECT * FROM patients WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ practice: setting('practice'), phone: setting('phone'), currency: setting('currency'), today: today(), name: p.name, recall: p.recall, visits: all("SELECT id, kind, date, time, state FROM visits WHERE patient=? AND state<>'cancelled' ORDER BY date DESC", p.id), prescription: get('SELECT date, rsph, rcyl, raxis, lsph, lcyl, laxis, pd, advice FROM scripts_ WHERE patient=? ORDER BY date DESC, rowid DESC LIMIT 1', p.id) ?? null, orders: all('SELECT frame, lens, price, state, made FROM orders WHERE patient=? ORDER BY rowid DESC', p.id) })

  route('GET', '/api/public/practice', 'anyone', () => ({ practice: setting('practice'), phone: setting('phone'), kinds: KINDS, from: addDays(today(), 1), to: addDays(today(), 60) }))
  route('GET', '/api/public/times', 'anyone', ({ query, req }) => { limit('a:' + req.socket.remoteAddress, 200); return { times: free(day(query.date)) } })
  route('POST', '/api/public/visits', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/patient/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/patient/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const p = own(params.token); must(run("UPDATE visits SET state='cancelled' WHERE id=? AND patient=? AND state='booked' AND date>?", String(body.visit), p.id, today()).changes, 'Please ring us', 409); return theirs(p) })
  route('GET', '/api/practice', 'staff', () => ({ today: today(), currency: setting('currency'), visits: all("SELECT v.id, v.kind, v.date, v.time, v.state, p.id patient, p.name, p.phone, p.born FROM visits v JOIN patients p ON p.id=v.patient WHERE v.state='booked' ORDER BY v.date, v.time"), orders: all("SELECT o.id, o.frame, o.lens, o.price, o.state, p.name FROM orders o JOIN patients p ON p.id=o.patient WHERE o.state<>'collected' ORDER BY o.rowid"), patients: all('SELECT id, name, email, phone, born, recall FROM patients ORDER BY name'), due: due() }))
  route('POST', '/api/patients/:id/prescription', 'staff', ({ params, body, user }) => prescribe(patient(params.id), body, user))
  route('POST', '/api/patients/:id/order', 'staff', ({ params, body }) => order(patient(params.id), body))
  route('POST', '/api/orders/:id', 'staff', ({ params }) => advance(params.id))
  route('POST', '/api/recalls', 'staff', ({ user }) => { const list = due(); for (const p of list) notify(p.email, 'Your eye test is due', `Due ${p.recall}. Book online or ring ${setting('phone')}.`); audit(user.name, `sent ${list.length} recalls`); return { sent: list.length } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_eye_tests', description: 'Free appointment times on a date. No patient details.', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => free(day(a.date)) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lumen Optics is running: http://localhost:${await build().listen()}`)
