// Thornbury Weddings: a barn, a lawn and one couple a weekend. A date is taken
// once, held for two weeks while the couple decides, paid in three parts, and the
// day itself is planned together as a timed run sheet.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS packages(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, season TEXT NOT NULL, price INTEGER NOT NULL, guests INTEGER NOT NULL, note TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS weddings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, package TEXT NOT NULL REFERENCES packages(id), weekend TEXT NOT NULL, date TEXT NOT NULL, couple TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, guests INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL, held_until TEXT, visit TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, wedding TEXT NOT NULL REFERENCES weddings(id) ON DELETE CASCADE, label TEXT NOT NULL, amount INTEGER NOT NULL, due TEXT NOT NULL, paid TEXT);
CREATE TABLE IF NOT EXISTS plan(id TEXT PRIMARY KEY, wedding TEXT NOT NULL REFERENCES weddings(id) ON DELETE CASCADE, at TEXT NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL, by_ TEXT NOT NULL);
`
const PACKAGES = [['Full weekend', 'Summer', 780000, 140, 'Friday noon to Sunday noon.'], ['One day', 'Summer', 520000, 120, 'Barn and lawn, nine to midnight.'], ['Midweek', 'Midweek', 320000, 90, 'Tuesday to Thursday, May to September.'], ['Winter candlelight', 'Winter', 390000, 100, 'Stove lit, November to March.'], ['Elopement', 'Midweek', 180000, 12, 'Just you, witnesses and lunch.'], ['Marquee lawn', 'Summer', 980000, 220, 'Full weekend with the lawn marquee.'], ['Rehearsal supper', 'Summer', 210000, 40, 'The evening before, in the granary.'], ['Morning after brunch', 'Summer', 190000, 60, 'Coffee, eggs and leftovers.']]
const wd = (d) => new Date(d + 'T12:00:00').getDay()
// Weekends run Friday to Sunday and belong to one couple; midweek days to theirs.
export const weekendOf = (date) => (wd(date) === 0 ? addDays(date, -2) : wd(date) >= 5 ? addDays(date, 5 - wd(date)) : date)
export const fits = (season, date) => { const m = Number(date.slice(5, 7)), weekday = wd(date); if (season === 'Midweek') return weekday >= 2 && weekday <= 4 && m >= 5 && m <= 9; if (weekday !== 0 && weekday < 5) return false; return season === 'Winter' ? m >= 11 || m <= 3 : m >= 4 && m <= 10 }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'thornbury-weddings', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3312), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { venue: 'Thornbury Weddings', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM packages LIMIT 1')) for (const p of PACKAGES) run('INSERT INTO packages VALUES(?,?,?,?,?,?)', id(), ...p) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['venue', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const lapse = () => run("UPDATE weddings SET state='lapsed' WHERE state='held' AND held_until<?", today())
  const taken = (weekend) => { lapse(); return !!get("SELECT 1 FROM weddings WHERE weekend=? AND state IN ('held','booked')", weekend) }
  const open = (pid) => { const p = get('SELECT * FROM packages WHERE id=?', String(pid)); must(p, 'Choose a package', 404); const out = []; for (let i = 21; out.length < 24 && i < 800; i++) { const d = addDays(today(), i); if (fits(p.season, d) && !(p.season !== 'Midweek' && wd(d) !== 6) && !taken(weekendOf(d))) out.push(d) } return out }
  const hold = (b) => tx(() => {
    const p = get('SELECT * FROM packages WHERE id=?', String(b.package)); must(p, 'Choose a package', 404)
    const date = day(b.date); must(date > addDays(today(), 14), 'We need at least two weeks'); must(fits(p.season, date), `${p.name} does not run on that date`)
    must(!taken(weekendOf(date)), 'That date has been taken', 409)
    const guests = int(b.guests, 'Guests', 2, p.guests), token = id() + id(), mail = email(b.email)
    run('INSERT INTO weddings VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, p.id, weekendOf(date), date, str(b.couple, 'Your names', 100), mail, str(b.phone, 'Phone', 30), guests, p.price, 'held', addDays(today(), 14), null, now().getTime())
    notify(mail, `${date} is held for you`, 'It is yours for two weeks. Come and walk the grounds.')
    emit('date.held', { date, package: p.name })
    return { token }
  })
  const wedding = (wid) => { lapse(); const w = get('SELECT * FROM weddings WHERE id=?', String(wid)); must(w, 'Not found', 404); return w }
  // A quarter to book, half six months out, the rest four weeks before.
  const confirm = (w) => {
    must(w.state === 'held', `This is ${w.state}`, 409)
    const deposit = Math.round(w.price / 4), middle = Math.round(w.price / 2)
    const cap = (d) => (d < today() ? today() : d)
    for (const [label, amount, due] of [['Deposit', deposit, today()], ['Second payment', middle, cap(addDays(w.date, -182))], ['Balance', w.price - deposit - middle, cap(addDays(w.date, -28))]]) run('INSERT INTO payments VALUES(?,?,?,?,?,NULL)', id(), w.id, label, amount, due)
    for (const [at, what, who] of [['12:00', 'Suppliers arrive', 'Venue'], ['14:00', 'Ceremony', 'Couple'], ['17:00', 'Meal', 'Caterer'], ['23:45', 'Carriages', 'Venue']]) run('INSERT INTO plan VALUES(?,?,?,?,?,?)', id(), w.id, at, what, who, 'Venue')
    run("UPDATE weddings SET state='booked', held_until=NULL WHERE id=?", w.id)
    notify(w.email, 'It is booked', 'Your payment dates and the run sheet are on your page.')
  }
  const entry = (w, b, who) => { must(w.state === 'booked', 'Book the date first', 409); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(b.at), 'Time as 14:00'); run('INSERT INTO plan VALUES(?,?,?,?,?,?)', id(), w.id, b.at, str(b.what, 'What happens', 120), text(b.who, 60), who) }
  const file = (w) => ({ package: get('SELECT name FROM packages WHERE id=?', w.package).name, couple: w.couple, date: w.date, guests: w.guests, price: w.price, state: w.state, held_until: w.held_until, visit: w.visit, payments: all('SELECT * FROM payments WHERE wedding=? ORDER BY due, rowid', w.id), plan: all('SELECT * FROM plan WHERE wedding=? ORDER BY at, rowid', w.id) })
  const own = (token) => { lapse(); const w = get('SELECT * FROM weddings WHERE token=?', token); must(w, 'Not found', 404); return w }
  const theirs = (w) => ({ venue: setting('venue'), phone: setting('phone'), currency: setting('currency'), today: today(), ...file(w) })

  route('GET', '/api/public/venue', 'anyone', () => ({ venue: setting('venue'), currency: setting('currency'), phone: setting('phone'), packages: all('SELECT * FROM packages ORDER BY rowid') }))
  route('GET', '/api/public/dates', 'anyone', ({ query, req }) => { limit('d:' + req.socket.remoteAddress, 120); return { dates: open(query.package) } })
  route('POST', '/api/public/weddings', 'anyone', ({ body, req }) => { limit('w:' + req.socket.remoteAddress, 8); return hold(body) })
  route('GET', '/api/public/wedding/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/wedding/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); const w = own(params.token); tx(() => { if (body.what === 'visit') { must(w.state === 'held' || w.state === 'booked', 'No longer held', 409); const d = day(body.date); must(d > today() && d < w.date, 'Pick a day before the wedding'); run('UPDATE weddings SET visit=? WHERE id=?', d, w.id) } else if (body.what === 'plan') entry(w, body, 'Couple'); else { must(body.what === 'remove', 'Unknown action'); must(run("DELETE FROM plan WHERE id=? AND wedding=? AND by_='Couple'", String(body.entry), w.id).changes, 'Only your own lines can be removed', 403) } }); return theirs(own(params.token)) })
  route('GET', '/api/book', 'staff', () => { lapse(); return { today: today(), currency: setting('currency'), weddings: all("SELECT * FROM weddings WHERE state IN ('held','booked') AND date>=? ORDER BY date", today()).map((w) => ({ id: w.id, email: w.email, phone: w.phone, ...file(w) })) } })
  route('POST', '/api/weddings/:id/confirm', 'owner', ({ params, user }) => tx(() => { const w = wedding(params.id); confirm(w); audit(user.name, `booked ${w.couple}`) }))
  route('POST', '/api/weddings/:id/release', 'owner', ({ params, user }) => { const w = wedding(params.id); run("UPDATE weddings SET state='released' WHERE id=?", w.id); audit(user.name, `released ${w.date}`) })
  route('POST', '/api/weddings/:id/plan', 'staff', ({ params, body }) => entry(wedding(params.id), body, 'Venue'))
  route('POST', '/api/payments/:id', 'owner', ({ params, user }) => { const p = get('SELECT * FROM payments WHERE id=?', params.id); must(p, 'Not found', 404); run('UPDATE payments SET paid=? WHERE id=?', p.paid ? null : today(), p.id); audit(user.name, `${p.paid ? 'unmarked' : 'received'} ${p.label}`) })
  route('POST', '/api/packages/:id', 'owner', ({ params, body }) => { must(run('UPDATE packages SET price=?, guests=?, note=? WHERE id=?', int(body.price, 'Price', 0, 1e9), int(body.guests, 'Guests', 2, 1000), str(body.note, 'Note', 200), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'venue_calendar', description: 'Held and booked dates and payments that are overdue. No contact details.', inputSchema: object({}), run: () => { lapse(); return { dates: all("SELECT date, state, guests FROM weddings WHERE state IN ('held','booked') AND date>=? ORDER BY date", today()), overdue: all('SELECT w.date, p.label, p.amount FROM payments p JOIN weddings w ON w.id=p.wedding WHERE p.paid IS NULL AND p.due<? ORDER BY p.due', today()).map((x) => ({ ...x, amount: x.amount / 100 })) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Thornbury Weddings is running: http://localhost:${await build().listen()}`)
