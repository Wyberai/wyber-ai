// Southgate Dance Studio: two left feet welcome. First visit free, class passes
// after that, no partner needed: the door sheet balances leads and follows and
// holds back a place only when one side is far ahead.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, places INTEGER NOT NULL, partnered INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dancers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, passes INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY, dancer TEXT NOT NULL REFERENCES dancers(id) ON DELETE CASCADE, class TEXT NOT NULL REFERENCES classes(id), date TEXT NOT NULL, role TEXT NOT NULL, paid TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', UNIQUE(dancer, class, date));
`
const CLASSES = [['Ballroom basics', 1, '19:00', 24, 1], ['Salsa night', 2, '19:30', 30, 1], ['Swing class', 3, '19:00', 24, 1], ['Line dance', 4, '18:30', 30, 0], ['Friday social', 5, '20:00', 60, 0]]
export const ROLES = ['Lead', 'Follow', 'Either']
// In partnered classes one side may be at most this far ahead of the other.
export const SPREAD = 4
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'southgate-dance-studio', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3347), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { studio: 'Southgate Dance Studio', currency: 'GBP', single: '900', ten: '7500' }); if (!get('SELECT 1 FROM classes LIMIT 1')) for (const c of CLASSES) run('INSERT INTO classes VALUES(?,?,?,?,?,?)', id(), ...c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'single', 'ten'] })
  const today = () => isoDay(now())
  const counts = (cid, date) => { const r = all("SELECT role, COUNT(*) n FROM spots WHERE class=? AND date=? AND state<>'cancelled' GROUP BY role", cid, date); const n = (x) => r.find((y) => y.role === x)?.n ?? 0; return { lead: n('Lead'), follow: n('Follow'), either: n('Either') } }
  const total = (c) => c.lead + c.follow + c.either
  // Someone happy to dance either part fills whichever side is short.
  const fits = (klass, date, role) => { const c = counts(klass.id, date); if (total(c) >= klass.places) return false; if (!klass.partnered || role === 'Either') return true; const mine = role === 'Lead' ? c.lead + 1 : c.follow + 1, other = role === 'Lead' ? c.follow : c.lead; return mine - (other + c.either) <= SPREAD }
  const coming = () => Array.from({ length: 14 }, (_, i) => addDays(today(), i + 1)).flatMap((date) => all('SELECT * FROM classes WHERE weekday=?', new Date(date + 'T12:00:00').getDay()).map((k) => ({ class: k.id, name: k.name, date, time: k.time, partnered: !!k.partnered, left: k.places - total(counts(k.id, date)), open: ROLES.filter((r) => fits(k, date, r)) })))
  const join_ = (b) => tx(() => { const mail = email(b.email); const known = get('SELECT token FROM dancers WHERE email=?', mail); if (known) { notify(mail, 'Your dance card', `/?me=${known.token}`); return { sent: true } } const token = id() + id(); run('INSERT INTO dancers(id,token,name,email) VALUES(?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail); emit('dancer.joined', {}); return { token } })
  const book = (d, b) => tx(() => { const s = coming().find((x) => x.class === b.class && x.date === b.date); must(s, 'No class then', 404); const role = s.partnered ? String(b.role) : 'Either'; must(ROLES.includes(role), 'Lead, follow or either'); must(s.open.includes(role), s.left < 1 ? 'That class is full' : `We have plenty of ${role.toLowerCase()}s that night. Try “Either” or another class.`, 409); const old = get('SELECT * FROM spots WHERE dancer=? AND class=? AND date=?', d.id, s.class, s.date); must(!old || old.state === 'cancelled', 'Already booked', 409); if (old) run('DELETE FROM spots WHERE id=?', old.id); const first = !get("SELECT 1 FROM spots WHERE dancer=? AND state<>'cancelled'", d.id); let paid = 'at the door'; if (first) paid = 'free'; else if (d.passes > 0) { run('UPDATE dancers SET passes=passes-1 WHERE id=?', d.id); paid = 'pass' } run('INSERT INTO spots(id,dancer,class,date,role,paid) VALUES(?,?,?,?,?,?)', id(), d.id, s.class, s.date, role, paid); notify(d.email, `${s.name} on ${s.date}`, 'Clean soft-soled shoes. No partner needed.'); emit('spot.booked', { date: s.date }) })
  const own = (token) => { const d = get('SELECT * FROM dancers WHERE token=?', token); must(d, 'Not found', 404); return d }
  const theirs = (d) => ({ studio: setting('studio'), currency: setting('currency'), single: Number(setting('single')), name: d.name, passes: d.passes, classes: coming(), spots: all("SELECT s.id, s.date, s.role, s.paid, c.name, c.time FROM spots s JOIN classes c ON c.id=s.class WHERE s.dancer=? AND s.state='booked' AND s.date>=? ORDER BY s.date", d.id, today()) })

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), single: Number(setting('single')), ten: Number(setting('ten')), week: all('SELECT name, weekday, time, partnered FROM classes ORDER BY CASE weekday WHEN 0 THEN 7 ELSE weekday END') }))
  route('POST', '/api/public/dancers', 'anyone', ({ body, req }) => { limit('d:' + req.socket.remoteAddress, 40); return join_(body) })
  route('GET', '/api/public/dancer/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/dancer/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); const d = own(params.token); if (body.what === 'book') book(d, body); else { must(body.what === 'cancel', 'Unknown action'); tx(() => { const s = get("SELECT * FROM spots WHERE id=? AND dancer=? AND state='booked' AND date>?", String(body.spot), d.id, today()); must(s, 'On the day, please tell us at the door', 409); run("UPDATE spots SET state='cancelled' WHERE id=?", s.id); if (s.paid === 'pass') run('UPDATE dancers SET passes=passes+1 WHERE id=?', d.id) }) } return theirs(own(params.token)) })
  route('GET', '/api/door', 'staff', () => { const t = today(); const next = get("SELECT MIN(date) d FROM spots WHERE state<>'cancelled' AND date>=?", t).d; return { today: t, date: next, sheets: next ? all('SELECT * FROM classes WHERE id IN (SELECT class FROM spots WHERE date=?) ORDER BY time', next).map((k) => ({ name: k.name, time: k.time, counts: counts(k.id, next), people: all("SELECT s.id, s.role, s.paid, s.state, d.name FROM spots s JOIN dancers d ON d.id=s.dancer WHERE s.class=? AND s.date=? AND s.state<>'cancelled' ORDER BY s.role, d.name", k.id, next) })) : [], dancers: all('SELECT id, name, email, passes FROM dancers ORDER BY name') } })
  route('POST', '/api/spots/:id/came', 'staff', ({ params }) => { must(run("UPDATE spots SET state='came' WHERE id=? AND date=? AND state='booked'", params.id, today()).changes, 'Not on tonight’s sheet', 409) })
  route('POST', '/api/dancers/:id/pass', 'staff', ({ params, user }) => { const d = get('SELECT * FROM dancers WHERE id=?', params.id); must(d, 'Not found', 404); run('UPDATE dancers SET passes=passes+10 WHERE id=?', d.id); audit(user.name, `sold ten classes to ${d.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'class_places', description: 'Classes in the next fortnight, places left and which roles are open. No dancer details.', inputSchema: object({}), run: () => coming().map((s) => ({ class: s.name, date: s.date, time: s.time, left: s.left, open: s.partnered ? s.open : ['any'] })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Southgate Dance Studio is running: http://localhost:${await build().listen()}`)
