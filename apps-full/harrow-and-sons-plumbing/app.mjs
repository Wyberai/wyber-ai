// Harrow and Sons Plumbing: hot water back today if we can. Jobs triaged by
// urgency, an arrival window from a named plumber, a price the customer agrees
// before work starts, and nothing billed above it without a new yes.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plumbers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, gas INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, work TEXT NOT NULL, urgency TEXT NOT NULL, problem TEXT NOT NULL, address TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, asked TEXT NOT NULL, plumber TEXT REFERENCES plumbers(id), date TEXT, slot TEXT, price INTEGER, agreed INTEGER, state TEXT NOT NULL DEFAULT 'asked', detail TEXT NOT NULL DEFAULT '', paid TEXT);
`
export const WORK = ['Leak repair', 'Boiler service', 'Radiator fit', 'Bathroom refit', 'Blocked drain', 'Tap replacement', 'Cylinder swap', 'Power flush']
const GAS = ['Boiler service']
export const URGENCY = ['Emergency', 'This week', 'Planned']
export const SLOTS = ['08:00 to 10:00', '10:00 to 12:00', '12:00 to 14:00', '14:00 to 16:00', '16:00 to 18:00']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'harrow-and-sons-plumbing', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3332), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { firm: 'Harrow and Sons Plumbing', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM plumbers LIMIT 1')) for (const [n, g] of [['Plumber A', 1], ['Plumber B', 0]]) run('INSERT INTO plumbers VALUES(?,?,?)', id(), n, g) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const request = (b) => tx(() => { must(WORK.includes(b.work) && URGENCY.includes(b.urgency), 'Tell us the job and how soon'); const token = id() + id(), mail = email(b.email); run('INSERT INTO jobs(id,token,work,urgency,problem,address,name,phone,email,asked) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, b.work, b.urgency, str(b.problem, 'The problem', 600), str(b.address, 'Address', 200), str(b.name, 'Your name', 80), str(b.phone, 'Phone', 30), mail, now().toISOString()); notify(mail, 'We have your request', b.urgency === 'Emergency' ? `For an emergency please also ring ${setting('phone')}.` : 'We will send an arrival window.'); emit('job.requested', { urgency: b.urgency }); return { token } })
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    if (b.what === 'window') {
      must(['asked', 'booked', 'priced'].includes(j.state), 'Work has started', 409)
      const date = day(b.date); must(date >= today() && SLOTS.includes(b.slot), 'Choose a coming window')
      const p = get('SELECT * FROM plumbers WHERE id=?', String(b.plumber)); must(p, 'Choose a plumber', 404)
      must(!GAS.includes(j.work) || p.gas, `${p.name} is not down for gas work`, 409)
      must(!get("SELECT 1 FROM jobs WHERE plumber=? AND date=? AND slot=? AND id<>? AND state NOT IN ('done','cancelled')", p.id, date, b.slot, j.id), `${p.name} already has that window`, 409)
      run("UPDATE jobs SET plumber=?, date=?, slot=?, state=CASE WHEN state='asked' THEN 'booked' ELSE state END WHERE id=?", p.id, date, b.slot, j.id)
      notify(j.email, `${p.name} will arrive ${date}, ${b.slot}`, 'The price is agreed before any work starts.')
    } else if (b.what === 'price') { must(['booked', 'priced', 'working'].includes(j.state), 'Book a window first', 409); run("UPDATE jobs SET price=?, detail=?, state='priced' WHERE id=?", int(b.price, 'Price', 1, 1e8), str(b.detail, 'What the price covers', 600), j.id); notify(j.email, 'A price to agree', 'Nothing starts until you say yes.') }
    else if (b.what === 'done') { must(j.state === 'working', 'The price has not been agreed', 409); run("UPDATE jobs SET state='done' WHERE id=?", j.id); notify(j.email, 'All finished', 'Your bill is on your page.') }
    else if (b.what === 'paid') { must(j.state === 'done' && !j.paid, 'Nothing to take', 409); run('UPDATE jobs SET paid=? WHERE id=?', today(), j.id) }
    else { must(b.what === 'cancel' && j.state !== 'done', 'Unknown action', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) }
    audit(user.name, `${b.what} job`)
  })
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => ({ firm: setting('firm'), call: setting('phone'), currency: setting('currency'), work: j.work, urgency: j.urgency, address: j.address, date: j.date, slot: j.slot, plumber: get('SELECT name FROM plumbers WHERE id=?', j.plumber)?.name ?? '', price: j.price, agreed: j.agreed, detail: j.detail, state: j.state, paid: !!j.paid })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), work: WORK, urgency: URGENCY }))
  route('POST', '/api/public/jobs', 'anyone', ({ body, req }) => { limit('j:' + req.socket.remoteAddress, 20); return request(body) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const j = own(params.token); tx(() => { if (body.what === 'agree') { must(j.state === 'priced', 'Nothing to agree', 409); must(int(body.price, 'Price', 1, 1e8) === j.price, 'The price has changed. Please look again.', 409); run("UPDATE jobs SET state='working', agreed=? WHERE id=?", j.price, j.id); emit('price.agreed', { price: j.price }) } else { must(body.what === 'cancel' && ['asked', 'booked', 'priced'].includes(j.state), 'Please ring us', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/dispatch', 'staff', () => ({ today: today(), currency: setting('currency'), slots: SLOTS, plumbers: all('SELECT * FROM plumbers ORDER BY name'), jobs: all("SELECT id, work, urgency, problem, address, name, phone, asked, plumber, date, slot, price, agreed, state, detail, paid FROM jobs WHERE state<>'cancelled' AND paid IS NULL ORDER BY CASE urgency WHEN 'Emergency' THEN 0 WHEN 'This week' THEN 1 ELSE 2 END, asked"), takings: get('SELECT COALESCE(SUM(agreed),0) n FROM jobs WHERE paid IS NOT NULL').n }))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/plumbers', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM plumbers WHERE name=?', name), 'Already added', 409); run('INSERT INTO plumbers VALUES(?,?,?)', id(), name, body.gas ? 1 : 0) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'open_jobs', description: 'Jobs not finished, by urgency and state. No customer details.', inputSchema: object({}), run: () => all("SELECT work, urgency, state, date, slot FROM jobs WHERE state IN ('asked','booked','priced','working') ORDER BY asked") })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Harrow and Sons Plumbing is running: http://localhost:${await build().listen()}`)
