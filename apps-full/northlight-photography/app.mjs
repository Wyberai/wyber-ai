// Northlight Photography: pictures where nobody is saying cheese. Half days that
// cannot be sold twice, a written quote, then a private gallery where the client
// picks their keepers within the number they paid for.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, price INTEGER NOT NULL, picks INTEGER NOT NULL, halves INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shoots(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, session TEXT NOT NULL REFERENCES sessions_(id), date TEXT NOT NULL, half TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, place TEXT NOT NULL, about TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'enquiry', price INTEGER, picks INTEGER NOT NULL, sent TEXT, chosen TEXT);
CREATE TABLE IF NOT EXISTS frames(id TEXT PRIMARY KEY, shoot TEXT NOT NULL REFERENCES shoots(id) ON DELETE CASCADE, n INTEGER NOT NULL, data TEXT NOT NULL, fav INTEGER NOT NULL DEFAULT 0);
`
const SESSIONS = [['Family hour', 'Family', 18000, 20, 1], ['Newborn at home', 'Family', 24000, 25, 1], ['Headshots', 'Business', 14000, 3, 1], ['Team day', 'Business', 62000, 40, 2], ['Product set', 'Business', 34000, 15, 1], ['Small wedding', 'Event', 120000, 200, 2], ['Event coverage', 'Event', 75000, 100, 2], ['Property shoot', 'Business', 22000, 30, 1]]
const HALVES = ['Morning', 'Afternoon']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'northlight-photography', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3314), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, maxBody: 600_000, seed: ({ run, get }) => { defaults(run, { studio: 'Northlight Photography', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM sessions_ LIMIT 1')) for (const s of SESSIONS) run('INSERT INTO sessions_ VALUES(?,?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'phone'] })
  const today = () => isoDay(now())
  // A full-day shoot takes both halves; only an accepted booking blocks the date.
  const busy = (date, half, except = '') => !!get("SELECT 1 FROM shoots s JOIN sessions_ x ON x.id=s.session WHERE s.date=? AND s.id<>? AND s.state IN ('booked','gallery','chosen') AND (x.halves=2 OR s.half=?)", date, except, half)
  const clear = (session, date, half, except) => (session.halves === 2 ? HALVES.every((h) => !busy(date, h, except)) : !busy(date, half, except))
  const session = (sid) => { const s = get('SELECT * FROM sessions_ WHERE id=?', String(sid)); must(s, 'Choose a session', 404); return s }
  const shoot = (sid) => { const s = get('SELECT * FROM shoots WHERE id=?', String(sid)); must(s, 'Not found', 404); return s }
  const enquire = (b) => tx(() => {
    const x = session(b.session), date = day(b.date); must(date > today() && date <= addDays(today(), 540), 'Pick a date from tomorrow')
    const half = x.halves === 2 ? 'All day' : b.half; must(x.halves === 2 || HALVES.includes(half), 'Morning or afternoon?')
    must(clear(x, date, half), 'That time is already booked', 409)
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO shoots(id,token,session,date,half,name,email,place,about,picks) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, x.id, date, half, str(b.name, 'Your name', 80), mail, str(b.place, 'Where', 160), text(b.about, 800), x.picks)
    notify(mail, 'Thank you', 'I will reply with a price and a few questions.')
    emit('enquiry.received', { date, session: x.name })
    return { token }
  })
  const move = (sid, b, user) => tx(() => {
    const s = shoot(sid), x = session(s.session)
    if (b.what === 'quote') { must(['enquiry', 'quoted'].includes(s.state), 'Already agreed', 409); must(clear(x, s.date, s.half, s.id), 'That time is now booked', 409); run("UPDATE shoots SET state='quoted', price=?, picks=? WHERE id=?", int(b.price, 'Price', 0, 1e9), int(b.picks, 'Pictures included', 1, 1000), s.id); notify(s.email, 'Your quote', 'Accept it on your page to take the date.') }
    else if (b.what === 'deliver') { must(s.state === 'booked', 'Not a booked shoot', 409); must(get('SELECT COUNT(*) n FROM frames WHERE shoot=?', s.id).n, 'Add pictures first', 409); run("UPDATE shoots SET state='gallery', sent=? WHERE id=?", today(), s.id); notify(s.email, 'Your gallery is ready', `Pick your ${s.picks} favourites.`) }
    else if (b.what === 'reopen') { must(s.state === 'chosen', 'Nothing to reopen', 409); run("UPDATE shoots SET state='gallery', chosen=NULL WHERE id=?", s.id) }
    else { must(b.what === 'decline' && ['enquiry', 'quoted', 'booked'].includes(s.state), 'Cannot decline', 409); run("UPDATE shoots SET state='declined' WHERE id=?", s.id) }
    audit(user.name, `${b.what} ${s.name}`)
  })
  const own = (token) => { const s = get('SELECT * FROM shoots WHERE token=?', token); must(s, 'Not found', 404); return s }
  const frames = (s) => all('SELECT id, n, data, fav FROM frames WHERE shoot=? ORDER BY n', s.id)
  const theirs = (s) => ({ studio: setting('studio'), phone: setting('phone'), currency: setting('currency'), session: session(s.session).name, name: s.name, date: s.date, half: s.half, place: s.place, state: s.state, price: s.price, picks: s.picks, frames: ['gallery', 'chosen'].includes(s.state) ? frames(s) : [] })

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), phone: setting('phone'), currency: setting('currency'), today: today(), sessions: all('SELECT * FROM sessions_ ORDER BY rowid') }))
  route('GET', '/api/public/free', 'anyone', ({ query, req }) => { limit('f:' + req.socket.remoteAddress, 200); const x = session(query.session), date = day(query.date); return { halves: x.halves === 2 ? (clear(x, date) ? ['All day'] : []) : HALVES.filter((h) => !busy(date, h)) } })
  route('POST', '/api/public/shoots', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 8); return enquire(body) })
  route('GET', '/api/public/shoot/:token', 'anyone', ({ params, req }) => { limit('s:' + req.socket.remoteAddress, 120); return theirs(own(params.token)) })
  route('POST', '/api/public/shoot/:token', 'anyone', ({ params, body, req }) => { limit('sw:' + req.socket.remoteAddress, 300); const s = own(params.token); tx(() => {
    if (body.what === 'accept') { must(s.state === 'quoted', 'Nothing to accept', 409); must(clear(session(s.session), s.date, s.half, s.id), 'Someone booked that time first', 409); run("UPDATE shoots SET state='booked' WHERE id=?", s.id); emit('shoot.booked', { date: s.date }) }
    else if (body.what === 'fav') { must(s.state === 'gallery', 'The selection is closed', 409); const f = get('SELECT * FROM frames WHERE id=? AND shoot=?', String(body.frame), s.id); must(f, 'Not found', 404); must(f.fav || get('SELECT COUNT(*) n FROM frames WHERE shoot=? AND fav=1', s.id).n < s.picks, `You have picked all ${s.picks}. Unpick one first.`, 409); run('UPDATE frames SET fav=1-fav WHERE id=?', f.id) }
    else { must(body.what === 'done' && s.state === 'gallery', 'Unknown action', 409); must(get('SELECT COUNT(*) n FROM frames WHERE shoot=? AND fav=1', s.id).n, 'Pick at least one', 409); run("UPDATE shoots SET state='chosen', chosen=? WHERE id=?", today(), s.id); emit('selection.sent', {}) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/shoots', 'staff', () => ({ today: today(), currency: setting('currency'), shoots: all("SELECT s.*, x.name session_name, x.price list, (SELECT COUNT(*) FROM frames f WHERE f.shoot=s.id) frames, (SELECT COUNT(*) FROM frames f WHERE f.shoot=s.id AND fav=1) favs FROM shoots s JOIN sessions_ x ON x.id=s.session WHERE s.state<>'declined' ORDER BY s.date").map(({ token, ...s }) => s) }))
  route('GET', '/api/shoots/:id', 'staff', ({ params }) => { const { token, ...s } = shoot(params.id); return { ...s, link: `/?shoot=${token}`, frames: frames(s) } })
  route('POST', '/api/shoots/:id', 'owner', ({ params, body, user }) => move(params.id, body, user))
  // Proofs arrive already shrunk by the browser; only image data URLs are kept.
  route('POST', '/api/shoots/:id/frames', 'staff', ({ params, body }) => tx(() => { const s = shoot(params.id); must(s.state === 'booked', 'Add pictures to a booked shoot', 409); must(typeof body.data === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.data) && body.data.length < 500_000, 'That is not a small picture'); const n = get('SELECT COALESCE(MAX(n),0) n FROM frames WHERE shoot=?', s.id).n + 1; must(n <= 300, 'Three hundred is the limit'); run('INSERT INTO frames(id,shoot,n,data) VALUES(?,?,?,?)', id(), s.id, n, body.data) }))
  route('POST', '/api/sessions/:id', 'owner', ({ params, body }) => { must(run('UPDATE sessions_ SET price=?, picks=? WHERE id=?', int(body.price, 'Price', 0, 1e9), int(body.picks, 'Pictures', 1, 1000), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'studio_diary', description: 'Upcoming shoots, open enquiries and galleries waiting on a choice. No contact details.', inputSchema: object({}), run: () => all("SELECT s.date, s.half, s.state, x.name session FROM shoots s JOIN sessions_ x ON x.id=s.session WHERE s.state<>'declined' ORDER BY s.date") })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Northlight Photography is running: http://localhost:${await build().listen()}`)
