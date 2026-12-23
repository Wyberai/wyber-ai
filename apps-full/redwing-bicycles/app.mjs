// Redwing Bicycles: fixed by the person who answers the phone. A two stand
// workshop books by the hours a day holds, and nothing that costs more than the
// quote is done until the owner of the bike says yes.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, minutes INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, service TEXT NOT NULL REFERENCES services(id), date TEXT NOT NULL, bike TEXT NOT NULL, kind TEXT NOT NULL, fault TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, quote INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS extras(id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, what TEXT NOT NULL, price INTEGER NOT NULL, answer TEXT NOT NULL DEFAULT 'asked');
`
const SERVICES = [['Basic tune', 45, 3500], ['Full service', 150, 8500], ['Brake fix', 30, 2500], ['Wheel true', 30, 2200], ['Puncture', 15, 1500], ['Drivetrain swap', 90, 6000], ['E-bike check', 60, 5500], ['Bike fit', 90, 7500]]
export const KINDS = ['Road', 'City', 'Electric']
// Two stands for a seven and a half hour day.
const DAY_MINUTES = 2 * 450
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'redwing-bicycles', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3327), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { shop: 'Redwing Bicycles', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of SERVICES) run('INSERT INTO services VALUES(?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const service = (sid) => { const s = get('SELECT * FROM services WHERE id=?', String(sid)); must(s, 'Choose a job', 404); return s }
  const used = (date) => get("SELECT COALESCE(SUM(s.minutes),0) n FROM jobs j JOIN services s ON s.id=j.service WHERE j.date=? AND j.state<>'cancelled'", date).n
  // The workshop opens Tuesday to Saturday.
  const days = (minutes) => { const out = []; for (let i = 1; out.length < 10 && i < 60; i++) { const d = addDays(today(), i); if ([0, 1].includes(new Date(d + 'T12:00:00').getDay())) continue; if (used(d) + minutes <= DAY_MINUTES) out.push(d) } return out }
  const book = (b) => tx(() => { const s = service(b.service); must(KINDS.includes(b.kind), 'What kind of bike?'); must(days(s.minutes).includes(b.date), 'That day is full', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO jobs(id,token,service,date,bike,kind,fault,name,email,phone,quote) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, s.id, b.date, str(b.bike, 'Make and colour', 80), b.kind, text(b.fault, 600), str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), s.price); notify(mail, `Drop it off on ${b.date}`, `${s.name}. Ready the same evening.`); emit('job.booked', { date: b.date }); return { token } })
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const extras = (j) => all('SELECT id, what, price, answer FROM extras WHERE job=? ORDER BY rowid', j.id)
  const total = (j) => j.quote + extras(j).filter((e) => e.answer === 'yes').reduce((n, e) => n + e.price, 0)
  const waiting = (j) => extras(j).some((e) => e.answer === 'asked')
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    if (b.what === 'in') { must(j.state === 'booked' && j.date <= today(), 'Not due yet', 409); run("UPDATE jobs SET state='in' WHERE id=?", j.id) }
    else if (b.what === 'extra') { must(j.state === 'in', 'Not on the stand', 409); run('INSERT INTO extras(id,job,what,price) VALUES(?,?,?,?)', id(), j.id, str(b.work, 'What needs doing', 200), int(b.price, 'Price', 1, 1e7)); notify(j.email, `Your ${j.bike}: may we?`, 'We found something. Nothing is done until you say.') }
    else if (b.what === 'ready') { must(j.state === 'in', 'Not on the stand', 409); must(!waiting(j), 'They have not answered yet', 409); run("UPDATE jobs SET state='ready' WHERE id=?", j.id); notify(j.email, `${j.bike} is ready`, 'Come and ride it home.') }
    else if (b.what === 'collected') { must(j.state === 'ready', 'Not ready', 409); run("UPDATE jobs SET state='collected', paid=? WHERE id=?", total(j), j.id) }
    else { must(b.what === 'cancel' && j.state === 'booked', 'Unknown action', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) }
    audit(user.name, `${b.what} ${j.bike}`)
  })
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => ({ shop: setting('shop'), phone: setting('phone'), currency: setting('currency'), today: today(), bike: j.bike, service: service(j.service).name, date: j.date, state: j.state, quote: j.quote, total: total(j), extras: extras(j) })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), phone: setting('phone'), currency: setting('currency'), kinds: KINDS, services: all('SELECT * FROM services ORDER BY rowid').map((s) => ({ ...s, days: days(s.minutes) })) }))
  route('POST', '/api/public/jobs', 'anyone', ({ body, req }) => { limit('j:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const j = own(params.token); tx(() => { if (body.what === 'cancel') { must(j.state === 'booked' && j.date > today(), 'Please ring us', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) } else { must(['yes', 'no'].includes(body.what) && j.state === 'in', 'Nothing to answer', 409); must(run("UPDATE extras SET answer=? WHERE id=? AND job=? AND answer='asked'", body.what, String(body.extra), j.id).changes, 'Already answered', 409); emit('extra.answered', { answer: body.what }) } }); return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), jobs: all("SELECT j.id, j.date, j.bike, j.kind, j.fault, j.name, j.phone, j.quote, j.state, s.name service, s.minutes FROM jobs j JOIN services s ON s.id=j.service WHERE j.state IN ('booked','in','ready') ORDER BY j.date, j.rowid").map((j) => ({ ...j, extras: extras(j), total: total(j), waiting: waiting(j) })), taken: get("SELECT COALESCE(SUM(paid),0) n FROM jobs WHERE state='collected'").n, services: all('SELECT * FROM services ORDER BY rowid') }))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/services/:id', 'owner', ({ params, body }) => { service(params.id); run('UPDATE services SET price=?, minutes=? WHERE id=?', int(body.price, 'Price', 0, 1e7), int(body.minutes, 'Minutes', 5, 600), params.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'workshop_load', description: 'Minutes booked against capacity for the next two weeks', inputSchema: object({}), run: () => Array.from({ length: 14 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, minutes: used(d), capacity: DAY_MINUTES })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Redwing Bicycles is running: http://localhost:${await build().listen()}`)
