// Bramblewood Dog Stay: no kennels, just a house with a big garden. Four dogs at
// most on any night, nobody stays without meeting first, vaccinations checked
// against the last night of the stay, and a note home every day.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS dogs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, size TEXT NOT NULL, owner TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, food TEXT NOT NULL, vet TEXT NOT NULL, vaccinated TEXT, meet TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'meet');
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, dog TEXT NOT NULL REFERENCES dogs(id) ON DELETE CASCADE, kind TEXT NOT NULL, arrive TEXT NOT NULL, leave_ TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS diary(stay TEXT NOT NULL REFERENCES stays(id) ON DELETE CASCADE, date TEXT NOT NULL, ate INTEGER NOT NULL, note TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '', PRIMARY KEY(stay, date));
`
export const SIZES = ['Small', 'Medium', 'Large']
const MOST = 4
export const nights = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'bramblewood-dog-stay', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3321), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, maxBody: 600_000, seed: ({ run }) => defaults(run, { house: 'Bramblewood Dog Stay', currency: 'GBP', phone: '01234 000000', night: '3800', daycare: '2800' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['house', 'currency', 'phone', 'night', 'daycare'] })
  const today = () => isoDay(now())
  // Day care occupies the date itself; a stay occupies each night until leaving.
  const days = (s) => { const out = []; const end = s.kind === 'day' ? addDays(s.arrive, 1) : s.leave_; for (let d = s.arrive; d < end; d = addDays(d, 1)) out.push(d); return out }
  const load = (date, except = '') => all("SELECT arrive, leave_, kind FROM stays WHERE state IN ('booked','done') AND id<>?", except).filter((s) => days(s).includes(date)).length
  const price = (b) => (b.kind === 'day' ? Number(setting('daycare')) : Number(setting('night')) * nights(b.arrive, b.leave_))
  const dog = (did) => { const d = get('SELECT * FROM dogs WHERE id=?', String(did)); must(d, 'Dog not found', 404); return d }
  const meets = () => { const out = []; for (let i = 2; out.length < 10 && i < 40; i++) { const d = addDays(today(), i); if (!get('SELECT 1 FROM dogs WHERE meet=?', d)) out.push(d) } return out }
  const register = (b) => tx(() => { must(SIZES.includes(b.size), 'What size?'); must(meets().includes(b.meet), 'That day has gone', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO dogs(id,token,name,size,owner,email,phone,food,vet,meet) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.dog, 'Dog’s name', 40), b.size, str(b.owner, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.food, 'Food and routine', 600), str(b.vet, 'Your vet', 200), b.meet); notify(mail, `Come and meet us on ${b.meet}`, 'Bring the dog and their vaccination card.'); emit('meet.booked', { date: b.meet }); return { token } })
  const range = (b) => { const kind = b.kind === 'day' ? 'day' : 'stay', arrive = day(b.arrive), leave_ = kind === 'day' ? arrive : day(b.leave); must(arrive > today(), 'From tomorrow'); must(kind === 'day' || (leave_ > arrive && nights(arrive, leave_) <= 28), 'Between one and 28 nights'); return { kind, arrive, leave_ } }
  const fits = (s, except) => days(s).every((d) => load(d, except) < MOST)
  const ask = (d, b) => tx(() => { must(d.state === 'welcome', 'We need to meet first', 409); const s = range(b); const last = s.kind === 'day' ? s.arrive : s.leave_; must(d.vaccinated && d.vaccinated >= last, 'Vaccinations would run out during that stay', 409); must(!all("SELECT * FROM stays WHERE dog=? AND state IN ('asked','booked')", d.id).some((o) => days(o).some((x) => days(s).includes(x))), 'Those dates are already asked for', 409); must(fits(s), 'The house is full then', 409); run('INSERT INTO stays(id,dog,kind,arrive,leave_,price) VALUES(?,?,?,?,?,?)', id(), d.id, s.kind, s.arrive, s.leave_, price(s)); emit('stay.asked', { arrive: s.arrive }) })
  const stay = (sid) => { const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Stay not found', 404); return s }
  const move = (sid, b, user) => tx(() => { const s = stay(sid), d = dog(s.dog); if (b.what === 'confirm') { must(s.state === 'asked', 'Already answered', 409); must(fits(s, s.id), 'The house is full then', 409); run("UPDATE stays SET state='booked' WHERE id=?", s.id); notify(d.email, `${d.name} is booked in`, `From ${s.arrive}.`) } else if (b.what === 'paid') run('UPDATE stays SET paid=1-paid WHERE id=?', s.id); else if (b.what === 'home') { must(s.state === 'booked' && s.arrive <= today(), 'Not here yet', 409); run("UPDATE stays SET state='done' WHERE id=?", s.id) } else { must(b.what === 'decline' && ['asked', 'booked'].includes(s.state), 'Unknown action', 409); run("UPDATE stays SET state='declined' WHERE id=?", s.id); notify(d.email, 'About those dates', 'We cannot take that stay. Please ring us.') } audit(user.name, `${b.what} ${d.name}`) })
  const view = (s) => ({ id: s.id, kind: s.kind, arrive: s.arrive, leave: s.leave_, price: s.price, state: s.state, paid: !!s.paid, diary: all('SELECT date, ate, note, photo FROM diary WHERE stay=? ORDER BY date DESC', s.id) })
  const own = (token) => { const d = get('SELECT * FROM dogs WHERE token=?', token); must(d, 'Not found', 404); return d }
  const theirs = (d) => ({ house: setting('house'), phone: setting('phone'), currency: setting('currency'), today: today(), name: d.name, food: d.food, vet: d.vet, vaccinated: d.vaccinated, meet: d.meet, state: d.state, stays: all("SELECT * FROM stays WHERE dog=? AND state<>'cancelled' ORDER BY arrive DESC", d.id).map(view) })

  route('GET', '/api/public/house', 'anyone', () => ({ house: setting('house'), phone: setting('phone'), currency: setting('currency'), night: Number(setting('night')), daycare: Number(setting('daycare')), sizes: SIZES, meets: meets(), busy: Array.from({ length: 28 }, (_, i) => addDays(today(), i + 1)).map((d) => ({ date: d, free: Math.max(0, MOST - load(d)) })) }))
  route('POST', '/api/public/dogs', 'anyone', ({ body, req }) => { limit('d:' + req.socket.remoteAddress, 20); return register(body) })
  route('GET', '/api/public/dog/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/dog/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const d = own(params.token); if (body.what === 'ask') ask(d, body); else if (body.what === 'details') run('UPDATE dogs SET food=?, vet=? WHERE id=?', str(body.food, 'Food and routine', 600), str(body.vet, 'Your vet', 200), d.id); else { must(body.what === 'cancel', 'Unknown action'); const s = get('SELECT * FROM stays WHERE id=? AND dog=?', String(body.stay), d.id); must(s && ['asked', 'booked'].includes(s.state) && s.arrive > addDays(today(), 2), 'Within two days, please ring', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id) } return theirs(own(params.token)) })
  route('GET', '/api/home', 'staff', () => ({ today: today(), currency: setting('currency'), night: Number(setting('night')), daycare: Number(setting('daycare')), most: MOST, week: Array.from({ length: 14 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, dogs: load(d) })), stays: all("SELECT s.*, d.name, d.food, d.vet, d.phone, d.size FROM stays s JOIN dogs d ON d.id=s.dog WHERE s.state IN ('asked','booked') ORDER BY s.arrive").map((s) => ({ ...view(s), name: s.name, size: s.size, food: s.food, vet: s.vet, phone: s.phone, here: s.state === 'booked' && s.arrive <= today() })), dogs: all('SELECT id, name, size, owner, email, meet, state, vaccinated FROM dogs ORDER BY rowid DESC') }))
  route('POST', '/api/dogs/:id', 'staff', ({ params, body, user }) => { const d = dog(params.id); if (body.what === 'welcome') run("UPDATE dogs SET state='welcome', vaccinated=? WHERE id=?", day(body.vaccinated), d.id); else { must(body.what === 'no', 'Unknown action'); run("UPDATE dogs SET state='no' WHERE id=?", d.id) } audit(user.name, `${body.what} ${d.name}`) })
  route('POST', '/api/stays/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/stays/:id/note', 'staff', ({ params, body }) => { const s = stay(params.id), d = dog(s.dog); must(s.state === 'booked' && s.arrive <= today(), 'They are not here yet', 409); const photo = body.photo ?? ''; must(photo === '' || (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo) && photo.length < 500_000), 'That is not a small picture'); run('INSERT INTO diary VALUES(?,?,?,?,?) ON CONFLICT(stay,date) DO UPDATE SET ate=excluded.ate, note=excluded.note, photo=CASE WHEN excluded.photo=\'\' THEN diary.photo ELSE excluded.photo END', s.id, today(), body.ate ? 1 : 0, str(body.note, 'Note', 500), photo); notify(d.email, `${d.name} today`, 'A new note is on their page.') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'house_week', description: 'Dogs in the house each day for two weeks and requests waiting', inputSchema: object({}), run: () => ({ days: Array.from({ length: 14 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, dogs: load(d), of: MOST })), waiting: all("SELECT d.name, s.arrive, s.leave_ AS leave FROM stays s JOIN dogs d ON d.id=s.dog WHERE s.state='asked' ORDER BY s.arrive") }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Bramblewood Dog Stay is running: http://localhost:${await build().listen()}`)
