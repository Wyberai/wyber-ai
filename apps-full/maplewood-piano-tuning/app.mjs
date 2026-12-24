// Maplewood Piano Tuning: in tune before the recital. Visits booked into real
// gaps, a record for each piano with pitch and humidity readings, a plain verdict
// on whether repairs are worth it, and a reminder when the next tuning is due.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pianos(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, kind TEXT NOT NULL, make TEXT NOT NULL, every INTEGER NOT NULL DEFAULT 6, reminded TEXT);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, piano TEXT NOT NULL REFERENCES pianos(id) ON DELETE CASCADE, service TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, mins INTEGER NOT NULL, price INTEGER NOT NULL, recital TEXT, state TEXT NOT NULL DEFAULT 'booked', cents INTEGER, humidity INTEGER, report TEXT NOT NULL DEFAULT '', verdict TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0);
`
export const SERVICES = { 'Standard tuning': { mins: 90, price: 7500 }, 'Pitch raise': { mins: 150, price: 11500 }, 'Action repair': { mins: 180, price: 16000 }, 'Key recover': { mins: 120, price: 9000 }, 'Pre purchase check': { mins: 60, price: 6000 }, 'Moving advice': { mins: 60, price: 5500 }, 'Humidity kit': { mins: 60, price: 14000 }, 'Concert tune': { mins: 120, price: 13000 } }
export const KINDS = ['Upright', 'Grand', 'Digital']
export const VERDICTS = ['Sound, keep tuning it', 'Worth repairing', 'Think before spending', 'Not worth spending on']
const OPEN = 9 * 60, CLOSE = 18 * 60, TRAVEL = 30
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const addMonths = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'maplewood-piano-tuning', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3384), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { tuner: 'Maplewood Piano Tuning', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['tuner', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const starts = (date, service) => { const d = new Date(date + 'T12:00:00').getDay(); if (d === 0) return []; const mins = SERVICES[service].mins; const busy = all("SELECT start, mins FROM visits WHERE date=? AND state<>'cancelled'", date); const out = []; for (let t = OPEN; t + mins <= CLOSE; t += 30) if (busy.every((v) => t + mins + TRAVEL <= v.start || v.start + v.mins + TRAVEL <= t)) out.push(t); return out }
  const gaps = (q) => { must(Object.hasOwn(SERVICES, q.service), 'Which service?'); const date = day(q.date); must(date > today() && date <= addDays(today(), 120), 'A date in the next four months'); return starts(date, q.service).map((t) => ({ start: t, time: clock(t) })) }
  const addVisit = (piano, b, kind) => { const free = gaps(b); const start = Number(b.start); must(free.some((g) => g.start === start), 'That time has gone', 409); const s = SERVICES[b.service]; const recital = b.recital ? day(b.recital) : null; must(!recital || recital >= b.date, 'The visit must come before the recital', 409); const price = kind === 'Grand' ? Math.round(s.price * 1.2) : s.price; run('INSERT INTO visits(id,piano,service,date,start,mins,price,recital) VALUES(?,?,?,?,?,?,?,?)', id(), piano, b.service, b.date, start, s.mins, price, recital) }
  const book = (b) => tx(() => { must(KINDS.includes(b.kind), 'Upright, grand or digital?'); must(b.kind !== 'Digital' || ['Key recover', 'Pre purchase check', 'Action repair'].includes(b.service), 'A digital piano does not need tuning', 409); const token = id() + id(), pid = id(), mail = email(b.email); run('INSERT INTO pianos(id,token,name,email,phone,address,kind,make) VALUES(?,?,?,?,?,?,?,?)', pid, token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.kind, text(b.make, 80)); addVisit(pid, b, b.kind); notify(mail, `${b.service} on ${b.date}`, `Your piano's page: /?piano=${token}`); emit('visit.booked', { date: b.date }); return { token } })
  const own = (token) => { const p = get('SELECT * FROM pianos WHERE token=?', token); must(p, 'Not found', 404); return p }
  const visits = (p) => all('SELECT id, service, date, start, price, recital, state, cents, humidity, report, verdict, paid FROM visits WHERE piano=? ORDER BY date DESC, start DESC', p.id).map((v) => ({ ...v, time: clock(v.start) }))
  const nextDue = (p) => { const last = get("SELECT MAX(date) d FROM visits WHERE piano=? AND state='done' AND service IN ('Standard tuning','Pitch raise','Concert tune')", p.id).d; return last && p.kind !== 'Digital' ? addMonths(last, p.every) : null }
  const theirs = (p) => ({ tuner: setting('tuner'), phone: setting('phone'), currency: setting('currency'), today: today(), name: p.name, kind: p.kind, make: p.make, address: p.address, every: p.every, due: nextDue(p), services: Object.keys(SERVICES), visits: visits(p) })
  const act = (p, b) => tx(() => {
    if (b.what === 'book') { must(!get("SELECT 1 FROM visits WHERE piano=? AND state='booked'", p.id), 'A visit is already booked', 409); addVisit(p.id, b, p.kind) }
    else if (b.what === 'cancel') { const v = get("SELECT * FROM visits WHERE id=? AND piano=? AND state='booked'", String(b.visit), p.id); must(v, 'Nothing to cancel', 404); must(v.date > addDays(today(), 1), 'Within a day, please ring', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id) }
    else { must(b.what === 'every', 'Unknown action'); run('UPDATE pianos SET every=? WHERE id=?', int(b.every, 'Months', 3, 24), p.id) }
  })

  route('GET', '/api/public/tuner', 'anyone', () => ({ tuner: setting('tuner'), phone: setting('phone'), currency: setting('currency'), today: today(), kinds: KINDS, services: Object.entries(SERVICES).map(([name, s]) => ({ name, ...s })) }))
  route('GET', '/api/public/gaps', 'anyone', ({ query, req }) => { limit('g:' + req.socket.remoteAddress, 60); return gaps(query) })
  route('POST', '/api/public/visits', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/piano/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/piano/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); act(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/round', 'staff', () => { const pianos = all('SELECT * FROM pianos ORDER BY name').map(({ token, ...p }) => ({ ...p, due: nextDue(p), booked: !!get("SELECT 1 FROM visits WHERE piano=? AND state='booked'", p.id), visits: visits(p) })); return { today: today(), currency: setting('currency'), verdicts: VERDICTS, visits: all("SELECT v.*, p.name, p.address, p.phone, p.kind, p.make FROM visits v JOIN pianos p ON p.id=v.piano WHERE v.state='booked' ORDER BY v.date, v.start").map((v) => ({ ...v, time: clock(v.start) })), due: pianos.filter((p) => p.due && p.due <= addDays(today(), 30) && !p.booked), pianos, owed: all("SELECT v.id, v.price, v.date, p.name FROM visits v JOIN pianos p ON p.id=v.piano WHERE v.state='done' AND v.paid=0") } })
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => tx(() => {
    const v = get('SELECT * FROM visits WHERE id=?', params.id); must(v, 'Not found', 404)
    if (body.what === 'paid') { must(v.state === 'done' && !v.paid, 'Nothing owed', 409); run('UPDATE visits SET paid=1 WHERE id=?', v.id) }
    else if (body.what === 'done') { must(v.state === 'booked' && v.date <= today(), 'Not yet', 409); must(VERDICTS.includes(body.verdict), 'Give your honest verdict'); const cents = int(body.cents, 'Cents from pitch', -200, 200), humidity = int(body.humidity, 'Humidity %', 0, 100); run("UPDATE visits SET state='done', cents=?, humidity=?, report=?, verdict=? WHERE id=?", cents, humidity, str(body.report, 'What you found', 1500), body.verdict, v.id); const p = get('SELECT email FROM pianos WHERE id=?', v.piano); notify(p.email, 'Your piano report', body.verdict) }
    else { must(body.what === 'cancel' && v.state === 'booked', 'Unknown action', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id) }
    audit(user.name, `${body.what} visit ${v.date}`)
  }))
  route('POST', '/api/pianos/:id/remind', 'staff', ({ params }) => tx(() => { const p = get('SELECT * FROM pianos WHERE id=?', params.id); must(p, 'Not found', 404); must(nextDue(p), 'No tuning on record', 409); must(p.reminded !== today(), 'Already sent today', 409); run('UPDATE pianos SET reminded=? WHERE id=?', today(), p.id); notify(p.email, 'Time to tune', `Book from your page: /?piano=${p.token}`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'tuning_gaps', description: 'Free start times on a date for a service', inputSchema: object({ date: { type: 'string' }, service: { type: 'string', enum: Object.keys(SERVICES) } }, ['date', 'service']), run: (a) => gaps(a).map((g) => g.time) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Maplewood Piano Tuning is running: http://localhost:${await build().listen()}`)
