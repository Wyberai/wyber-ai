// Ironwood Flooring: floors sanded, dust kept out. A guide price from room sizes,
// a measure with a damp reading that blocks work on a wet floor, a fixed quote,
// stain samples on the customer's own boards, and a walk-on date.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, work TEXT NOT NULL, rooms TEXT NOT NULL, finish TEXT NOT NULL, guide INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', measure TEXT, damp REAL, price INTEGER, days INTEGER, stains TEXT NOT NULL DEFAULT '[]', stain TEXT, start TEXT, at INTEGER NOT NULL);
`
export const WORK = { 'Sand and seal': 2800, 'Oil finish': 3200, 'Engineered fit': 5500, 'Parquet repair': 4500, 'Stair sanding': 6000, 'Gap filling': 1200, 'Stain change': 3600, 'Commercial recoat': 1400 }
export const STAINS = ['Natural', 'Light oak', 'Medium oak', 'Walnut', 'Smoked', 'Whitewash']
// Days before furniture goes back, after the last coat.
export const CURE = { 'Oil': 2, 'Water based lacquer': 1, 'Hardwax': 3 }
const MIN = 22000, DAMP_LIMIT = 12
export const area = (rooms) => Math.round(rooms.reduce((n, r) => n + r.w * r.l, 0) * 10) / 10
export const guide = (work, rooms) => Math.max(MIN, Math.round(area(rooms) * WORK[work] / 100) * 100)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ironwood-flooring', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3381), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Ironwood Flooring', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Not found', 404); return j }
  const rooms = (list) => { must(Array.isArray(list) && list.length && list.length <= 12, 'Add at least one room'); return list.map((r) => { const w = Number(r.w), l = Number(r.l); must(w > 0 && w <= 30 && l > 0 && l <= 30, 'Room sizes in metres'); return { name: str(r.name || 'Room', 'Room', 40), w, l } }) }
  const price = (b) => { must(Object.hasOwn(WORK, b.work), 'What needs doing?'); const list = rooms(b.rooms); return { list, area: area(list), guide: guide(b.work, list) } }
  const ask = (b) => tx(() => { const p = price(b); must(Object.hasOwn(CURE, b.finish), 'Choose a finish'); const token = id() + id(), mail = email(b.email); run('INSERT INTO jobs(id,token,name,email,phone,address,work,rooms,finish,guide,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.work, JSON.stringify(p.list), b.finish, p.guide, now().getTime()); notify(mail, 'We will measure and test', `Your page: /?floor=${token}`); emit('job.asked', { work: b.work }); return { token } })
  const diary = (self) => all("SELECT start, days FROM jobs WHERE start IS NOT NULL AND state IN ('booked','done') AND id<>?", self)
  const workdays = (start, days) => { const out = []; let d = start; while (out.length < days) { if (![0, 6].includes(new Date(d + 'T12:00:00').getDay())) out.push(d); d = addDays(d, 1) } return out }
  const clash = (self, start, days) => { const mine = new Set(workdays(start, days)); return diary(self).some((j) => workdays(j.start, j.days).some((d) => mine.has(d))) }
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    must(!['done', 'dropped'].includes(j.state), 'Closed', 409)
    if (b.what === 'measure') { must(['asked', 'measured'].includes(j.state), 'Already quoted', 409); const damp = Number(b.damp); must(damp >= 0 && damp <= 100, 'Moisture reading in percent'); run("UPDATE jobs SET measure=?, damp=?, rooms=?, state='measured' WHERE id=?", today(), damp, JSON.stringify(rooms(b.rooms ?? JSON.parse(j.rooms))), j.id); if (damp > DAMP_LIMIT) notify(j.email, 'Your floor is too damp to work yet', `We read ${damp}%. We will test again.`) }
    else if (b.what === 'quote') { must(['measured', 'quoted'].includes(j.state), 'Measure first', 409); must(j.damp <= DAMP_LIMIT, `Too damp at ${j.damp}%; it must read ${DAMP_LIMIT}% or less`, 409); const stains = (Array.isArray(b.stains) ? b.stains : []).filter((s) => STAINS.includes(s)); must(stains.length, 'Leave at least one sample'); run("UPDATE jobs SET price=?, days=?, stains=?, state='quoted' WHERE id=?", int(b.price, 'Fixed price', 100, 1e8), int(b.days, 'Working days', 1, 30), JSON.stringify(stains), j.id); notify(j.email, 'Your fixed quote', 'Pick your sample on your page.') }
    else if (b.what === 'start') { must(j.state === 'accepted' || j.state === 'booked', 'Waiting for the customer', 409); const start = day(b.date); must(start > today() && ![0, 6].includes(new Date(start + 'T12:00:00').getDay()), 'A weekday ahead'); must(!clash(j.id, start, j.days), 'The sanders are on another floor then', 409); run("UPDATE jobs SET start=?, state='booked' WHERE id=?", start, j.id); notify(j.email, `We start ${start}`, 'Clear the rooms the night before.') }
    else if (b.what === 'done') { must(j.state === 'booked' && workdays(j.start, j.days).at(-1) <= today(), 'Not finished yet', 409); run("UPDATE jobs SET state='done' WHERE id=?", j.id); notify(j.email, 'Finished', 'Your walk-on date is on your page.') }
    else { must(b.what === 'drop', 'Unknown action'); run("UPDATE jobs SET state='dropped' WHERE id=?", j.id) }
    audit(user.name, `${b.what} ${j.address}`)
  })
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => { const last = j.start ? workdays(j.start, j.days).at(-1) : null; return { firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), name: j.name, address: j.address, work: j.work, finish: j.finish, rooms: JSON.parse(j.rooms), area: area(JSON.parse(j.rooms)), guide: j.guide, state: j.state, damp: j.damp, tooDamp: j.damp !== null && j.damp > DAMP_LIMIT, price: j.price, days: j.days, stains: JSON.parse(j.stains), stain: j.stain, start: j.start, walk: last && addDays(last, 1), furniture: last && addDays(last, CURE[j.finish]) } }
  const choose = (j, b) => tx(() => { must(j.state === 'quoted', 'No quote waiting', 409); if (b.what === 'accept') { must(JSON.parse(j.stains).includes(b.stain), 'Pick one of the samples we left'); run("UPDATE jobs SET stain=?, state='accepted' WHERE id=?", b.stain, j.id); emit('quote.accepted', {}) } else { must(b.what === 'decline', 'Unknown action'); run("UPDATE jobs SET state='dropped' WHERE id=?", j.id) } })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), work: WORK, finishes: Object.keys(CURE) }))
  route('POST', '/api/public/guide', 'anyone', ({ body, req }) => { limit('g:' + req.socket.remoteAddress, 60); const p = price(body); return { area: p.area, guide: p.guide } })
  route('POST', '/api/public/jobs', 'anyone', ({ body, req }) => { limit('j:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/floor/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/floor/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); choose(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/van', 'staff', () => ({ today: today(), currency: setting('currency'), stains: STAINS, jobs: all("SELECT * FROM jobs WHERE state<>'dropped' ORDER BY state='done', start IS NULL, start, at").map(({ token, ...j }) => ({ ...j, rooms: JSON.parse(j.rooms), stains: JSON.parse(j.stains), area: area(JSON.parse(j.rooms)) })) }))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'floor_guide_price', description: 'Guide price in pence for an area in square metres', inputSchema: object({ work: { type: 'string', enum: Object.keys(WORK) }, square_metres: { type: 'number' } }, ['work', 'square_metres']), run: (a) => { must(Object.hasOwn(WORK, a.work) && a.square_metres > 0 && a.square_metres <= 2000, 'Check the work and area'); return { pence: guide(a.work, [{ w: a.square_metres, l: 1 }]) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ironwood Flooring is running: http://localhost:${await build().listen()}`)
