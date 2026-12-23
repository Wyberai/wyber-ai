// Valet Curb: car cleaned where it sits. Vans cover postcodes and have a day of
// working minutes; each visit takes package time by car size plus travel; wet
// days are called rain checks and rebooked free; photos of damage are noted.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS packages(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, outside INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS vans(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, areas TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, van TEXT NOT NULL, date TEXT NOT NULL, starts INTEGER NOT NULL, minutes INTEGER NOT NULL, package TEXT NOT NULL, size TEXT NOT NULL, reg TEXT NOT NULL, address TEXT NOT NULL, postcode TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', damage TEXT NOT NULL DEFAULT '', paid TEXT, note TEXT NOT NULL DEFAULT '');
`
const SIZE = { small: 1, estate: 1.25, large: 1.5 }
const START = 8 * 60, END = 18 * 60, TRAVEL = 20
export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'valet-curb', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3169), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Valet Curb', currency: 'USD' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM vans').length) { for (const [n, p, m, o] of [['Wash and wheels', 2500, 45, 1], ['Inside and out', 4800, 90, 0], ['Full detail', 14000, 240, 0]]) run('INSERT INTO packages VALUES(?,?,?,?,?)', id(), n, p, m, o); run('INSERT INTO vans(id,name,areas) VALUES(?,?,?)', id(), 'Van one', 'N1, N7, N5'); run('INSERT INTO vans(id,name,areas) VALUES(?,?,?)', id(), 'Van two', 'E8, E9, N1') }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())
  const nowMin = () => now().getHours() * 60 + now().getMinutes()
  const district = (pc) => String(pc).trim().toUpperCase().split(/[ -]/)[0]
  const pack = (pid) => { const p = get('SELECT * FROM packages WHERE id=?', String(pid)); must(p, 'Package not found', 404); return p }
  const quote = (p, size) => { must(SIZE[size], 'Small, estate or large'); return { price: Math.round(p.price * SIZE[size]), minutes: Math.ceil((p.minutes * SIZE[size]) / 5) * 5 } }
  const vansFor = (pc) => all('SELECT * FROM vans WHERE off=0 ORDER BY name').filter((v) => v.areas.split(',').map((a) => a.trim().toUpperCase()).includes(district(pc)))
  // Jobs on a van are kept apart by the travel time.
  const free = (vid, date, start, minutes, skip = '') => start >= START && start + minutes <= END && !get("SELECT 1 FROM jobs WHERE van=? AND date=? AND id<>? AND state IN ('booked','on the way','done') AND starts < ? AND starts + minutes + ? > ?", vid, date, skip, start + minutes + TRAVEL, TRAVEL, start)
  const slots = (pc, date, p, size, skip = '') => { const { minutes } = quote(p, size); const out = new Map(); for (const v of vansFor(pc)) for (let s = START; s <= END - minutes; s += 30) if ((date > today() || s > nowMin() + 60) && !out.has(s) && free(v.id, date, s, minutes, skip)) out.set(s, v.id); return [...out].sort((a, b) => a[0] - b[0]).map(([start, van]) => ({ start, van, time: hhmm(start) })) }
  const stage = (pc, p, size) => (slots(pc, today(), p, size).length ? 'today' : 'this week')

  const bookDate = (d) => { const date = day(d); must(date >= today() && date <= addDays(today(), 14), 'Book up to two weeks ahead'); return date }
  const book = (b) => tx(() => { const p = pack(b.package), q = quote(p, b.size), date = bookDate(b.date); const pc = str(b.postcode, 'Postcode', 10); must(vansFor(pc).length, 'We do not cover that postcode yet', 409); const slot = slots(pc, date, p, b.size).find((s) => s.start === Number(b.start)); must(slot, 'That time has gone', 409); const token = id() + id(), ref = 'VC' + String(get('SELECT COUNT(*) n FROM jobs').n + 101), to = email(b.email); run('INSERT INTO jobs(id,token,ref,van,date,starts,minutes,package,size,reg,address,postcode,name,email,phone,price,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, slot.van, date, slot.start, q.minutes, p.id, b.size, str(b.reg, 'Registration', 12).toUpperCase(), str(b.address, 'Where the car sits', 200), pc.toUpperCase(), str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), q.price, text(b.note, 200)); notify(to, `${ref}: ${date} at ${slot.time}`, `/?job=${token}`); emit('job.booked', { ref, date }); return { token, ref, price: q.price } })
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const STEP = { booked: 'on the way', 'on the way': 'done' }
  const advance = (jid, b, user) => tx(() => { const j = job(jid), to = STEP[j.state]; must(to && j.date === today(), 'Only today’s jobs', 409); const damage = text(b.damage, 300); run('UPDATE jobs SET state=?, damage=CASE WHEN ?<>\'\' THEN ? ELSE damage END WHERE id=?', to, damage, damage, j.id); if (to === 'on the way') notify(j.email, `${j.ref}: we are on the way`, `Due ${hhmm(j.starts)}.`); else { notify(j.email, `${j.ref}: your car is clean`, `/?job=${j.token}`); emit('job.done', { ref: j.ref }) } audit(user.name, `${j.ref} ${to}`) })
  // A rain check stands down outside-only visits; the customer picks a new time at the same price.
  const rain = (b, user) => tx(() => { const date = bookDate(b.date); const hit = all("SELECT j.* FROM jobs j JOIN packages p ON p.id=j.package WHERE j.date=? AND j.state='booked' AND p.outside=1", date); for (const j of hit) { run("UPDATE jobs SET state='rain check' WHERE id=?", j.id); notify(j.email, `${j.ref}: rain stopped us`, `Pick a new time at the same price: /?job=${j.token}`) } audit(user.name, `rain check ${date}: ${hit.length}`); return { moved: hit.length } })
  const move = (j, b) => tx(() => { must(['booked', 'rain check'].includes(j.state), 'It cannot be moved now', 409); must(j.state === 'rain check' || j.date > today(), 'Too late to move today’s visit', 409); const date = bookDate(b.date); const slot = slots(j.postcode, date, pack(j.package), j.size, j.id).find((s) => s.start === Number(b.start)); must(slot, 'That time has gone', 409); run("UPDATE jobs SET van=?, date=?, starts=?, state='booked' WHERE id=?", slot.van, date, slot.start, j.id) })
  const cancel = (j) => { must(j.state === 'rain check' || (j.state === 'booked' && j.date > today()), 'Too late to cancel online', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) }

  const full = (j) => { const { token, ...rest } = j; return { ...rest, time: hhmm(j.starts), until: hhmm(j.starts + j.minutes), package_name: pack(j.package).name, van_name: get('SELECT name FROM vans WHERE id=?', j.van).name } }
  route('GET', '/api/rounds', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), jobs: all("SELECT * FROM jobs WHERE date=? AND state<>'cancelled' ORDER BY van, starts", date).map(full), waiting: all("SELECT * FROM jobs WHERE state='rain check' ORDER BY date").map(full), vans: all('SELECT * FROM vans ORDER BY name'), packages: all('SELECT * FROM packages ORDER BY price') } })
  route('POST', '/api/jobs/:id/next', 'staff', ({ params, body, user }) => advance(params.id, body, user))
  route('POST', '/api/jobs/:id/paid', 'staff', ({ params, user }) => { const j = job(params.id); must(j.state === 'done' && !j.paid, 'Nothing to take', 409); run('UPDATE jobs SET paid=? WHERE id=?', today(), j.id); audit(user.name, `${j.ref} paid`) })
  route('POST', '/api/raincheck', 'staff', ({ body, user }) => rain(body, user))
  route('POST', '/api/vans', 'owner', ({ body }) => { run('INSERT INTO vans(id,name,areas,off) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET areas=excluded.areas, off=excluded.off', id(), str(body.name, 'Van', 40), str(body.areas, 'Postcode districts', 200), body.off ? 1 : 0) })
  route('POST', '/api/packages', 'owner', ({ body }) => { run('INSERT INTO packages VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, minutes=excluded.minutes, outside=excluded.outside', id(), str(body.name, 'Package', 60), int(body.price, 'Price', 0, 1e7), int(body.minutes, 'Minutes', 15, 480), body.outside ? 1 : 0) })

  route('GET', '/api/public/packages', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), today: today(), areas: [...new Set(all('SELECT areas FROM vans WHERE off=0').flatMap((v) => v.areas.split(',').map((a) => a.trim().toUpperCase())))].sort(), packages: all('SELECT * FROM packages ORDER BY price') }))
  route('GET', '/api/public/slots', 'anyone', ({ query }) => { const p = pack(query.package), pc = str(query.postcode, 'Postcode', 10); const date = bookDate(query.date); const q = quote(p, query.size); return { covered: vansFor(pc).length > 0, ...q, stage: stage(pc, p, query.size), slots: slots(pc, date, p, query.size).map(({ start, time }) => ({ start, time })) } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('valet:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const j = get('SELECT * FROM jobs WHERE token=?', t); must(j, 'Booking not found', 404); return j }
  const view = (j) => { const x = full(j); return { company: setting('company'), currency: setting('currency'), today: today(), ref: x.ref, state: x.state, date: x.date, time: x.time, package: x.package_name, package_id: x.package, size: x.size, postcode: x.postcode, reg: x.reg, price: x.price, damage: x.damage, canMove: x.state === 'rain check' || (x.state === 'booked' && x.date > today()) } }
  route('GET', '/api/public/job/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('valet2:' + req.socket.remoteAddress, 30); const j = byToken(params.token); if (body.action === 'move') move(j, body); else { must(body.action === 'cancel', 'Unknown action'); cancel(j) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_times', description: 'Valet start times for a postcode, date and car size', inputSchema: object({ postcode: { type: 'string' }, date: { type: 'string' }, size: { type: 'string' }, package: { type: 'string' } }, ['postcode', 'date', 'size', 'package']), run: (a) => { const p = get('SELECT * FROM packages WHERE lower(name)=lower(?)', String(a.package)); must(p, 'Package not found', 404); return { ...quote(p, a.size), times: slots(a.postcode, day(a.date), p, a.size).map((s) => s.time) } } },
    { name: 'round', description: 'Jobs on a date by van, without customer contact details', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => all("SELECT v.name van, j.starts, j.postcode, j.state FROM jobs j JOIN vans v ON v.id=j.van WHERE j.date=? AND j.state<>'cancelled' ORDER BY v.name, j.starts", day(a.date)).map((j) => ({ ...j, starts: hhmm(j.starts) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Valet Curb is running: http://localhost:${await build().listen()}`)
