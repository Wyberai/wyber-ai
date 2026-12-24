// Nimbus Drone Survey: roof views without scaffolding. An airspace and weather
// check before any flight is confirmed, a flight log with the pilot's licence,
// labelled images with marked findings, and delivery within a day.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS flights(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, job TEXT NOT NULL, look TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', date TEXT, airspace TEXT NOT NULL DEFAULT '', permission TEXT NOT NULL DEFAULT '', pilot TEXT, wind INTEGER, minutes INTEGER, summary TEXT NOT NULL DEFAULT '', delivered TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shots(id TEXT PRIMARY KEY, flight TEXT NOT NULL REFERENCES flights(id) ON DELETE CASCADE, label TEXT NOT NULL, image TEXT NOT NULL, finding TEXT NOT NULL, x REAL, y REAL);
`
export const JOBS = { 'Roof inspection': 14000, 'Chimney close up': 9500, 'Site progress': 18000, 'Thermal scan': 32000, 'Solar check': 26000, 'Land map': 48000, 'Event film': 60000, 'Insurance report': 39000 }
export const ZONES = ['Open airspace', 'Permission needed', 'No flying']
const MAX_WIND = 20
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'nimbus-drone-survey', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3383), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Nimbus Drone Survey', currency: 'GBP', phone: '01234 000000', sequence: '900', operator: 'Add your operator ID here' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'phone', 'operator'] })
  const today = () => isoDay(now())
  const flight = (fid) => { const f = get('SELECT * FROM flights WHERE id=?', String(fid)); must(f, 'Not found', 404); return f }
  const shots = (f) => all('SELECT id,label,image,finding,x,y FROM shots WHERE flight=? ORDER BY rowid', f.id)
  const ask = (b) => tx(() => { must(Object.hasOwn(JOBS, b.job), 'Which job?'); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email); run('INSERT INTO flights(id,token,ref,name,email,phone,address,job,look,price,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, `ND-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address with postcode', 200), b.job, str(b.look, 'What should we look at', 600), JOBS[b.job], now().getTime()); notify(mail, `Flight request ND-${seq}`, `We check the airspace first. /?flight=${token}`); emit('flight.asked', { job: b.job }); return { token } })
  const move = (fid, b, user) => tx(() => {
    const f = flight(fid)
    must(!['delivered', 'cancelled'].includes(f.state), 'Closed', 409)
    if (b.what === 'airspace') { must(['asked', 'checked', 'grounded'].includes(f.state), 'Already scheduled', 409); must(ZONES.includes(b.airspace), 'What does the chart say?'); run('UPDATE flights SET airspace=?, permission=?, state=? WHERE id=?', b.airspace, text(b.permission, 200), b.airspace === 'No flying' ? 'grounded' : 'checked', f.id); if (b.airspace === 'No flying') notify(f.email, 'We cannot fly there', 'The airspace is closed to us. Nothing to pay.') }
    else if (b.what === 'schedule') { must(['checked', 'booked'].includes(f.state), 'Check the airspace first', 409); must(f.airspace !== 'Permission needed' || f.permission, 'Record the permission reference first', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run("UPDATE flights SET date=?, state='booked' WHERE id=?", date, f.id); notify(f.email, `Flight ${date}`, 'Weather permitting. No need to be in.') }
    else if (b.what === 'fly') { must(f.state === 'booked' && f.date <= today(), 'Not flight day', 409); const wind = int(b.wind, 'Wind mph', 0, 100); must(wind <= MAX_WIND, `${wind} mph is above our ${MAX_WIND} mph limit; rebook`, 409); must(b.people, 'Confirm people and traffic are clear'); run("UPDATE flights SET state='flown', pilot=?, wind=?, minutes=? WHERE id=?", user.name, wind, int(b.minutes, 'Minutes in the air', 1, 240), f.id) }
    else if (b.what === 'shot') { must(f.state === 'flown', 'Fly first', 409); const image = String(b.image ?? ''); must(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image), 'Choose a PNG, JPEG or WebP picture'); must(image.length <= 180000, 'Picture too large; it is shrunk in the browser first'); must(shots(f).length < 12, 'Twelve pictures at most', 409); const mark = b.x === '' || b.x === undefined || b.x === null ? [null, null] : [Number(b.x), Number(b.y)]; must(mark[0] === null || mark.every((n) => n >= 0 && n <= 100), 'Mark inside the picture'); run('INSERT INTO shots VALUES(?,?,?,?,?,?,?)', id(), f.id, str(b.label, 'Label', 80), image, text(b.finding, 400), ...mark) }
    else if (b.what === 'unshot') { must(run('DELETE FROM shots WHERE id=? AND flight=?', String(b.shot), f.id).changes, 'Not found', 404) }
    else if (b.what === 'deliver') { must(f.state === 'flown' && shots(f).length, 'Add the pictures first', 409); run("UPDATE flights SET state='delivered', summary=?, delivered=? WHERE id=?", str(b.summary, 'Summary for the client', 1500), today(), f.id); notify(f.email, `${f.ref}: your images`, 'See them on your page.') }
    else { must(b.what === 'cancel', 'Unknown action'); run("UPDATE flights SET state='cancelled' WHERE id=?", f.id) }
    audit(user.name, `${b.what} ${f.ref}`)
  })
  const own = (token) => { const f = get('SELECT * FROM flights WHERE token=?', token); must(f, 'Not found', 404); return f }
  const theirs = (f) => ({ company: setting('company'), phone: setting('phone'), operator: setting('operator'), currency: setting('currency'), ref: f.ref, address: f.address, job: f.job, price: f.price, state: f.state, date: f.date, airspace: f.airspace, pilot: f.pilot, wind: f.wind, minutes: f.minutes, summary: f.summary, delivered: f.delivered, shots: f.state === 'delivered' ? shots(f) : [] })

  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), jobs: JOBS }))
  route('POST', '/api/public/flights', 'anyone', ({ body, req }) => { limit('f:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/flight/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/hangar', 'staff', () => ({ today: today(), currency: setting('currency'), zones: ZONES, maxWind: MAX_WIND, flights: all("SELECT * FROM flights WHERE state<>'cancelled' ORDER BY state='delivered', date IS NULL, date, at").map(({ token, ...f }) => ({ ...f, shots: shots(f), overdue: f.state === 'flown' && f.date < today() })) }))
  route('POST', '/api/flights/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'flight_log', description: 'Flights flown: date, job, wind and minutes. No client details.', inputSchema: object({}), run: () => all("SELECT ref, date, job, wind, minutes, pilot FROM flights WHERE state IN ('flown','delivered') ORDER BY date DESC LIMIT 100") })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Nimbus Drone Survey is running: http://localhost:${await build().listen()}`)
