// Cobblestone Tours: the old town, told by someone who lives in it. Dated walks
// with twelve places, a guide on each, tickets with a code checked at the
// fountain, cancellation by the guide when too few book, and honest reviews.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS walks(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, length TEXT NOT NULL, price INTEGER NOT NULL, child INTEGER NOT NULL, days TEXT NOT NULL, time TEXT NOT NULL, private INTEGER NOT NULL DEFAULT 0, blurb TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outings(walk TEXT NOT NULL REFERENCES walks(id), date TEXT NOT NULL, guide TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'on', PRIMARY KEY(walk, date));
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, walk TEXT NOT NULL REFERENCES walks(id), date TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, adults INTEGER NOT NULL, children INTEGER NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', stars INTEGER, review TEXT NOT NULL DEFAULT '', shown INTEGER NOT NULL DEFAULT 1);
`
const WALKS = [['Harbour stories', 'Ninety minutes', 1400, 700, '2,4,6', '11:00', 0, 'Smugglers, salt and the customs man who looked away.'], ['Ghost lanterns', 'Evening', 1600, 800, '5,6', '20:00', 0, 'By lantern through the closes after dark.'], ['Food alleys', 'Half day', 4800, 3200, '3,6', '10:30', 0, 'Five stops, five tastes, one very good pie.'], ['Architecture walk', 'Ninety minutes', 1500, 700, '0,3', '14:00', 0, 'Look up: six centuries of rooflines.'], ['Family trail', 'Ninety minutes', 1200, 600, '0,6', '10:00', 0, 'Clues, a map and a stamp at the end.'], ['Brewery route', 'Half day', 5200, 2600, '5', '15:00', 0, 'Three cellars and the river between them.'], ['Private tour', 'Half day', 8500, 4000, '1,2,3,4', '10:00', 1, 'Your group, your pace, your questions.'], ['Sunrise photo walk', 'Ninety minutes', 2200, 1100, '0', '06:30', 0, 'Empty streets and the first light on stone.']]
const PLACES = 12
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cobblestone-tours', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3322), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { company: 'Cobblestone Tours', currency: 'GBP', meet: 'The fountain in Market Square' }); if (!get('SELECT 1 FROM walks LIMIT 1')) for (const w of WALKS) run('INSERT INTO walks VALUES(?,?,?,?,?,?,?,?,?)', id(), ...w) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'meet'] })
  const today = () => isoDay(now())
  const walk = (wid) => { const w = get('SELECT * FROM walks WHERE id=?', String(wid)); must(w, 'Walk not found', 404); return w }
  const taken = (wid, date) => get("SELECT COALESCE(SUM(adults+children),0) n FROM tickets WHERE walk=? AND date=? AND state IN ('booked','seen')", wid, date).n
  const outing = (wid, date) => get('SELECT * FROM outings WHERE walk=? AND date=?', wid, date)
  const upcoming = (w, span = 28) => { const out = []; for (let i = 1; i <= span; i++) { const d = addDays(today(), i); if (!w.days.split(',').includes(String(new Date(d + 'T12:00:00').getDay()))) continue; if (outing(w.id, d)?.state === 'off') continue; const t = taken(w.id, d); out.push({ date: d, left: w.private ? (t ? 0 : PLACES) : PLACES - t }) } return out }
  const rating = (wid) => { const r = get('SELECT AVG(stars) a, COUNT(*) n FROM tickets WHERE walk=? AND stars IS NOT NULL AND shown=1', wid); return { stars: r.n ? Math.round(r.a * 10) / 10 : null, count: r.n } }
  const code = () => { const A = 'BCDFGHJKLMNPRSTVWXZ23456789'; let c; do { c = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join('') } while (get('SELECT 1 FROM tickets WHERE code=?', c)); return c }
  const book = (b) => tx(() => {
    const w = walk(b.walk), date = day(b.date), slot = upcoming(w, 90).find((s) => s.date === date); must(slot, 'No walk that day', 404)
    const adults = int(b.adults, 'Adults', 1, PLACES), children = int(b.children || 0, 'Children', 0, PLACES)
    must(adults + children <= slot.left, slot.left ? `Only ${slot.left} places left` : 'That walk is full', 409)
    // A private tour is one price for the group.
    const total = w.private ? w.price : adults * w.price + children * w.child
    const token = id() + id(), mark = code(), mail = email(b.email)
    run('INSERT INTO tickets(id,token,code,walk,date,name,email,adults,children,total) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, mark, w.id, date, str(b.name, 'Your name', 80), mail, adults, children, total)
    notify(mail, `${w.name}, ${date} at ${w.time}`, `Your code is ${mark}. Meet at ${setting('meet')}.`)
    emit('ticket.booked', { walk: w.name, date })
    return { token }
  })
  const cancelOuting = (b, user) => tx(() => { const w = walk(b.walk), date = day(b.date); must(date >= today(), 'That has been and gone', 409); run("INSERT INTO outings VALUES(?,?,'','off') ON CONFLICT(walk,date) DO UPDATE SET state='off'", w.id, date); for (const t of all("SELECT * FROM tickets WHERE walk=? AND date=? AND state='booked'", w.id, date)) { run("UPDATE tickets SET state='called off' WHERE id=?", t.id); notify(t.email, `${w.name} on ${date} is called off`, `${text(b.why, 200) || 'We are sorry.'} Anything paid is returned.`) } audit(user.name, `called off ${w.name} ${date}`) })
  const own = (token) => { const t = get('SELECT * FROM tickets WHERE token=?', token); must(t, 'Not found', 404); return t }
  const theirs = (t) => { const w = walk(t.walk); return { company: setting('company'), currency: setting('currency'), meet: setting('meet'), today: today(), walk: w.name, time: w.time, date: t.date, code: t.code, adults: t.adults, children: t.children, total: t.total, state: t.state, guide: outing(w.id, t.date)?.guide ?? '', stars: t.stars, review: t.review } }

  route('GET', '/api/public/walks', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), meet: setting('meet'), walks: all('SELECT * FROM walks ORDER BY rowid').map((w) => ({ ...w, dates: upcoming(w), ...rating(w.id), reviews: all('SELECT stars, review FROM tickets WHERE walk=? AND stars IS NOT NULL AND shown=1 AND review<>\'\' ORDER BY rowid DESC LIMIT 3', w.id) })) }))
  route('POST', '/api/public/tickets', 'anyone', ({ body, req }) => { limit('t:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/ticket/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/ticket/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const t = own(params.token); if (body.what === 'cancel') { must(t.state === 'booked' && t.date > addDays(today(), 1), 'Too late to cancel online', 409); run("UPDATE tickets SET state='cancelled' WHERE id=?", t.id) } else { must(body.what === 'review' && t.state === 'seen', 'You can review a walk you have been on', 409); run('UPDATE tickets SET stars=?, review=? WHERE id=?', int(body.stars, 'Stars', 1, 5), text(body.review, 500), t.id) } return theirs(own(params.token)) })
  route('GET', '/api/guides', 'staff', () => ({ today: today(), currency: setting('currency'), outings: all('SELECT * FROM walks ORDER BY time').flatMap((w) => [today(), ...upcoming(w, 14).map((s) => s.date)].map((date) => ({ walk: w.id, name: w.name, time: w.time, date, guide: outing(w.id, date)?.guide ?? '', off: outing(w.id, date)?.state === 'off', tickets: all("SELECT id, code, name, adults, children, total, state FROM tickets WHERE walk=? AND date=? AND state IN ('booked','seen') ORDER BY name", w.id, date) }))).filter((o) => o.tickets.length).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), reviews: all('SELECT t.id, t.stars, t.review, t.shown, w.name walk FROM tickets t JOIN walks w ON w.id=t.walk WHERE t.stars IS NOT NULL ORDER BY t.rowid DESC LIMIT 50'), walks: all('SELECT * FROM walks ORDER BY rowid') }))
  route('POST', '/api/checkin', 'staff', ({ body, user }) => { const t = get('SELECT * FROM tickets WHERE code=?', String(body.code ?? '').trim().toUpperCase()); must(t, 'No ticket with that code', 404); must(t.date === today(), `That ticket is for ${t.date}`, 409); must(t.state === 'booked', `Ticket is ${t.state}`, 409); run("UPDATE tickets SET state='seen' WHERE id=?", t.id); audit(user.name, `checked in ${t.code}`); return { name: t.name, people: t.adults + t.children } })
  route('POST', '/api/outings/guide', 'staff', ({ body, user }) => { const w = walk(body.walk); run("INSERT INTO outings VALUES(?,?,?,'on') ON CONFLICT(walk,date) DO UPDATE SET guide=excluded.guide", w.id, day(body.date), user.name) })
  route('POST', '/api/outings/cancel', 'owner', ({ body, user }) => cancelOuting(body, user))
  // Reviews can be hidden for abuse, and the page says how many are shown, not edited.
  route('POST', '/api/reviews/:id', 'owner', ({ params, user }) => { must(run('UPDATE tickets SET shown=1-shown WHERE id=? AND stars IS NOT NULL', params.id).changes, 'Not found', 404); audit(user.name, 'changed review visibility') })
  route('POST', '/api/walks/:id', 'owner', ({ params, body }) => { walk(params.id); run('UPDATE walks SET price=?, child=?, blurb=? WHERE id=?', int(body.price, 'Price', 0, 1e7), int(body.child, 'Child price', 0, 1e7), str(body.blurb, 'Description', 300), params.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'walk_places', description: 'Upcoming walks with places left', inputSchema: object({}), run: () => all('SELECT * FROM walks').map((w) => ({ walk: w.name, time: w.time, dates: upcoming(w, 14) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cobblestone Tours is running: http://localhost:${await build().listen()}`)
