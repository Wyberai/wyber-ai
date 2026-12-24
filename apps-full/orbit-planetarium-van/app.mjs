// Orbit Planetarium Van: the night sky in your school hall. Visits by date with
// travel by distance, a hall check for the dome, a run of thirty seat shows with
// classes placed into them, question cards, and a teacher pack afterwards.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, school TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, postcode TEXT NOT NULL, miles INTEGER NOT NULL, date TEXT NOT NULL, stage TEXT NOT NULL, show TEXT NOT NULL, classes TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'held', paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY, visit TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, question TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '');
`
export const SHOWS = { 'Solar system tour': 'Primary', 'Moon stories': 'Primary', 'Life of a star': 'Secondary', 'Constellation myths': 'Primary', 'Evening family show': 'Public', 'Festival day': 'Public' }
export const EXTRAS = { 'Telescope add-on': 6000, 'Teacher pack': 1500 }
export const DOME = { width: 6, length: 7, height: 3.5 }
const SEATS = 30, FIRST_SHOW = 32000, NEXT_SHOW = 6000, FREE_MILES = 20, PER_MILE = 90, SHOW_MINS = 45
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
// Whole classes go into shows of up to thirty, keeping a class together.
export function timetable(classes, start = 9 * 60 + 30) {
  const shows = []
  for (const c of classes) { let pupils = c.pupils; let part = 1; while (pupils > 0) { const n = Math.min(SEATS, pupils); let s = shows.find((x) => x.seats + n <= SEATS && n === c.pupils); if (!s) { s = { seats: 0, classes: [] }; shows.push(s) } s.seats += n; s.classes.push(c.pupils > SEATS ? `${c.name} (part ${part++})` : c.name); pupils -= n } }
  let t = start
  return shows.map((s, i) => { if (i === 3) t = Math.max(t, 13 * 60); const at = clock(t); t += SHOW_MINS; return { time: at, ...s } })
}
export const price = (shows, miles, extras = []) => FIRST_SHOW + Math.max(0, shows - 1) * NEXT_SHOW + Math.max(0, miles - FREE_MILES) * PER_MILE + extras.reduce((n, e) => n + (EXTRAS[e] ?? 0), 0)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'orbit-planetarium-van', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3393), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Orbit Planetarium Van', currency: 'GBP', phone: '01234 000000', sequence: '100' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const busy = (date) => !!get("SELECT 1 FROM visits WHERE date=? AND state<>'cancelled'", date)
  const free = (date) => { const d = day(date); must(d > addDays(today(), 6), 'At least a week ahead, please'); const wd = new Date(d + 'T12:00:00').getDay(); return { date: d, free: wd !== 0 && !busy(d) } }
  const plan = (b) => {
    must(Object.hasOwn(SHOWS, b.show), 'Which show?'); const miles = int(b.miles, 'Miles from us', 0, 120)
    const classes = (Array.isArray(b.classes) ? b.classes : String(b.classes ?? '').split('\n')).map((c) => typeof c === 'string' ? c.trim() : c).filter(Boolean).slice(0, 12).map((c) => { const [name, pupils] = typeof c === 'string' ? c.split(/[,:]/) : [c.name, c.pupils]; return { name: str(name, 'Class name', 40), pupils: int(String(pupils).trim(), 'Pupils in each class', 1, 90) } })
    must(classes.length, 'Add a class: name, number'); const shows = timetable(classes); must(shows.length <= 6, 'Six shows is the most in a day', 409)
    const extras = Object.keys(EXTRAS).filter((e) => (b.extras ?? []).includes(e))
    return { classes, shows, extras, miles, total: price(shows.length, miles, extras) }
  }
  const book = (b) => tx(() => {
    const f = free(b.date); must(f.free, 'The van is not free then', 409); const p = plan(b)
    must(Number(b.width) >= DOME.width && Number(b.length) >= DOME.length && Number(b.height) >= DOME.height, `The dome needs ${DOME.width} by ${DOME.length} metres and ${DOME.height} metres of height`, 409)
    const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email)
    run('INSERT INTO visits(id,token,ref,school,name,email,phone,postcode,miles,date,stage,show,classes,total,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, `OP-${seq}`, str(b.school, 'School or venue', 120), str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.postcode, 'Postcode', 12), p.miles, f.date, SHOWS[b.show], b.show, JSON.stringify({ classes: p.classes, extras: p.extras }), p.total, now().getTime())
    notify(mail, `OP-${seq}: ${f.date} held`, `/?visit=${token}`); emit('visit.held', { date: f.date }); return { token, total: p.total }
  })
  const own = (token) => { const v = get('SELECT * FROM visits WHERE token=?', token); must(v, 'Not found', 404); return v }
  const questions = (v) => all('SELECT id, question, answer FROM questions WHERE visit=? ORDER BY rowid', v.id)
  const theirs = (v) => { const c = JSON.parse(v.classes); return { company: setting('company'), phone: setting('phone'), currency: setting('currency'), ref: v.ref, school: v.school, date: v.date, show: v.show, state: v.state, total: v.total, paid: !!v.paid, extras: c.extras, shows: timetable(c.classes), dome: DOME, questions: questions(v), pack: v.state === 'visited' && c.extras.includes('Teacher pack') } }
  const family = (v, b) => tx(() => {
    if (b.what === 'confirm') { must(v.state === 'held', 'Already done', 409); run("UPDATE visits SET state='confirmed' WHERE id=?", v.id); emit('visit.confirmed', { date: v.date }) }
    else if (b.what === 'ask') { must(['confirmed', 'visited'].includes(v.state), 'Confirm the visit first', 409); must(get('SELECT COUNT(*) n FROM questions WHERE visit=?', v.id).n < 60, 'That is plenty of questions', 409); run('INSERT INTO questions(id,visit,question) VALUES(?,?,?)', id(), v.id, str(b.question, 'The question', 300)) }
    else { must(b.what === 'cancel' && ['held', 'confirmed'].includes(v.state), 'Unknown action', 409); must(v.date > addDays(today(), 14), `Within a fortnight, please ring ${setting('phone')}`, 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id) }
  })

  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), today: today(), shows: Object.entries(SHOWS).map(([name, stage]) => ({ name, stage })), extras: EXTRAS, dome: DOME }))
  route('GET', '/api/public/free', 'anyone', ({ query, req }) => { limit('f:' + req.socket.remoteAddress, 60); return free(query.date) })
  route('POST', '/api/public/price', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 60); const p = plan(body); return { total: p.total, shows: p.shows } })
  route('POST', '/api/public/visits', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/visit/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/visit/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 80); family(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/van', 'staff', () => ({ today: today(), currency: setting('currency'), visits: all("SELECT * FROM visits WHERE state<>'cancelled' ORDER BY state='visited', date").map(({ token, ...v }) => { const c = JSON.parse(v.classes); return { ...v, extras: c.extras, shows: timetable(c.classes), questions: questions(v) } }) }))
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => tx(() => { const v = get('SELECT * FROM visits WHERE id=?', params.id); must(v, 'Not found', 404); if (body.what === 'done') { must(v.state === 'confirmed' && v.date <= today(), 'Not yet', 409); run("UPDATE visits SET state='visited' WHERE id=?", v.id); notify(v.email, 'Thank you for having us', 'Answers to the questions will appear on your page.') } else if (body.what === 'paid') { must(!v.paid && v.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE visits SET paid=1 WHERE id=?', v.id) } else if (body.what === 'answer') { must(run('UPDATE questions SET answer=? WHERE id=? AND visit=?', str(body.answer, 'The answer', 800), String(body.question), v.id).changes, 'Not found', 404) } else { must(body.what === 'release' && v.state !== 'visited', 'Unknown action', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id); notify(v.email, `${v.ref} released`, 'Ring us if this is a surprise.') } audit(user.name, `${body.what} ${v.ref}`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'van_free', description: 'Whether the van is free on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => free(a.date) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Orbit Planetarium Van is running: http://localhost:${await build().listen()}`)
