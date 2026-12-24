// Ravenscroft Surveyors: know the house before you buy it. A fee from the survey
// level and price of the house, an inspection date, rated findings, a phone call
// with the headlines before the written report is released, and only once paid.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS surveys(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, listing TEXT NOT NULL, level TEXT NOT NULL, value INTEGER NOT NULL, built INTEGER NOT NULL, fee INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', surveyor TEXT, visit TEXT, time TEXT, summary TEXT NOT NULL DEFAULT '', called TEXT, paid TEXT, released TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS findings(id TEXT PRIMARY KEY, survey TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE, area TEXT NOT NULL, rating INTEGER NOT NULL, note TEXT NOT NULL, cost INTEGER NOT NULL);
`
export const LEVELS = { Basic: 240, Homebuyer: 420, Full: 780 }
export const AREAS = ['Roof', 'Chimneys', 'Walls', 'Damp', 'Windows', 'Floors', 'Electrics', 'Heating', 'Drainage', 'Grounds']
// The fee rises with the price of the house, and an old house takes longer.
export const fee = (level, value, built) => LEVELS[level] + Math.max(0, Math.ceil((value - 250000) / 100000)) * 50 + (built < 1920 ? 80 : 0)
export const advise = (built) => built < 1920 ? 'Full' : built < 1990 ? 'Homebuyer' : 'Basic'
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ravenscroft-surveyors', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3371), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Ravenscroft Surveyors', currency: 'GBP', phone: '01234 000000', sequence: '500' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const survey = (sid) => { const s = get('SELECT * FROM surveys WHERE id=?', String(sid)); must(s, 'Not found', 404); return s }
  const findings = (s) => all('SELECT id, area, rating, note, cost FROM findings WHERE survey=? ORDER BY rating DESC, rowid', s.id)
  const ask = (b) => tx(() => { must(Object.hasOwn(LEVELS, b.level), 'Which survey?'); const value = int(b.value, 'Asking price', 10000, 50000000), built = int(b.built, 'Year built', 1500, now().getFullYear()); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email), price = fee(b.level, value, built); run('INSERT INTO surveys(id,token,ref,name,email,phone,address,listing,level,value,built,fee,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, `RS-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), text(b.listing, 300), b.level, value, built, price * 100, now().getTime()); notify(mail, `Survey RS-${seq}`, `Your page: /?survey=${token}`); emit('survey.asked', { level: b.level }); return { token, fee: price * 100, advise: advise(built) } })
  const move = (sid, b, user) => tx(() => {
    const s = survey(sid)
    must(!['released', 'cancelled'].includes(s.state), 'Closed', 409)
    if (b.what === 'book') { must(['asked', 'booked'].includes(s.state), 'Already inspected', 409); const visit = day(b.date); must(visit >= today() && ![0, 6].includes(new Date(visit + 'T12:00:00').getDay()), 'A weekday from today'); const time = str(b.time, 'Time', 5); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Time like 10:00'); must(!get("SELECT 1 FROM surveys WHERE surveyor=? AND visit=? AND time=? AND id<>? AND state<>'cancelled'", user.name, visit, time, s.id), 'You are already out then', 409); run("UPDATE surveys SET state='booked', surveyor=?, visit=?, time=? WHERE id=?", user.name, visit, time, s.id); notify(s.email, `Inspection ${visit} at ${time}`, `${user.name} will attend.`) }
    else if (b.what === 'finding') { must(['booked', 'writing'].includes(s.state) && s.visit <= today(), 'Inspect first', 409); must(AREAS.includes(b.area), 'Which part of the house?'); run('INSERT INTO findings VALUES(?,?,?,?,?,?)', id(), s.id, b.area, int(b.rating, 'Rating', 1, 3), str(b.note, 'What you found', 1000), int(b.cost || 0, 'Likely cost', 0, 1e9)); run("UPDATE surveys SET state='writing' WHERE id=?", s.id) }
    else if (b.what === 'unfind') { must(s.state === 'writing' && !s.called, 'Already discussed', 409); run('DELETE FROM findings WHERE id=? AND survey=?', String(b.finding), s.id) }
    else if (b.what === 'call') { must(s.state === 'writing', 'Nothing to tell yet', 409); run('UPDATE surveys SET summary=?, called=? WHERE id=?', str(b.summary, 'Headlines you gave', 1500), today(), s.id) }
    else if (b.what === 'paid') { must(!s.paid, 'Already paid', 409); run('UPDATE surveys SET paid=? WHERE id=?', today(), s.id) }
    else if (b.what === 'release') { must(s.state === 'writing' && findings(s).length, 'Write the report first', 409); must(s.called, 'Ring them with the headlines first', 409); must(s.paid, 'Unpaid', 409); run("UPDATE surveys SET state='released', released=? WHERE id=?", today(), s.id); notify(s.email, 'Your report is ready', 'Read it on your page.') }
    else { must(b.what === 'cancel' && ['asked', 'booked'].includes(s.state), 'Too late to cancel', 409); run("UPDATE surveys SET state='cancelled' WHERE id=?", s.id) }
    audit(user.name, `${b.what} ${s.ref}`)
  })
  const own = (token) => { const s = get('SELECT * FROM surveys WHERE token=?', token); must(s, 'Not found', 404); return s }
  const theirs = (s) => { const released = s.state === 'released'; const list = released ? findings(s) : []; return { firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), ref: s.ref, address: s.address, level: s.level, fee: s.fee, state: s.state, visit: s.visit, time: s.time, surveyor: s.surveyor, paid: !!s.paid, summary: s.called ? s.summary : '', findings: list, repairs: list.reduce((n, f) => n + f.cost, 0) } }

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), levels: Object.keys(LEVELS), from: LEVELS }))
  route('POST', '/api/public/surveys', 'anyone', ({ body, req }) => { limit('s:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/survey/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), areas: AREAS, surveys: all("SELECT * FROM surveys WHERE state<>'cancelled' ORDER BY state='released', visit IS NULL, visit, time, at").map(({ token, ...s }) => ({ ...s, findings: findings(s), advise: advise(s.built) })) }))
  route('POST', '/api/surveys/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'survey_fee', description: 'Fee in pounds and the level usually advised', inputSchema: object({ level: { type: 'string', enum: Object.keys(LEVELS) }, price: { type: 'integer' }, built: { type: 'integer' } }, ['price', 'built']), run: (a) => { const level = Object.hasOwn(LEVELS, a.level) ? a.level : advise(a.built); return { level, fee_pounds: fee(level, a.price, a.built), usually_advised: advise(a.built) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ravenscroft Surveyors is running: http://localhost:${await build().listen()}`)
