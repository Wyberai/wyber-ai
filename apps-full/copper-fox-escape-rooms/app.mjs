// Copper Fox Escape Rooms: sixty minutes, one locked study. Slots per room with
// a reset gap, price by team size, a timed game run by a game master with nudges,
// and a leaderboard of real escape times.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, level TEXT NOT NULL, min INTEGER NOT NULL, max INTEGER NOT NULL, story TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, room TEXT NOT NULL REFERENCES rooms(id), date TEXT NOT NULL, time TEXT NOT NULL, team TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, players INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', started INTEGER, seconds INTEGER, escaped INTEGER, nudges INTEGER NOT NULL DEFAULT 0, board INTEGER NOT NULL DEFAULT 1);
`
const ROOMS = [['The Cartographer', 'Gentle', 2, 6, 'A mapmaker has left one country off the map, and the door is in it.'], ['Night Ferry', 'Tricky', 2, 5, 'The last crossing, a missing purser and a cabin locked from outside.'], ["The Beekeeper's Secret", 'Gentle', 2, 6, 'Honey, smoke and a ledger nobody was meant to read.'], ['Radio Silence', 'Fiendish', 3, 5, 'Bring the station back on air before the tide.']]
const TIMES = ['11:00', '13:00', '15:00', '17:00', '19:00']
const HOUR = 3600, NUDGE = 120
export const price = (players) => Math.max(4800, Math.min(14000, 2000 + players * 1900))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'copper-fox-escape-rooms', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3370), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { venue: 'Copper Fox Escape Rooms', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM rooms LIMIT 1')) for (const r of ROOMS) run('INSERT INTO rooms(id,name,level,min,max,story) VALUES(?,?,?,?,?,?)', id(), ...r) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['venue', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const free = (room, date) => TIMES.filter((t) => !get("SELECT 1 FROM games WHERE room=? AND date=? AND time=? AND state<>'cancelled'", room, date, t))
  const slots = (q) => { const date = day(q.date); must(date > today() && date <= addDays(today(), 90), 'A date in the next three months'); const players = int(q.players || 4, 'Players', 2, 6); return all('SELECT * FROM rooms WHERE closed=0 AND min<=? AND max>=? ORDER BY name', players, players).map((r) => ({ id: r.id, name: r.name, level: r.level, times: free(r.id, date), price: price(players) })) }
  const book = (b) => tx(() => { const found = slots(b).find((r) => r.id === b.room); must(found && found.times.includes(b.time), 'That slot has gone', 409); const team = str(b.team, 'Team name', 40); const token = id() + id(), mail = email(b.email); run('INSERT INTO games(id,token,room,date,time,team,name,email,phone,players,price,board) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, found.id, b.date, b.time, team, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), Number(b.players || 4), found.price, b.board === false ? 0 : 1); notify(mail, `${found.name}, ${b.date} ${b.time}`, `Arrive ten minutes early. /?game=${token}`); emit('game.booked', { date: b.date }); return { token } })
  const board = (room) => all("SELECT team, seconds, nudges, players, date FROM games WHERE room=? AND escaped=1 AND board=1 ORDER BY seconds, nudges LIMIT 5", room)
  const game = (gid) => { const g = get('SELECT * FROM games WHERE id=?', String(gid)); must(g, 'Not found', 404); return g }
  const elapsed = (g) => Math.floor((now().getTime() - g.started) / 1000) + g.nudges * NUDGE
  const move = (gid, b, user) => tx(() => {
    const g = game(gid)
    if (b.what === 'start') { must(g.state === 'booked' && g.date === today(), 'Only today\'s games', 409); must(!get("SELECT 1 FROM games WHERE room=? AND state='playing'", g.room), 'That room is in play', 409); run("UPDATE games SET state='playing', started=? WHERE id=?", now().getTime(), g.id) }
    else if (b.what === 'nudge') { must(g.state === 'playing', 'Not playing', 409); run('UPDATE games SET nudges=nudges+1 WHERE id=?', g.id) }
    else if (b.what === 'finish') { must(g.state === 'playing', 'Not playing', 409); const seconds = elapsed(g); const out = b.escaped === true && seconds <= HOUR ? 1 : 0; run("UPDATE games SET state='played', seconds=?, escaped=? WHERE id=?", Math.min(seconds, HOUR), out, g.id) }
    else { must(b.what === 'cancel' && g.state === 'booked', 'Cannot cancel now', 409); run("UPDATE games SET state='cancelled' WHERE id=?", g.id); notify(g.email, 'Your game is cancelled', `Ring ${setting('phone')} to rebook.`) }
    audit(user.name, `${b.what} ${g.team}`)
  })
  const own = (token) => { const g = get('SELECT * FROM games WHERE token=?', token); must(g, 'Not found', 404); return g }
  const theirs = (g) => ({ venue: setting('venue'), phone: setting('phone'), currency: setting('currency'), room: get('SELECT name FROM rooms WHERE id=?', g.room).name, date: g.date, time: g.time, team: g.team, players: g.players, price: g.price, state: g.state, left: g.state === 'playing' ? Math.max(0, HOUR - elapsed(g)) : null, seconds: g.seconds, escaped: g.escaped === null ? null : !!g.escaped, nudges: g.nudges, canCancel: g.state === 'booked' && g.date > addDays(today(), 2), board: board(g.room) })

  route('GET', '/api/public/venue', 'anyone', () => ({ venue: setting('venue'), phone: setting('phone'), currency: setting('currency'), today: today(), rooms: all('SELECT * FROM rooms WHERE closed=0 ORDER BY name').map((r) => ({ name: r.name, level: r.level, min: r.min, max: r.max, story: r.story, board: board(r.id) })) }))
  route('GET', '/api/public/slots', 'anyone', ({ query, req }) => { limit('s:' + req.socket.remoteAddress, 60); return slots(query) })
  route('POST', '/api/public/games', 'anyone', ({ body, req }) => { limit('g:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/game/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 120); return theirs(own(params.token)) })
  route('POST', '/api/public/game/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const g = own(params.token); must(theirs(g).canCancel, 'Within two days, please ring', 409); run("UPDATE games SET state='cancelled' WHERE id=?", g.id) }); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => { const t = today(); return { today: t, currency: setting('currency'), games: all("SELECT g.*, r.name room_name FROM games g JOIN rooms r ON r.id=g.room WHERE g.date>=? AND g.state<>'cancelled' ORDER BY g.date, g.time LIMIT 40", t).map(({ token, ...g }) => ({ ...g, left: g.state === 'playing' ? Math.max(0, HOUR - elapsed(g)) : null })), rooms: all('SELECT id, name, closed FROM rooms ORDER BY name') } })
  route('POST', '/api/games/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/rooms/:id', 'staff', ({ params, body }) => { must(run('UPDATE rooms SET closed=? WHERE id=?', body.closed ? 1 : 0, params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_slots', description: 'Rooms and times free on a date', inputSchema: object({ date: { type: 'string' }, players: { type: 'integer' } }, ['date']), run: (a) => slots(a).map(({ id: _, ...r }) => r) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Copper Fox Escape Rooms is running: http://localhost:${await build().listen()}`)
