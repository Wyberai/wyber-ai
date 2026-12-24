// Mosaic Community Clinic: same week counselling, honest fees. A short first call,
// a fee on a sliding scale the person chooses, a matched counsellor, sessions with
// private notes only that counsellor sees, and a review at six.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, contact TEXT NOT NULL, phone TEXT NOT NULL, kind TEXT NOT NULL, fee INTEGER NOT NULL, evenings INTEGER NOT NULL, safe TEXT NOT NULL, about TEXT NOT NULL, urgent INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'new', counsellor TEXT REFERENCES users(id), review TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, date TEXT NOT NULL, time TEXT NOT NULL, how TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', fee INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
`
export const KINDS = ['Individual counselling', 'Couples sessions', 'Young people', 'Bereavement group', 'Anxiety course']
export const BANDS = { one: [1500, 6000], couple: [3000, 9000] }
const band = (kind) => kind === 'Couples sessions' ? BANDS.couple : BANDS.one
const URGENT = ['suicid', 'kill myself', 'end my life', 'hurt myself', 'self harm', 'not safe', 'overdose']
export const HELP = 'If you are in immediate danger ring 999. You can ring Samaritans free on 116 123 at any hour.'
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'mosaic-community-clinic', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3365), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { clinic: 'Mosaic Community Clinic', currency: 'GBP', phone: '01234 000000', lowPlaces: '5' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['clinic', 'currency', 'phone', 'lowPlaces'] })
  const today = () => isoDay(now())
  const person = (pid) => { const p = get('SELECT * FROM people WHERE id=?', String(pid)); must(p, 'Not found', 404); return p }
  const lowUsed = () => get("SELECT COUNT(*) n FROM people WHERE state IN ('new','matched') AND fee<2500").n
  const lowOpen = () => lowUsed() < Number(setting('lowPlaces'))
  const list = (p) => all('SELECT id, date, time, how, state, fee, paid, note FROM sessions_ WHERE person=? ORDER BY date, time', p.id)
  const attended = (p) => get("SELECT COUNT(*) n FROM sessions_ WHERE person=? AND state='attended'", p.id).n
  const request = (b) => tx(() => { must(KINDS.includes(b.kind), 'What are you looking for?'); const [lo, hi] = band(b.kind); const fee = int(b.fee, 'Fee', lo, hi); must(fee >= 2500 || b.kind === 'Couples sessions' || lowOpen(), 'Low cost places are full this month. Choose a fee from 25 or ask to wait by ringing us.', 409); const safe = str(b.safe, 'How may we contact you safely', 200), about = str(b.about, 'What brings you', 1000); const urgent = URGENT.some((w) => about.toLowerCase().includes(w)) ? 1 : 0; const token = id() + id(), mail = email(b.email); run('INSERT INTO people(id,token,name,contact,phone,kind,fee,evenings,safe,about,urgent,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.kind, fee, b.evenings ? 1 : 0, safe, about, urgent, now().getTime()); notify(mail, 'We have your message', `Your page: /?me=${token}`); emit('request.received', { urgent: !!urgent }); return { token, urgent: !!urgent, help: HELP } })
  const mine = (p, user) => { must(user.role === 'owner' || p.counsellor === user.id, 'Only their counsellor may do that', 403) }
  const move = (pid, b, user) => tx(() => {
    const p = person(pid)
    must(p.state !== 'closed', 'Closed', 409)
    if (b.what === 'take') { must(p.state === 'new', 'Already matched', 409); run("UPDATE people SET state='matched', counsellor=?, urgent=0 WHERE id=?", user.id, p.id); notify(p.contact, 'You have a counsellor', `${user.name} will ring for a short first call.`) }
    else if (b.what === 'session') { must(p.state === 'matched', 'Take them on first', 409); mine(p, user); const date = day(b.date); must(date >= today(), 'Not in the past'); const time = str(b.time, 'Time', 5); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Time like 17:30'); must(!get("SELECT 1 FROM sessions_ s JOIN people x ON x.id=s.person WHERE x.counsellor=? AND s.date=? AND s.time=? AND s.state='booked'", p.counsellor, date, time), 'That hour is taken', 409); must(!(attended(p) >= 6 && !p.review), 'Review together before booking more', 409); run('INSERT INTO sessions_(id,person,date,time,how,fee) VALUES(?,?,?,?,?,?)', id(), p.id, date, time, b.how === 'Online' ? 'Online' : 'In person', p.fee); notify(p.contact, 'Your next time', `${date} at ${time}.`) }
    else if (b.what === 'mark') { mine(p, user); const s = get("SELECT * FROM sessions_ WHERE id=? AND person=? AND state='booked'", String(b.session), p.id); must(s, 'Nothing to mark', 409); must(s.date <= today(), 'It has not happened yet', 409); must(['attended', 'missed'].includes(b.result), 'Attended or missed'); run('UPDATE sessions_ SET state=?, note=? WHERE id=?', b.result, text(b.note, 3000), s.id) }
    else if (b.what === 'paid') { must(run("UPDATE sessions_ SET paid=1 WHERE person=? AND id=? AND paid=0", p.id, String(b.session)).changes, 'Nothing to record', 409) }
    else if (b.what === 'review') { mine(p, user); must(attended(p) >= 6, 'The review is at six sessions', 409); run('UPDATE people SET review=? WHERE id=?', str(b.review, 'What you agreed', 600), p.id) }
    else { must(b.what === 'close', 'Unknown action'); if (p.counsellor) mine(p, user); run("UPDATE people SET state='closed' WHERE id=?", p.id); run("DELETE FROM sessions_ WHERE person=? AND state='booked'", p.id) }
    audit(user.name, `${b.what} ${p.id.slice(0, 6)}`)
  })
  const own = (token) => { const p = get('SELECT * FROM people WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ clinic: setting('clinic'), phone: setting('phone'), currency: setting('currency'), help: HELP, name: p.name, kind: p.kind, fee: p.fee, band: band(p.kind), state: p.state, counsellor: p.counsellor ? get('SELECT name FROM users WHERE id=?', p.counsellor).name : null, sessions: list(p).map(({ note, ...s }) => ({ ...s, canCancel: s.state === 'booked' && s.date > addDays(today(), 1) })) })

  route('GET', '/api/public/clinic', 'anyone', () => ({ clinic: setting('clinic'), phone: setting('phone'), currency: setting('currency'), kinds: KINDS, bands: BANDS, lowOpen: lowOpen(), help: HELP }))
  route('POST', '/api/public/requests', 'anyone', ({ body, req }) => { limit('q:' + req.socket.remoteAddress, 20); return request(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const p = own(params.token); tx(() => { if (body.what === 'fee') { const [lo, hi] = band(p.kind); const fee = int(body.fee, 'Fee', lo, hi); run('UPDATE people SET fee=? WHERE id=?', fee, p.id); run("UPDATE sessions_ SET fee=? WHERE person=? AND state='booked'", fee, p.id) } else if (body.what === 'cancel') { const s = theirs(p).sessions.find((x) => x.id === body.session); must(s?.canCancel, 'Within a day, please ring', 409); run("UPDATE sessions_ SET state='cancelled' WHERE id=?", s.id) } else { must(body.what === 'leave' && p.state !== 'closed', 'Unknown action'); run("UPDATE people SET state='closed' WHERE id=?", p.id); run("DELETE FROM sessions_ WHERE person=? AND state='booked'", p.id) } }); return theirs(own(params.token)) })
  // Notes and the reason for coming are only sent to the matched counsellor and the clinical lead.
  route('GET', '/api/caseload', 'staff', ({ user }) => ({ today: today(), currency: setting('currency'), people: all("SELECT p.*, u.name counsellor_name FROM people p LEFT JOIN users u ON u.id=p.counsellor WHERE p.state<>'closed' ORDER BY p.urgent DESC, p.state DESC, p.at").map(({ token, ...p }) => { const can = user.role === 'owner' || p.counsellor === user.id || p.state === 'new'; return can ? { ...p, mine: p.counsellor === user.id || user.role === 'owner', sessions: list(p), attended: attended(p) } : { id: p.id, name: p.name, counsellor_name: p.counsellor_name, state: p.state, hidden: true } }) }))
  route('POST', '/api/people/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'waiting_numbers', description: 'How many are waiting and whether low cost places are open. No personal details.', inputSchema: object({}), run: () => ({ waiting: get("SELECT COUNT(*) n FROM people WHERE state='new'").n, low_cost_open: lowOpen() }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Mosaic Community Clinic is running: http://localhost:${await build().listen()}`)
