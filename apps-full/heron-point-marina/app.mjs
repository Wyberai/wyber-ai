// Heron Point Marina: a berth with someone watching. Berths matched to the boat's
// length and draught, offers that expire, insurance checked before arrival, a
// night watch log, and crane lifts booked one at a time.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS berths(code TEXT PRIMARY KEY, length REAL NOT NULL, depth REAL NOT NULL);
CREATE TABLE IF NOT EXISTS boats(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, owner TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, boat TEXT NOT NULL, length REAL NOT NULL, draught REAL NOT NULL, term TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', berth TEXT REFERENCES berths(code), fee INTEGER, expires TEXT, insured TEXT, paid TEXT);
CREATE TABLE IF NOT EXISTS lifts(id TEXT PRIMARY KEY, boat TEXT NOT NULL REFERENCES boats(id) ON DELETE CASCADE, date TEXT NOT NULL, time TEXT NOT NULL, job TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS watch(at INTEGER NOT NULL, who TEXT NOT NULL, boat TEXT, note TEXT NOT NULL);
`
const BERTHS = [['A1', 8, 1.5], ['A2', 8, 1.5], ['A3', 8, 1.5], ['B1', 10, 2], ['B2', 10, 2], ['B3', 12, 2], ['C1', 12, 2.5], ['C2', 15, 2.8]]
export const TERMS = ['Annual berth', 'Summer berth', 'Visitor night', 'Winter storage']
export const JOBS = ['Lift and wash', 'Hull repair', 'Engine service', 'Mooring check']
const LIFT_TIMES = ['08:00', '10:00', '12:00', '14:00', '16:00']
const CLEAR = 0.3
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'heron-point-marina', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3355), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { marina: 'Heron Point Marina', currency: 'GBP', phone: '01234 000000', vhf: '80' }); if (!get('SELECT 1 FROM berths LIMIT 1')) for (const b of BERTHS) run('INSERT INTO berths VALUES(?,?,?)', ...b) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['marina', 'currency', 'phone', 'vhf'] })
  const today = () => isoDay(now())
  const boat = (bid) => { const b = get('SELECT * FROM boats WHERE id=?', String(bid)); must(b, 'Boat not found', 404); return b }
  const lapse = () => run("UPDATE boats SET state='lapsed', berth=NULL WHERE state='offered' AND expires<?", today())
  // A berth fits if the boat is no longer than it and has water under the keel.
  const fitting = (b) => all("SELECT * FROM berths WHERE length>=? AND depth>=? AND code NOT IN (SELECT berth FROM boats WHERE berth IS NOT NULL AND state IN ('offered','accepted','here')) ORDER BY length, depth, code", b.length, b.draught + CLEAR)
  const num = (v, label, lo, hi) => { const n = Number(v); must(v !== '' && Number.isFinite(n) && n >= lo && n <= hi, `${label} between ${lo} and ${hi} metres`); return n }
  const ask = (b) => tx(() => { must(TERMS.includes(b.term), 'What sort of berth?'); const token = id() + id(), mail = email(b.email); run('INSERT INTO boats(id,token,owner,email,phone,boat,length,draught,term) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.owner, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.boat, 'Boat name', 60), num(b.length, 'Length', 2, 30), num(b.draught, 'Draught', 0.1, 5), b.term); notify(mail, 'We have your enquiry', `Your page: /?boat=${token}`); emit('berth.asked', { term: b.term }); return { token } })
  const insured = (b) => !!b.insured && b.insured >= today()
  const bookLift = (b, v) => { must(['accepted', 'here'].includes(b.state), 'Take up a berth first', 409); const date = day(v.date); must(date > today() && date <= addDays(today(), 120), 'A date in the next four months'); must(new Date(date + 'T12:00:00').getDay() !== 0, 'The crane rests on Sundays', 409); must(LIFT_TIMES.includes(v.time) && JOBS.includes(v.job), 'Choose a time and job'); must(!get('SELECT 1 FROM lifts WHERE date=? AND time=?', date, v.time), 'The crane is booked then', 409); run('INSERT INTO lifts(id,boat,date,time,job) VALUES(?,?,?,?,?)', id(), b.id, date, v.time, v.job) }
  const move = (bid, v, user) => tx(() => {
    lapse()
    const b = boat(bid)
    if (v.what === 'offer') { must(['asked', 'offered', 'lapsed'].includes(b.state), 'Already taken up', 409); run("UPDATE boats SET berth=NULL WHERE id=?", b.id); must(fitting(b).some((x) => x.code === v.berth), 'That berth does not fit or is taken', 409); const expires = addDays(today(), 7); run("UPDATE boats SET state='offered', berth=?, fee=?, expires=? WHERE id=?", v.berth, int(v.fee, 'Fee', 1, 1e8), expires, b.id); notify(b.email, `Berth ${v.berth} for ${b.boat}`, `Held until ${expires}.`) }
    else if (v.what === 'insurance') run('UPDATE boats SET insured=? WHERE id=?', day(v.until), b.id)
    else if (v.what === 'paid') { must(['accepted', 'here'].includes(b.state) && !b.paid, 'Nothing to take', 409); run('UPDATE boats SET paid=? WHERE id=?', today(), b.id) }
    else if (v.what === 'arrive') { must(b.state === 'accepted', 'Not expected', 409); must(insured(b), 'Insurance is not on file', 409); run("UPDATE boats SET state='here' WHERE id=?", b.id) }
    else { must(v.what === 'leave', 'Unknown action'); must(b.berth, 'No berth held', 409); must(b.paid || b.state === 'offered', 'Settle the fee first', 409); run("UPDATE boats SET state='gone', berth=NULL WHERE id=?", b.id); run('DELETE FROM lifts WHERE boat=? AND done=0', b.id) }
    audit(user.name, `${v.what} ${b.boat}`)
  })
  const own = (token) => { const b = get('SELECT * FROM boats WHERE token=?', token); must(b, 'Not found', 404); return b }
  const theirs = (b) => ({ marina: setting('marina'), phone: setting('phone'), vhf: setting('vhf'), currency: setting('currency'), today: today(), boat: b.boat, term: b.term, state: b.state, berth: b.berth, fee: b.fee, expires: b.expires, insured: b.insured, paid: !!b.paid, jobs: JOBS, times: LIFT_TIMES, lifts: all('SELECT id, date, time, job, done FROM lifts WHERE boat=? ORDER BY date, time', b.id), seen: all('SELECT at, note FROM watch WHERE boat=? ORDER BY at DESC, rowid DESC LIMIT 5', b.id) })

  route('GET', '/api/public/marina', 'anyone', () => ({ marina: setting('marina'), phone: setting('phone'), vhf: setting('vhf'), terms: TERMS }))
  route('POST', '/api/public/boats', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/boat/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); lapse(); return theirs(own(params.token)) })
  route('POST', '/api/public/boat/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); tx(() => { lapse(); const b = own(params.token); if (body.what === 'accept') { must(b.state === 'offered', 'The offer has gone', 409); run("UPDATE boats SET state='accepted', expires=NULL WHERE id=?", b.id); emit('berth.accepted', {}) } else if (body.what === 'insurance') { const until = day(body.until); must(until >= today(), 'That policy has ended'); run('UPDATE boats SET insured=? WHERE id=?', until, b.id) } else if (body.what === 'lift') bookLift(b, body); else { must(body.what === 'unlift', 'Unknown action'); must(run('DELETE FROM lifts WHERE id=? AND boat=? AND done=0 AND date>?', String(body.lift), b.id, today()).changes, 'Please ring the office', 409) } }); return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => { lapse(); return { today: today(), currency: setting('currency'), boats: all("SELECT * FROM boats WHERE state NOT IN ('gone') ORDER BY state, boat").map(({ token, ...b }) => ({ ...b, insuredNow: insured(b), fits: ['asked', 'lapsed'].includes(b.state) ? fitting(b).map((x) => x.code) : [] })), berths: all('SELECT b.code, b.length, b.depth, x.boat, x.state FROM berths b LEFT JOIN boats x ON x.berth=b.code ORDER BY b.code'), lifts: all('SELECT l.id, l.date, l.time, l.job, l.done, b.boat, b.berth FROM lifts l JOIN boats b ON b.id=l.boat WHERE l.done=0 ORDER BY l.date, l.time'), watch: all('SELECT w.at, w.who, w.note, b.boat FROM watch w LEFT JOIN boats b ON b.id=w.boat ORDER BY w.at DESC, w.rowid DESC LIMIT 30') } })
  route('POST', '/api/boats/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/lifts/:id/done', 'staff', ({ params }) => { must(run('UPDATE lifts SET done=1 WHERE id=? AND done=0 AND date<=?', params.id, today()).changes, 'Not due yet', 409) })
  route('POST', '/api/watch', 'staff', ({ body, user }) => { const b = body.boat ? boat(body.boat) : null; const note = str(body.note, 'What you saw', 400); run('INSERT INTO watch VALUES(?,?,?,?)', now().getTime(), user.name, b?.id ?? null, note); if (b && body.tell) notify(b.email, `About ${b.boat}`, note) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_berths', description: 'Free berths with length and depth', inputSchema: object({}), run: () => { lapse(); return all("SELECT * FROM berths WHERE code NOT IN (SELECT berth FROM boats WHERE berth IS NOT NULL AND state IN ('offered','accepted','here')) ORDER BY code") } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Heron Point Marina is running: http://localhost:${await build().listen()}`)
