// Pinefall Cabins: a week where the phone gives up. Night-by-night availability
// with no double booking, summer minimum stays, a price built from the nights,
// a hold that lapses unless confirmed, and a key code shown only when it is time.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { randomInt } from 'node:crypto'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cabins(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, sleeps INTEGER NOT NULL, nightly INTEGER NOT NULL, dogs INTEGER NOT NULL, note TEXT NOT NULL, key_code TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, cabin TEXT NOT NULL REFERENCES cabins(id), arrive TEXT NOT NULL, leave_ TEXT NOT NULL, guests INTEGER NOT NULL, dog INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL, held_until INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS turnovers(cabin TEXT NOT NULL REFERENCES cabins(id), date TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY(cabin, date));
`
const STARTERS = [['The Heron', 2, 14500, 0, 'Over the water, one big window.'], ['The Larch', 4, 17500, 1, 'Deep in the trees, fenced deck.'], ['The Stoneroof', 4, 19000, 1, 'Old bothy walls, new stove.'], ['The Lookout', 2, 16500, 0, 'Top of the hill, long view.'], ['The Beekeeper', 2, 12500, 0, 'Small, warm, beside the hives.'], ['The Long Room', 6, 24500, 1, 'One table that seats everyone.'], ['The Ferry House', 6, 28000, 1, 'Where the old crossing was.'], ['The Nest', 2, 9500, 0, 'Up a ladder, under the eaves.']]
const nightsBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
// Friday and Saturday nights cost a fifth more; July and August a quarter more.
export function price(nightly, arrive, leave, dog) {
  let total = 0
  for (let d = arrive; d < leave; d = addDays(d, 1)) {
    const wd = new Date(d + 'T12:00:00').getDay()
    total += Math.round(nightly * (wd === 5 || wd === 6 ? 1.2 : 1) * ([6, 7].includes(Number(d.slice(5, 7)) - 1) ? 1.25 : 1))
  }
  return total + (dog ? 2500 : 0)
}
export const minNights = (arrive) => (['07', '08'].includes(arrive.slice(5, 7)) ? 4 : 2)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pinefall-cabins', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3303), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { site: 'Pinefall Cabins', currency: 'GBP', directions: 'Past the loch road end, first track on the left.' }); if (!get('SELECT 1 FROM cabins LIMIT 1')) for (const c of STARTERS) run('INSERT INTO cabins VALUES(?,?,?,?,?,?,?)', id(), ...c, String(randomInt(1000, 10000))) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['site', 'currency', 'directions'] })
  const today = () => isoDay(now())
  const cabins = () => all('SELECT * FROM cabins ORDER BY rowid')
  const cabin = (cid) => { const c = get('SELECT * FROM cabins WHERE id=?', String(cid)); must(c, 'Cabin not found', 404); return c }
  // An unpaid hold lapses after three days and frees the nights again.
  const lapse = () => run("UPDATE stays SET state='lapsed' WHERE state='held' AND held_until<?", now().getTime())
  const clash = (cid, arrive, leave) => { lapse(); return !!get("SELECT 1 FROM stays WHERE cabin=? AND state IN ('held','booked','blocked') AND arrive<? AND leave_>?", cid, leave, arrive) }
  const bookedNights = (cid, from, to) => { lapse(); const set = []; for (const s of all("SELECT arrive, leave_ FROM stays WHERE cabin=? AND state IN ('held','booked','blocked') AND leave_>? AND arrive<?", cid, from, to)) for (let d = s.arrive; d < s.leave_; d = addDays(d, 1)) set.push(d); return set }
  const check = (b) => {
    const c = cabin(b.cabin), arrive = day(b.arrive), leave = day(b.leave)
    must(arrive > today(), 'Arrive from tomorrow'); must(arrive <= addDays(today(), 540), 'Too far ahead')
    const nights = nightsBetween(arrive, leave)
    must(nights >= minNights(arrive), `At least ${minNights(arrive)} nights then`); must(nights <= 14, 'Two weeks at most')
    const guests = int(b.guests, 'Guests', 1, c.sleeps)
    const dog = b.dog ? 1 : 0
    must(!dog || c.dogs, `${c.name} does not take dogs`)
    return { c, arrive, leave, nights, guests, dog, total: price(c.nightly, arrive, leave, dog), free: !clash(c.id, arrive, leave) }
  }
  const hold = (b) => tx(() => {
    const q = check(b); must(q.free, 'Those nights have just been taken', 409)
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO stays VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, q.c.id, q.arrive, q.leave, q.guests, q.dog, str(b.name, 'Your name', 80), mail, q.total, 'held', now().getTime() + 3 * 86400000, now().getTime())
    notify(mail, `${q.c.name} is held for you`, 'We hold it for three days while we arrange payment.')
    emit('stay.held', { cabin: q.c.name, arrive: q.arrive, leave: q.leave })
    return { token }
  })
  const stays = (where = '', ...args) => { lapse(); return all(`SELECT s.*, c.name cabin_name FROM stays s JOIN cabins c ON c.id=s.cabin ${where} ORDER BY s.arrive`, ...args).map(({ token, leave_, ...s }) => ({ ...s, leave: leave_ })) }
  const move = (sid, b, user) => {
    lapse()
    const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Stay not found', 404)
    if (b.what === 'confirm') { must(s.state === 'held', `It is ${s.state}`, 409); run("UPDATE stays SET state='booked', held_until=NULL WHERE id=?", s.id); notify(s.email, 'Booked', `Your stay from ${s.arrive} is confirmed. The key code appears on your booking page the day before.`) }
    else { must(b.what === 'cancel', 'Unknown action'); must(['held', 'booked', 'blocked'].includes(s.state), 'Nothing to cancel', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id) }
    audit(user.name, `${b.what} stay ${s.arrive}`)
  }
  const block = (b, user) => tx(() => { const c = cabin(b.cabin), arrive = day(b.arrive), leave = day(b.leave); must(leave > arrive, 'Leaving comes after arriving'); must(!clash(c.id, arrive, leave), 'Something is booked then', 409); run('INSERT INTO stays VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), c.id, arrive, leave, 0, 0, text(b.why, 80) || 'Maintenance', '', 0, 'blocked', null, now().getTime()); audit(user.name, `blocked ${c.name}`) })
  // Cabins someone leaves today or tomorrow, with whether anyone arrives after.
  const rounds = () => [today(), addDays(today(), 1)].flatMap((date) => stays("WHERE s.state='booked' AND s.leave_=?", date).map((s) => ({ date, cabin: s.cabin, name: s.cabin_name, sameDay: !!get("SELECT 1 FROM stays WHERE cabin=? AND arrive=? AND state='booked'", s.cabin, date), done: get('SELECT who FROM turnovers WHERE cabin=? AND date=?', s.cabin, date)?.who ?? null })))

  route('GET', '/api/public/cabins', 'anyone', ({ req }) => { limit('cab:' + req.socket.remoteAddress, 120); return { site: setting('site'), currency: setting('currency'), today: today(), cabins: cabins().map(({ key_code, ...c }) => ({ ...c, taken: bookedNights(c.id, today(), addDays(today(), 42)) })) } })
  route('GET', '/api/public/quote', 'anyone', ({ query, req }) => { limit('q:' + req.socket.remoteAddress, 120); const q = check({ cabin: query.cabin, arrive: query.arrive, leave: query.leave, guests: query.guests, dog: query.dog === '1' }); return { total: q.total, nights: q.nights, free: q.free } })
  route('POST', '/api/public/stays', 'anyone', ({ body, req }) => { limit('hold:' + req.socket.remoteAddress, 10); return hold(body) })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params, req }) => { limit('s:' + req.socket.remoteAddress, 60); lapse(); const s = get('SELECT s.*, c.name cabin_name, c.key_code FROM stays s JOIN cabins c ON c.id=s.cabin WHERE s.token=?', params.token); must(s, 'Not found', 404); const near = s.state === 'booked' && today() >= addDays(s.arrive, -1) && today() <= s.leave_; return { site: setting('site'), currency: setting('currency'), cabin: s.cabin_name, arrive: s.arrive, leave: s.leave_, guests: s.guests, dog: !!s.dog, total: s.total, state: s.state, key: near ? s.key_code : null, directions: s.state === 'booked' ? setting('directions') : null } })
  route('GET', '/api/bookings', 'staff', () => ({ today: today(), currency: setting('currency'), cabins: cabins().map((c) => ({ ...c, taken: bookedNights(c.id, today(), addDays(today(), 28)) })), stays: stays("WHERE s.leave_>=? AND s.state IN ('held','booked','blocked')", today()), rounds: rounds() }))
  route('POST', '/api/stays/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/block', 'staff', ({ body, user }) => block(body, user))
  route('POST', '/api/turnovers', 'staff', ({ body, user }) => { const c = cabin(body.cabin); run('INSERT OR REPLACE INTO turnovers VALUES(?,?,?)', c.id, day(body.date), user.name) })
  route('POST', '/api/cabins/:id', 'owner', ({ params, body }) => { const c = cabin(params.id); run('UPDATE cabins SET nightly=?, note=?, key_code=? WHERE id=?', int(body.nightly, 'Nightly price', 100, 1e7), str(body.note, 'Description', 200), str(body.key_code, 'Key code', 12), c.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'cabin_availability', description: 'Which cabins are free for given arrival and leaving dates', inputSchema: object({ arrive: { type: 'string' }, leave: { type: 'string' } }, ['arrive', 'leave']), run: (a) => { const arrive = day(a.arrive), leave = day(a.leave); must(leave > arrive, 'Leaving comes after arriving'); return cabins().filter((c) => !clash(c.id, arrive, leave)).map((c) => ({ cabin: c.name, sleeps: c.sleeps, dogs: !!c.dogs, price: price(c.nightly, arrive, leave, 0) / 100 })) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pinefall Cabins is running: http://localhost:${await build().listen()}`)
