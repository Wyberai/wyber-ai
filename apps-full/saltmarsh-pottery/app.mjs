// Saltmarsh Pottery: throw something lopsided and love it. Dated courses held to
// ten wheels, and every pot followed from the wheel through both firings to the
// shelf, so nobody has to ask where their mug is.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, level TEXT NOT NULL, price INTEGER NOT NULL, weeks INTEGER NOT NULL, wheels INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(id), date TEXT NOT NULL, time TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS seats(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, run TEXT NOT NULL REFERENCES runs(id), name TEXT NOT NULL, email TEXT NOT NULL, people INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS pots(id TEXT PRIMARY KEY, seat TEXT NOT NULL REFERENCES seats(id) ON DELETE CASCADE, what TEXT NOT NULL, glaze TEXT NOT NULL DEFAULT '', stage INTEGER NOT NULL DEFAULT 0, ready TEXT);
`
export const STAGES = ['drying', 'bisque fired', 'glazed', 'ready to collect', 'collected']
export const GLAZES = ['Sea salt white', 'Marsh green', 'Tidal blue', 'Iron speckle', 'Clear']
const COURSES = [['Taster evening', 'Taster', 3800, 1, 10], ['Six week wheel', 'Beginner', 19500, 6, 10], ['Hand building', 'Beginner', 4500, 1, 12], ['Glaze day', 'Open studio', 2800, 1, 14], ['Kids half term', 'Taster', 3000, 1, 10], ['Couples night', 'Taster', 3600, 1, 10], ['Open studio pass', 'Open studio', 6500, 4, 6], ['Private lesson', 'Beginner', 7500, 1, 1]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'saltmarsh-pottery', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3309), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { studio: 'Saltmarsh Pottery', currency: 'GBP' }); if (!get('SELECT 1 FROM courses LIMIT 1')) { const t = options.now ? options.now() : new Date(); for (const [i, c] of COURSES.entries()) { const cid = id(); run('INSERT INTO courses VALUES(?,?,?,?,?,?)', cid, ...c); for (let w = 1; w <= 3; w++) run('INSERT INTO runs VALUES(?,?,?,?)', id(), cid, addDays(isoDay(t), w * 7 + i % 6), c[1] === 'Open studio' ? '10:00' : '18:30') } } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency'] })
  const today = () => isoDay(now())
  const taken = (rid) => get("SELECT COALESCE(SUM(people),0) n FROM seats WHERE run=? AND state='booked'", rid).n
  const runs = () => all('SELECT r.id, r.date, r.time, c.id course, c.name, c.level, c.price, c.weeks, c.wheels FROM runs r JOIN courses c ON c.id=r.course WHERE r.date>=? ORDER BY r.date, r.time', today()).map((r) => ({ ...r, left: r.wheels - taken(r.id) }))
  const code = () => { const A = 'BCDFGHJKLMNPRSTVWXZ'; let c; do { c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('') } while (get('SELECT 1 FROM seats WHERE code=?', c)); return c }
  const book = (b) => tx(() => {
    const r = runs().find((x) => x.id === b.run); must(r && r.date > today(), 'That date cannot be booked', 404)
    const people = int(b.people, 'People', 1, 10); must(r.left >= people, r.left ? `Only ${r.left} wheels left` : 'That date is full', 409)
    const token = id() + id(), mark = code(), mail = email(b.email)
    run('INSERT INTO seats(id,token,code,run,name,email,people) VALUES(?,?,?,?,?,?,?)', id(), token, mark, r.id, str(b.name, 'Your name', 60), mail, people)
    notify(mail, `${r.name}, ${r.date} at ${r.time}`, `Scratch ${mark} into the base of each pot.`)
    emit('course.booked', { course: r.name, date: r.date, people })
    return { token }
  })
  const pots = (sid) => all('SELECT * FROM pots WHERE seat=? ORDER BY rowid', sid).map((p) => ({ ...p, stage_name: STAGES[p.stage] }))
  const own = (token) => { const s = get('SELECT s.*, c.name course, c.price, r.date, r.time FROM seats s JOIN runs r ON r.id=s.run JOIN courses c ON c.id=r.course WHERE s.token=?', token); must(s, 'Not found', 404); return { studio: setting('studio'), currency: setting('currency'), glazes: GLAZES, today: today(), name: s.name, code: s.code, course: s.course, date: s.date, time: s.time, people: s.people, total: s.price * s.people, paid: !!s.paid, state: s.state, id: s.id, pots: pots(s.id) } }
  // Pots move one stage at a time, a whole kiln load together.
  const fire = (b, user) => tx(() => {
    const ids = Array.isArray(b.pots) ? b.pots : []; must(ids.length && ids.length <= 100, 'Choose some pots')
    const told = new Map()
    for (const pid of ids) {
      const p = get('SELECT p.*, s.email, s.code FROM pots p JOIN seats s ON s.id=p.seat WHERE p.id=?', String(pid)); must(p, 'Pot not found', 404)
      must(p.stage < 4, 'Already collected', 409); must(p.stage !== 1 || p.glaze, `${p.code}: no glaze chosen for the ${p.what}`, 409)
      run('UPDATE pots SET stage=?, ready=? WHERE id=?', p.stage + 1, p.stage + 1 === 3 ? today() : p.ready, p.id)
      if (p.stage + 1 === 3) told.set(p.email, (told.get(p.email) ?? 0) + 1)
    }
    for (const [mail, n] of told) notify(mail, 'Your pots are ready', `${n} to collect. We keep them for eight weeks.`)
    audit(user.name, `moved ${ids.length} pots`)
  })

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), courses: all('SELECT * FROM courses ORDER BY rowid'), runs: runs() }))
  route('POST', '/api/public/seats', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 10); return book(body) })
  route('GET', '/api/public/seat/:token', 'anyone', ({ params, req }) => { limit('s:' + req.socket.remoteAddress, 60); const { id: _, ...v } = own(params.token); return v })
  route('POST', '/api/public/seat/:token', 'anyone', ({ params, body, req }) => { limit('sw:' + req.socket.remoteAddress, 30); const s = own(params.token); if (body.what === 'glaze') { const p = s.pots.find((x) => x.id === body.pot); must(p && p.stage < 2, 'That pot is already glazed', 409); must(GLAZES.includes(body.glaze), 'Pick a glaze'); run('UPDATE pots SET glaze=? WHERE id=?', body.glaze, p.id) } else { must(body.what === 'cancel', 'Unknown action'); must(s.state === 'booked' && s.date > addDays(today(), 6), 'Within a week of the date, please ring', 409); run("UPDATE seats SET state='cancelled' WHERE id=?", s.id) } const { id: _, ...v } = own(params.token); return v })
  route('GET', '/api/studio', 'staff', () => ({ today: today(), currency: setting('currency'), stages: STAGES, glazes: GLAZES, runs: runs().map((r) => ({ ...r, seats: all("SELECT id, name, email, code, people, paid FROM seats WHERE run=? AND state='booked'", r.id) })), bench: all("SELECT id, code, name FROM seats WHERE state='booked' ORDER BY rowid DESC LIMIT 200"), pots: all('SELECT p.*, s.code, s.name FROM pots p JOIN seats s ON s.id=p.seat WHERE p.stage<4 ORDER BY p.stage, s.code') }))
  route('POST', '/api/pots', 'staff', ({ body }) => { must(get('SELECT 1 FROM seats WHERE id=?', String(body.seat)), 'Choose who made it', 404); run('INSERT INTO pots(id,seat,what,glaze) VALUES(?,?,?,?)', id(), body.seat, str(body.what, 'What is it', 80), GLAZES.includes(body.glaze) ? body.glaze : '') })
  route('POST', '/api/fire', 'staff', ({ body, user }) => fire(body, user))
  route('POST', '/api/seats/:id', 'staff', ({ params }) => { must(run('UPDATE seats SET paid=1-paid WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/runs', 'owner', ({ body }) => { const c = get('SELECT id FROM courses WHERE id=?', String(body.course)); must(c, 'Choose a course', 404); const date = day(body.date); must(date > today(), 'Pick a future date'); must(/^\d\d:\d\d$/.test(body.time), 'Time as 18:30'); run('INSERT INTO runs VALUES(?,?,?,?)', id(), c.id, date, body.time) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'studio_shelf', description: 'Pots by stage and upcoming courses with wheels free', inputSchema: object({}), run: () => ({ pots: Object.fromEntries(STAGES.slice(0, 4).map((s, i) => [s, get('SELECT COUNT(*) n FROM pots WHERE stage=?', i).n])), courses: runs().slice(0, 12).map((r) => ({ course: r.name, date: r.date, wheels_free: r.left })) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Saltmarsh Pottery is running: http://localhost:${await build().listen()}`)
