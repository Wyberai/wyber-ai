// Little Acorns Nursery: muddy knees and calm afternoons. Places per room per
// weekday so no room is ever over its limit, a waiting list that shows when a
// space opens, visits, offers with monthly fees, and daily notes home.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, min_months INTEGER NOT NULL, max_months INTEGER NOT NULL, places INTEGER NOT NULL, per_day INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, born TEXT NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, days TEXT NOT NULL, start TEXT NOT NULL, room TEXT REFERENCES rooms(id), state TEXT NOT NULL DEFAULT 'waiting', visit TEXT, care TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS diary(id TEXT PRIMARY KEY, child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, date TEXT NOT NULL, ate TEXT NOT NULL, slept TEXT NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, UNIQUE(child, date));
`
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const ROOMS = [['Seedlings', 3, 23, 9, 7200], ['Saplings', 24, 35, 12, 6400], ['Oaks preschool', 36, 60, 24, 5600]]
export const months = (born, on) => { const [y1, m1, d1] = born.split('-').map(Number), [y2, m2, d2] = on.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0) }
// A year of 51 weeks spread over twelve months; a second child gets a tenth off.
export const monthly = (perDay, days, sibling) => Math.round((perDay * days * 51 * (sibling ? 0.9 : 1)) / 12)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'little-acorns-nursery', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3307), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { nursery: 'Little Acorns Nursery', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM rooms LIMIT 1')) for (const r of ROOMS) run('INSERT INTO rooms VALUES(?,?,?,?,?,?)', id(), ...r) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['nursery', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const rooms = () => all('SELECT * FROM rooms ORDER BY min_months')
  const roomFor = (born, on) => rooms().find((r) => { const m = months(born, on); return m >= r.min_months && m <= r.max_months })
  const used = (rid, weekday, except = '') => all("SELECT days FROM children WHERE room=? AND state IN ('offered','enrolled') AND id<>?", rid, except).filter((c) => c.days.split(',').includes(weekday)).length
  const vacancies = () => rooms().map((r) => ({ ...r, free: WEEK.map((w) => ({ day: w, n: r.places - used(r.id, w) })) }))
  const view = (c) => { const { token, ...rest } = c; const room = c.room ? get('SELECT * FROM rooms WHERE id=?', c.room) : roomFor(c.born, c.start > today() ? c.start : today()); const days = c.days.split(','); return { ...rest, days, room_name: room?.name ?? 'no room for this age', age: months(c.born, today()), fits: c.state === 'waiting' && !!room && days.every((w) => room.places - used(room.id, w, c.id) > 0) } }
  const child = (cid) => { const c = get('SELECT * FROM children WHERE id=?', String(cid)); must(c, 'Child not found', 404); return c }
  const visitSlots = () => { const out = []; for (let i = 2; out.length < 8 && i < 30; i++) { const d = addDays(today(), i); if ([2, 4].includes(new Date(d + 'T12:00:00').getDay()) && !get('SELECT 1 FROM children WHERE visit=?', d)) out.push(d) } return out }
  const join_ = (b) => tx(() => {
    const born = day(b.born), start = day(b.start); must(born <= today(), 'Date of birth is in the future'); must(start >= today(), 'Start today or later')
    must(roomFor(born, start), 'We care for children from three months to five years')
    const days = Array.isArray(b.days) ? WEEK.filter((w) => b.days.includes(w)) : []; must(days.length, 'Choose at least one day')
    if (b.visit) must(visitSlots().includes(b.visit), 'That visit day has gone', 409)
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO children(id,token,name,born,parent,email,days,start,visit,care,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Child’s name', 60), born, str(b.parent, 'Your name', 60), mail, days.join(','), start, b.visit || null, text(b.care, 500), now().getTime())
    notify(mail, 'We have your details', b.visit ? `See you on ${b.visit}.` : 'We will be in touch about a visit.')
    emit('child.registered', { start })
    return { token }
  })
  // An offer only goes out if every requested day has a space.
  const staff = (cid, b, user) => tx(() => {
    const c = child(cid)
    if (b.what === 'offer') { must(c.state === 'waiting', 'Not on the waiting list', 409); const room = roomFor(c.born, c.start); must(room, 'No room for this age'); for (const w of c.days.split(',')) must(used(room.id, w) < room.places, `${room.name} is full on ${w}`, 409); run("UPDATE children SET state='offered', room=? WHERE id=?", room.id, c.id); notify(c.email, 'A place for ' + c.name, 'Open your page to accept it within a week.') }
    else if (b.what === 'note') { must(c.state === 'enrolled', 'Not enrolled', 409); run('INSERT INTO diary VALUES(?,?,?,?,?,?,?) ON CONFLICT(child,date) DO UPDATE SET ate=excluded.ate, slept=excluded.slept, note=excluded.note, who=excluded.who', id(), c.id, today(), text(b.ate, 200), text(b.slept, 100), str(b.note, 'Note', 500), user.name) }
    else if (b.what === 'move') { const room = get('SELECT * FROM rooms WHERE id=?', String(b.room)); must(room && c.state === 'enrolled', 'Cannot move', 409); for (const w of c.days.split(',')) must(used(room.id, w, c.id) < room.places, `${room.name} is full on ${w}`, 409); run('UPDATE children SET room=? WHERE id=?', room.id, c.id) }
    else { must(b.what === 'leave', 'Unknown action'); run("UPDATE children SET state='left', room=NULL WHERE id=?", c.id) }
    audit(user.name, `${b.what} ${c.name}`)
  })
  const sibling = (c) => !!get("SELECT 1 FROM children WHERE email=? AND id<>? AND state='enrolled' AND created<=?", c.email, c.id, c.created)
  const own = (token) => { const c = get('SELECT * FROM children WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => { const room = c.room ? get('SELECT * FROM rooms WHERE id=?', c.room) : roomFor(c.born, c.start); return { nursery: setting('nursery'), phone: setting('phone'), currency: setting('currency'), name: c.name, state: c.state, days: c.days.split(','), start: c.start, visit: c.visit, room: room?.name, monthly: room ? monthly(room.per_day, c.days.split(',').length, sibling(c)) : null, diary: all('SELECT date, ate, slept, note, who FROM diary WHERE child=? ORDER BY date DESC LIMIT 14', c.id) } }

  route('GET', '/api/public/nursery', 'anyone', () => ({ nursery: setting('nursery'), currency: setting('currency'), phone: setting('phone'), today: today(), visits: visitSlots(), rooms: vacancies().map((r) => ({ name: r.name, from: r.min_months, to: r.max_months, per_day: r.per_day, days: r.free.map((f) => ({ day: f.day, space: f.n > 2 ? 'space' : f.n > 0 ? 'few' : 'full' })) })) }))
  route('POST', '/api/public/children', 'anyone', ({ body, req }) => { limit('reg:' + req.socket.remoteAddress, 8); return join_(body) })
  route('GET', '/api/public/child/:token', 'anyone', ({ params, req }) => { limit('c:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/child/:token', 'anyone', ({ params, body, req }) => { limit('cw:' + req.socket.remoteAddress, 10); const c = own(params.token); must(c.state === 'offered', 'There is no offer to answer', 409); if (body.accept) run("UPDATE children SET state='enrolled' WHERE id=?", c.id); else run("UPDATE children SET state='declined', room=NULL WHERE id=?", c.id); emit(body.accept ? 'place.accepted' : 'place.declined', {}); return theirs(own(params.token)) })
  route('GET', '/api/nursery', 'staff', () => ({ today: today(), rooms: vacancies(), children: all("SELECT * FROM children WHERE state NOT IN ('left','declined') ORDER BY created").map(view) }))
  route('POST', '/api/children/:id', 'staff', ({ params, body, user }) => staff(params.id, body, user))
  route('POST', '/api/rooms/:id', 'owner', ({ params, body }) => { const r = get('SELECT * FROM rooms WHERE id=?', params.id); must(r, 'Not found', 404); const places = int(body.places, 'Places', 0, 60); must(places >= Math.max(...WEEK.map((w) => used(r.id, w))), 'More children are already placed', 409); run('UPDATE rooms SET places=?, per_day=? WHERE id=?', places, int(body.per_day, 'Day fee', 0, 1e6), r.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'nursery_places', description: 'Free places per room per weekday and how many are waiting. No child details.', inputSchema: object({}), run: () => ({ rooms: vacancies().map((r) => ({ room: r.name, free: Object.fromEntries(r.free.map((f) => [f.day, f.n])) })), waiting: get("SELECT COUNT(*) n FROM children WHERE state='waiting'").n }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Little Acorns Nursery is running: http://localhost:${await build().listen()}`)
