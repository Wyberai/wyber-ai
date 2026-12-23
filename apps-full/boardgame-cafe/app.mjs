// Boardgame Cafe: reserve a table and a game. Tables have seats, each copy of a
// game is tracked, bookings cannot double up, a tab is run at the table and
// games are counted back with missing pieces noted.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tables_(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, seats INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, min_players INTEGER NOT NULL, max_players INTEGER NOT NULL, minutes INTEGER NOT NULL, weight TEXT NOT NULL, about TEXT NOT NULL, copies INTEGER NOT NULL, missing TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS menu(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, tableid TEXT NOT NULL, date TEXT NOT NULL, slot INTEGER NOT NULL, people INTEGER NOT NULL, game TEXT, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', paid TEXT);
CREATE TABLE IF NOT EXISTS tab(id TEXT PRIMARY KEY, booking TEXT NOT NULL REFERENCES bookings(id), item TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'boardgame-cafe', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3140), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { cafe: 'Boardgame Cafe', currency: 'USD', slots: '12, 15, 18, 21', cover: '500' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM tables_').length) return
      for (const [n, s] of [['Window', 2], ['Corner', 4], ['Long table', 8], ['Snug', 4]]) run('INSERT INTO tables_ VALUES(?,?,?)', id(), n, s)
      for (const [n, a, b, m, w, d, c] of [['Harbour Traders', 2, 4, 60, 'medium', 'Trade, build, argue politely.', 2], ['Word Heist', 3, 8, 30, 'light', 'Guess before the alarm.', 1], ['Deep Garden', 1, 4, 90, 'heavy', 'Plan three seasons ahead.', 1], ['Duel of Lanterns', 2, 2, 20, 'light', 'Quick and mean.', 3]]) run('INSERT INTO games(id,name,min_players,max_players,minutes,weight,about,copies) VALUES(?,?,?,?,?,?,?,?)', id(), n, a, b, m, w, d, c)
      for (const [n, p] of [['Flat white', 380], ['Lemonade', 320], ['Toastie', 750], ['Brownie', 390]]) run('INSERT INTO menu VALUES(?,?,?)', id(), n, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['cafe', 'currency', 'slots', 'cover'] })
  const today = () => isoDay(now())
  const slots = () => setting('slots').split(',').map(Number).filter((n) => n >= 0 && n < 24).sort((a, b) => a - b)

  const gameOut = (gid, date, slot) => get("SELECT COUNT(*) n FROM bookings WHERE game=? AND date=? AND slot=? AND state IN ('booked','seated')", gid, date, slot).n
  const games = () => all('SELECT * FROM games ORDER BY name').map((g) => { const playing = get("SELECT COUNT(*) n FROM bookings WHERE game=? AND state='seated'", g.id).n; return { ...g, playing, stage: g.missing ? 'missing pieces' : playing >= g.copies ? 'in play' : 'on shelf' } })
  const freeTables = (date, slot, people) => all("SELECT * FROM tables_ t WHERE seats>=? AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.tableid=t.id AND b.date=? AND b.slot=? AND b.state IN ('booked','seated')) ORDER BY seats", people, date, slot)
  const availability = (date, people) => slots().filter((s) => date > today() || s > now().getHours()).map((slot) => ({ slot, free: freeTables(date, slot, people).length > 0, games: games().filter((g) => gameOut(g.id, date, slot) < g.copies && people >= g.min_players && people <= g.max_players).map((g) => g.id) }))

  // Smallest table that fits, so big ones stay free for big groups.
  const book = (b) => tx(() => { const date = day(b.date), slot = Number(b.slot), people = int(b.people, 'People', 1, 20); must(date >= today() && date <= addDays(today(), 60), 'Book up to two months ahead'); must(slots().includes(slot) && (date > today() || slot > now().getHours()), 'That time has gone', 409); const table = freeTables(date, slot, people)[0]; must(table, `No table for ${people} then`, 409); let game = null; if (b.game) { const g = get('SELECT * FROM games WHERE id=?', String(b.game)); must(g, 'Game not found', 404); must(people >= g.min_players && people <= g.max_players, `${g.name} is for ${g.min_players} to ${g.max_players}`); must(gameOut(g.id, date, slot) < g.copies, `${g.name} is taken then`, 409); game = g.id } const token = id() + id(), to = email(b.email); run('INSERT INTO bookings(id,token,tableid,date,slot,people,game,name,email) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, table.id, date, slot, people, game, str(b.name, 'Name', 60), to); notify(to, `Table booked: ${date} at ${slot}:00`, `/?booking=${token}`); emit('table.booked', { date, slot }); return { token } })
  const tabOf = (b) => { const lines = all('SELECT item, price, qty FROM tab WHERE booking=?', b.id); const cover = Number(setting('cover')) * b.people; return { lines, cover, total: cover + lines.reduce((s, l) => s + l.price * l.qty, 0) } }
  const bookingRow = (b) => ({ ...b, tableName: get('SELECT name FROM tables_ WHERE id=?', b.tableid)?.name, gameName: b.game ? get('SELECT name FROM games WHERE id=?', b.game)?.name : null, tab: tabOf(b) })
  const get_ = (bid) => { const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b, 'Booking not found', 404); return b }
  const seat = (bid) => tx(() => { const b = get_(bid); must(b.state === 'booked' && b.date === today(), 'Not due now', 409); must(!get("SELECT 1 FROM bookings WHERE tableid=? AND state='seated'", b.tableid), 'That table is still occupied', 409); run("UPDATE bookings SET state='seated' WHERE id=?", b.id) })
  const lend = (bid, gid) => tx(() => { const b = get_(bid); must(b.state === 'seated', 'Seat them first', 409); const g = games().find((x) => x.id === gid); must(g, 'Game not found', 404); must(b.game === g.id ? g.playing <= g.copies : g.playing < g.copies, `No copy of ${g.name} on the shelf`, 409); run('UPDATE bookings SET game=? WHERE id=?', g.id, b.id) })
  const close = (bid, body, user) => tx(() => { const b = get_(bid); must(b.state === 'seated', 'Not seated', 409); const missing = text(body.missing, 200); if (missing && b.game) run('UPDATE games SET missing=? WHERE id=?', missing, b.game); run("UPDATE bookings SET state='done', paid=? WHERE id=?", today(), b.id); audit(user.name, `tab paid ${(tabOf(b).total / 100).toFixed(2)}`) })

  route('GET', '/api/floor', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), tables: all('SELECT * FROM tables_ ORDER BY name'), bookings: all("SELECT * FROM bookings WHERE date=? AND state<>'cancelled' ORDER BY slot, name", date).map(({ token, ...b }) => bookingRow(b)), games: games(), menu: all('SELECT * FROM menu ORDER BY name'), takings: all("SELECT * FROM bookings WHERE paid=?", today()).reduce((s, b) => s + tabOf(b).total, 0) } })
  route('POST', '/api/bookings/:id/seat', 'staff', ({ params }) => seat(params.id))
  route('POST', '/api/bookings/:id/game', 'staff', ({ params, body }) => lend(params.id, String(body.game)))
  route('POST', '/api/bookings/:id/add', 'staff', ({ params, body }) => { const b = get_(params.id); must(b.state === 'seated', 'Seat them first', 409); const m = get('SELECT * FROM menu WHERE id=?', String(body.item)); must(m, 'Not on the menu', 404); run('INSERT INTO tab VALUES(?,?,?,?,?)', id(), b.id, m.name, m.price, int(body.qty, 'How many', 1, 50)) })
  route('POST', '/api/bookings/:id/close', 'staff', ({ params, body, user }) => close(params.id, body, user))
  route('POST', '/api/games/:id/found', 'staff', ({ params }) => { const r = run("UPDATE games SET missing='' WHERE id=?", params.id); must(r.changes, 'Game not found', 404) })
  route('POST', '/api/games', 'owner', ({ body }) => { const a = int(body.min_players, 'From', 1, 20), b = int(body.max_players, 'To', 1, 20); must(a <= b, 'Player numbers are the wrong way round'); run('INSERT INTO games(id,name,min_players,max_players,minutes,weight,about,copies) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET min_players=excluded.min_players, max_players=excluded.max_players, minutes=excluded.minutes, weight=excluded.weight, about=excluded.about, copies=excluded.copies', id(), str(body.name, 'Game', 60), a, b, int(body.minutes, 'Minutes', 5, 600), str(body.weight, 'Weight', 20), str(body.about, 'About', 200), int(body.copies, 'Copies', 0, 50)) })
  route('POST', '/api/tables', 'owner', ({ body }) => run('INSERT INTO tables_ VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET seats=excluded.seats', id(), str(body.name, 'Table', 30), int(body.seats, 'Seats', 1, 30)))

  const publicGames = () => games().map(({ missing, playing, copies, ...g }) => g)
  route('GET', '/api/public/cafe', 'anyone', ({ query }) => { const date = query.date ? day(query.date) : today(); const people = int(query.people ?? 2, 'People', 1, 20); return { cafe: setting('cafe'), currency: setting('currency'), cover: Number(setting('cover')), today: today(), date, people, games: publicGames(), times: availability(date, people), menu: all('SELECT name, price FROM menu ORDER BY name') } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('table:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const b = get('SELECT * FROM bookings WHERE token=?', t); must(b, 'Booking not found', 404); return b }
  const view = (b) => { const r = bookingRow(b); return { cafe: setting('cafe'), currency: setting('currency'), date: b.date, slot: b.slot, people: b.people, state: b.state, table: r.tableName, game: r.gameName, tab: r.tab } }
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params }) => { const b = byToken(params.token); must(b.state === 'booked', 'Ring us to change this', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_times', description: 'Times with a table for a party on a date', inputSchema: object({ date: { type: 'string' }, people: { type: 'integer' } }), run: (a) => availability(a.date ? day(a.date) : today(), int(a.people ?? 2, 'People', 1, 20)).map((t) => ({ slot: t.slot, table_free: t.free })) },
    { name: 'shelf', description: 'Games, players and which are out or missing pieces', inputSchema: object({}), run: () => games().map((g) => ({ name: g.name, players: `${g.min_players}-${g.max_players}`, minutes: g.minutes, state: g.stage, missing: g.missing })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Boardgame Cafe is running: http://localhost:${await build().listen()}`)
