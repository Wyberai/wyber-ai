// Courtside: book a court and find a partner. Courts with opening hours, peak
// prices, fair-use limits, open games others can join, and coaching blocks.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courts(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, surface TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, level INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, court TEXT NOT NULL REFERENCES courts(id), date TEXT NOT NULL, hour INTEGER NOT NULL, player TEXT, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, spaces INTEGER NOT NULL DEFAULT 0, paid TEXT, UNIQUE(court, date, hour));
CREATE TABLE IF NOT EXISTS joins(booking TEXT NOT NULL, player TEXT NOT NULL, PRIMARY KEY(booking, player));
`
export const LEVELS = ['new to it', 'improver', 'club', 'strong']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'courtside', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3116), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { club: 'Courtside Club', currency: 'USD', open: '7', close: '22', peakFrom: '17', offPeak: '1200', peak: '2000', ahead: '14', most: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM courts').length) for (const [n, s] of [['Centre', 'clay'], ['Orchard', 'hard'], ['Pavilion', 'hard'], ['Indoor', 'carpet']]) run('INSERT INTO courts VALUES(?,?,?)', id(), n, s)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'open', 'close', 'peakFrom', 'offPeak', 'peak', 'ahead', 'most'] })
  const today = () => isoDay(now())
  const n = (k) => Number(setting(k))
  const past = (date, hour) => date < today() || (date === today() && hour <= now().getHours())
  const priceAt = (date, hour) => { const weekend = [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay()); return weekend || hour >= n('peakFrom') ? n('peak') : n('offPeak') }

  const player = (t) => { const p = get('SELECT * FROM players WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const names = (bid) => all('SELECT p.name FROM joins j JOIN players p ON p.id=j.player WHERE j.booking=?', bid).map((r) => r.name)
  const court = (c) => { const x = get('SELECT * FROM courts WHERE id=?', String(c)); must(x, 'Court not found', 404); return x }
  const slot = (date, hour) => { must(hour >= n('open') && hour < n('close'), 'The club is shut then'); must(!past(date, hour), 'That hour has gone', 409); must(date <= addDays(today(), n('ahead')), `Bookings open ${n('ahead')} days ahead`) }
  const grid = (date) => ({ date, hours: Array.from({ length: n('close') - n('open') }, (_, i) => n('open') + i), courts: all('SELECT * FROM courts ORDER BY name'), bookings: all('SELECT b.*, p.name who, p.level FROM bookings b LEFT JOIN players p ON p.id=b.player WHERE b.date=?', date) })

  const join_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM players WHERE email=?', to), 'You already have a link: check your email', 409); const token = id() + id(); run('INSERT INTO players VALUES(?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, int(b.level, 'Level', 0, 3)); notify(to, `Welcome to ${setting('club')}`, `/?me=${token}`); return { token } }
  // Fair use: a player holds at most a few future court hours at once.
  const mine = (pid) => all("SELECT b.*, c.name court_name FROM bookings b JOIN courts c ON c.id=b.court WHERE b.player=? AND b.date>=? ORDER BY b.date, b.hour", pid, today()).filter((b) => !past(b.date, b.hour))
  const book = (p, b) => tx(() => { const c = court(b.court), date = day(b.date), hour = int(b.hour, 'Hour', 0, 23); slot(date, hour); must(mine(p.id).length < n('most'), `You already have ${n('most')} courts booked`, 409); must(!get('SELECT 1 FROM bookings WHERE court=? AND date=? AND hour=?', c.id, date, hour), 'Someone just took that court', 409); const spaces = int(b.spaces ?? 0, 'Players wanted', 0, 3); run("INSERT INTO bookings(id,court,date,hour,player,kind,price,spaces) VALUES(?,?,?,?,?,'play',?,?)", id(), c.id, date, hour, p.id, priceAt(date, hour), spaces); notify(p.email, `${c.name}, ${date} ${hour}:00`, `/?me=${p.token}`); emit('court.booked', { court: c.name, date, hour }) })
  const joinGame = (p, bid) => tx(() => { const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b && b.spaces > 0, 'That game is not looking for players', 409); must(!past(b.date, b.hour), 'It has started', 409); must(b.player !== p.id && !get('SELECT 1 FROM joins WHERE booking=? AND player=?', b.id, p.id), 'You are already in it', 409); must(names(b.id).length < b.spaces, 'That game is full', 409); run('INSERT INTO joins VALUES(?,?)', b.id, p.id); const host = get('SELECT * FROM players WHERE id=?', b.player); notify(host.email, `${p.name} is joining you`, `${b.date} ${b.hour}:00, ${p.email}`); notify(p.email, `You are playing with ${host.name}`, `${b.date} ${b.hour}:00, ${host.email}`) })
  const release = (b) => { run('DELETE FROM joins WHERE booking=?', b.id); run('DELETE FROM bookings WHERE id=?', b.id) }
  const cancel = (p, bid) => tx(() => { const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b, 'Booking not found', 404); if (b.player !== p.id) { const r = run('DELETE FROM joins WHERE booking=? AND player=?', b.id, p.id); must(r.changes, 'Not your game', 404); return } must(!past(b.date, b.hour), 'It has started', 409); for (const j of all('SELECT p.email FROM joins j JOIN players p ON p.id=j.player WHERE j.booking=?', b.id)) notify(j.email, `Game off: ${b.date} ${b.hour}:00`, ''); release(b) })
  // Staff block courts for coaching or repairs over several weeks; taken hours are reported, not overwritten.
  const block = (b, user) => tx(() => { const c = court(b.court), date = day(b.date), hour = int(b.hour, 'Hour', 0, 23), weeks = int(b.weeks ?? 1, 'Weeks', 1, 26), note = str(b.note, 'What for', 80); must(hour >= n('open') && hour < n('close'), 'The club is shut then'); must(date >= today(), 'That day has gone'); let made = 0; const clashes = []; for (let i = 0; i < weeks; i++) { const d = addDays(date, 7 * i); if (get('SELECT 1 FROM bookings WHERE court=? AND date=? AND hour=?', c.id, d, hour)) clashes.push(d); else { run("INSERT INTO bookings(id,court,date,hour,kind,note,price) VALUES(?,?,?,?,'block',?,0)", id(), c.id, d, hour, note); made++ } } audit(user.name, `blocked ${c.name} ${made} time(s): ${note}`); return { made, clashes } })
  const usage = () => all("SELECT c.name, COUNT(b.id) value, SUM(CASE WHEN b.paid IS NOT NULL THEN b.price ELSE 0 END) takings FROM courts c LEFT JOIN bookings b ON b.court=c.id AND b.date>=? AND b.date<=? GROUP BY c.name", addDays(today(), -30), today())

  route('GET', '/api/club', 'staff', ({ query }) => ({ today: today(), currency: setting('currency'), ...grid(query.date ? day(query.date) : today()) }))
  route('GET', '/api/usage', 'owner', () => ({ courts: usage(), players: get('SELECT COUNT(*) n FROM players').n }))
  route('POST', '/api/block', 'staff', ({ body, user }) => block(body, user))
  route('POST', '/api/bookings/:id/paid', 'staff', ({ params, user }) => { const r = run("UPDATE bookings SET paid=? WHERE id=? AND paid IS NULL AND kind='play'", today(), params.id); must(r.changes, 'Nothing to pay', 409); audit(user.name, 'court fee received') })
  route('POST', '/api/bookings/:id/remove', 'staff', ({ params, user }) => tx(() => { const b = get('SELECT * FROM bookings WHERE id=?', params.id); must(b, 'Booking not found', 404); if (b.player) notify(get('SELECT email FROM players WHERE id=?', b.player).email, `Booking removed: ${b.date} ${b.hour}:00`, 'Please contact the club.'); release(b); audit(user.name, 'removed a booking') }))
  route('POST', '/api/courts', 'owner', ({ body }) => run('INSERT INTO courts VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET surface=excluded.surface', id(), str(body.name, 'Court', 40), str(body.surface, 'Surface', 30)))

  // Players see which hours are free and open games, not who booked the rest.
  const publicGrid = (date, me) => { const g = grid(date); return { club: setting('club'), currency: setting('currency'), today: today(), date, last: addDays(today(), n('ahead')), hours: g.hours.filter((h) => !past(date, h)), courts: g.courts, peak: Object.fromEntries(g.hours.map((h) => [h, priceAt(date, h)])), taken: g.bookings.map((b) => { const open = b.spaces > names(b.id).length; return { court: b.court, hour: b.hour, mine: !!me && b.player === me.id, open: open ? { id: b.id, host: b.who.split(' ')[0], level: LEVELS[b.level], places: b.spaces - names(b.id).length } : null } }) } }
  route('GET', '/api/public/day', 'anyone', ({ query }) => publicGrid(query.date ? day(query.date) : today()))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 8); return join_(body) })
  const view = (p, date) => ({ name: p.name, level: LEVELS[p.level], mine: mine(p.id).map((b) => ({ id: b.id, court: b.court_name, date: b.date, hour: b.hour, price: b.price, paid: !!b.paid, spaces: b.spaces, joined: names(b.id) })), joined: all('SELECT b.id, b.date, b.hour, c.name court, p.name host FROM joins j JOIN bookings b ON b.id=j.booking JOIN courts c ON c.id=b.court JOIN players p ON p.id=b.player WHERE j.player=? AND b.date>=? ORDER BY b.date, b.hour', p.id, today()), day: publicGrid(date, p) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, query }) => view(player(params.token), query.date ? day(query.date) : today()))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const p = player(params.token); if (body.action === 'book') book(p, body); else if (body.action === 'join') joinGame(p, body.booking); else { must(body.action === 'cancel', 'Unknown action'); cancel(p, body.booking) } return view(p, body.date ? day(body.date) : today()) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_courts', description: 'Free hours per court on a day (YYYY-MM-DD)', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => { const g = publicGrid(day(a.date)); return g.courts.map((c) => ({ court: c.name, free: g.hours.filter((h) => !g.taken.some((t) => t.court === c.id && t.hour === h)) })) } },
    { name: 'court_use', description: 'Bookings and takings per court over 30 days', inputSchema: object({}), run: () => usage() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Courtside is running: http://localhost:${await build().listen()}`)
