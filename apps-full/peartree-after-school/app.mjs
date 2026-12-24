// Peartree After School: snack, homework, then mud. A registered club: interest
// and visit, a child record with medical details and who may collect, weekly
// days with a ratio limit, a register that signs children in and out, and fees.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, child TEXT NOT NULL, born TEXT NOT NULL, school TEXT NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, days TEXT NOT NULL, visit TEXT, medical TEXT NOT NULL DEFAULT '', collectors TEXT NOT NULL DEFAULT '[]', password_ TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'interest', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS register(child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, date TEXT NOT NULL, arrived TEXT, left_ TEXT, collector TEXT, late INTEGER NOT NULL DEFAULT 0, away INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(child, date));
CREATE TABLE IF NOT EXISTS paid(child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, month TEXT NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(child, month));
`
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const PLACES = 24, SESSION = 1800, LATE = 500, CLOSES = '18:00', SIBLING = .1
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'peartree-after-school', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3392), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Peartree After School', currency: 'GBP', phone: '01234 000000', registration: 'Add your registration number here' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'phone', 'registration'] })
  const today = () => isoDay(now())
  const clock = () => now().toTimeString().slice(0, 5)
  const weekday = (date) => DAYS[new Date(date + 'T12:00:00').getDay() - 1]
  const child = (cid) => { const c = get('SELECT * FROM children WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const taken = (d, self = '') => all("SELECT days FROM children WHERE state='place' AND id<>?", self).filter((c) => JSON.parse(c.days).includes(d)).length
  const spaces = () => Object.fromEntries(DAYS.map((d) => [d, PLACES - taken(d)]))
  const wantDays = (list) => { const d = DAYS.filter((x) => Array.isArray(list) && list.includes(x)); must(d.length, 'Which days?'); return d }
  const interest = (b) => tx(() => { const born = day(b.born); const age = (Date.parse(today()) - Date.parse(born)) / 31557600000; must(age >= 4 && age < 12, 'The club is for ages 4 to 11', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO children(id,token,child,born,school,parent,email,phone,days,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.child, 'Child name', 80), born, str(b.school, 'School', 120), str(b.parent, 'Your name', 80), mail, str(b.phone, 'Phone', 30), JSON.stringify(wantDays(b.days)), now().getTime()); notify(mail, 'Come and visit at four', `Your page: /?family=${token}`); emit('interest.new', {}); return { token } })
  const bill = (c, month) => { const rows = all("SELECT * FROM register WHERE child=? AND date LIKE ?", c.id, month + '%'); const attended = rows.filter((r) => r.arrived).length, missed = rows.filter((r) => r.away).length, late = rows.reduce((n, r) => n + r.late, 0); const elder = get("SELECT 1 FROM children WHERE email=? AND state='place' AND at<?", c.email, c.at); const sessions = (attended + missed) * SESSION, discount = elder ? Math.round(sessions * SIBLING) : 0; return { month, sessions: attended + missed, discount, late: late * LATE, total: sessions - discount + late * LATE, paid: !!get('SELECT 1 FROM paid WHERE child=? AND month=?', c.id, month) } }
  const own = (token) => { const c = get('SELECT * FROM children WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ club: setting('club'), phone: setting('phone'), registration: setting('registration'), currency: setting('currency'), child: c.child, school: c.school, days: JSON.parse(c.days), visit: c.visit, state: c.state, medical: c.medical, collectors: JSON.parse(c.collectors), password: c.password_, today: today(), record: all('SELECT date, arrived, left_, collector, away FROM register WHERE child=? ORDER BY date DESC LIMIT 20', c.id), bill: c.state === 'place' ? bill(c, today().slice(0, 7)) : null })
  const family = (c, b) => tx(() => {
    must(c.state !== 'left', 'This place has ended', 409)
    if (b.what === 'form') { const collectors = String(b.collectors ?? '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6); must(collectors.length, 'Who may collect? One name a line'); run('UPDATE children SET medical=?, collectors=?, password_=? WHERE id=?', str(b.medical, 'Medical and dietary needs, or write none', 600), JSON.stringify(collectors.map((x) => x.slice(0, 80))), str(b.password, 'A collection password', 40), c.id) }
    else { must(b.what === 'away' && c.state === 'place', 'Unknown action', 409); const date = day(b.date); must(date >= today() && JSON.parse(c.days).includes(weekday(date)), 'Not one of your days'); must(!get('SELECT 1 FROM register WHERE child=? AND date=? AND arrived IS NOT NULL', c.id, date), 'Already signed in', 409); run('INSERT INTO register(child,date,away) VALUES(?,?,1) ON CONFLICT(child,date) DO UPDATE SET away=1', c.id, date); emit('child.away', { date }) }
  })

  route('GET', '/api/public/club', 'anyone', () => ({ club: setting('club'), phone: setting('phone'), registration: setting('registration'), currency: setting('currency'), days: DAYS, spaces: spaces(), session: SESSION, late: LATE }))
  route('POST', '/api/public/interest', 'anyone', ({ body, req }) => { limit('i:' + req.socket.remoteAddress, 20); return interest(body) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); family(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/club', 'staff', () => { const d = today(), w = weekday(d); const list = all("SELECT * FROM children WHERE state<>'left' ORDER BY child").map(({ token, ...c }) => ({ ...c, days: JSON.parse(c.days), collectors: JSON.parse(c.collectors), bill: c.state === 'place' ? bill(c, d.slice(0, 7)) : null })); return { today: d, month: d.slice(0, 7), currency: setting('currency'), days: DAYS, spaces: spaces(), children: list, register: list.filter((c) => c.state === 'place' && c.days.includes(w)).map((c) => ({ id: c.id, child: c.child, school: c.school, medical: c.medical, collectors: c.collectors, password: c.password_, ...get('SELECT arrived, left_, collector, away, late FROM register WHERE child=? AND date=?', c.id, d) })) } })
  route('POST', '/api/children/:id', 'staff', ({ params, body, user }) => tx(() => {
    const c = child(params.id); must(c.state !== 'left', 'This place has ended', 409)
    if (body.what === 'visit') { const date = day(body.date); must(date >= today() && weekday(date), 'A weekday from today'); run('UPDATE children SET visit=? WHERE id=?', date, c.id); notify(c.email, `Visit on ${date} at four`, 'Bring your child.') }
    else if (body.what === 'place') { must(c.state === 'interest', 'Already has a place', 409); must(c.password_, 'The family form is not filled in yet', 409); for (const d of JSON.parse(c.days)) must(taken(d, c.id) < PLACES, `${d} is full`, 409); run("UPDATE children SET state='place' WHERE id=?", c.id); notify(c.email, `${c.child} has a place`, JSON.parse(c.days).join(', ')) }
    else if (body.what === 'in') { const row = get('SELECT * FROM register WHERE child=? AND date=?', c.id, today()); must(c.state === 'place' && JSON.parse(c.days).includes(weekday(today())), 'Not their day', 409); must(!row?.arrived, 'Already signed in', 409); run('INSERT INTO register(child,date,arrived) VALUES(?,?,?) ON CONFLICT(child,date) DO UPDATE SET arrived=excluded.arrived, away=0', c.id, today(), clock()) }
    else if (body.what === 'out') { const row = get('SELECT * FROM register WHERE child=? AND date=?', c.id, today()); must(row?.arrived && !row.left_, 'Not signed in', 409); const who = str(body.collector, 'Who is collecting?', 80); const known = JSON.parse(c.collectors).some((x) => x.toLowerCase() === who.toLowerCase()); must(known || String(body.password ?? '') === c.password_, `${who} is not on the list: ask for the password`, 409); run('UPDATE register SET left_=?, collector=?, late=? WHERE child=? AND date=?', clock(), who, clock() > CLOSES ? 1 : 0, c.id, today()) }
    else if (body.what === 'paid') { const b = bill(c, today().slice(0, 7)); must(b.total && !b.paid, 'Nothing to take', 409); run('INSERT INTO paid VALUES(?,?,?)', c.id, b.month, b.total) }
    else { must(body.what === 'leave', 'Unknown action'); run("UPDATE children SET state='left', medical='', collectors='[]', password_='' WHERE id=?", c.id) }
    audit(user.name, `${body.what} ${c.id}`)
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'club_spaces', description: 'Spaces left on each weekday. No children are named.', inputSchema: object({}), run: () => spaces() })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Peartree After School is running: http://localhost:${await build().listen()}`)
