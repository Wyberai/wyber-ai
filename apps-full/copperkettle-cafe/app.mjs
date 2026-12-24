// Copperkettle Cafe: breakfast until the bread runs out. Nine tables with a
// window seat people want, reservations that find the smallest table that fits,
// walk-ins on the same floor plan, and a loaf count that sells dishes out.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tables_(n INTEGER PRIMARY KEY, seats INTEGER NOT NULL, window_ INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, table_ INTEGER NOT NULL REFERENCES tables_(n), date TEXT NOT NULL, start INTEGER NOT NULL, party INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, served TEXT NOT NULL, price INTEGER NOT NULL, slices INTEGER NOT NULL DEFAULT 0, off TEXT);
CREATE TABLE IF NOT EXISTS bread(date TEXT PRIMARY KEY, loaves INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
`
const TABLES = [[1, 2, 1], [2, 2, 0], [3, 2, 0], [4, 2, 0], [5, 4, 1], [6, 4, 0], [7, 4, 0], [8, 6, 0], [9, 8, 0]]
const DISHES = [['Full breakfast', 'Morning', 1250, 2], ['Mushroom and egg toast', 'Morning', 950, 2], ['Porridge with plums', 'Morning', 600, 0], ['Smoked fish hash', 'All day', 1200, 0], ['Ham hock sandwich', 'Lunch', 850, 2], ['Leek soup', 'Lunch', 700, 1], ['Cinnamon bun', 'All day', 400, 0], ['Pot of tea', 'All day', 280, 0]]
const SLICES = 14, SIT = 90, OPEN = 8 * 60, LAST = 14 * 60 + 30
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'copperkettle-cafe', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3305), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { cafe: 'Copperkettle Cafe', currency: 'GBP', loaves: '12' }); if (!get('SELECT 1 FROM tables_ LIMIT 1')) { for (const t of TABLES) run('INSERT INTO tables_ VALUES(?,?,?)', ...t); for (const d of DISHES) run('INSERT INTO dishes(id,name,served,price,slices) VALUES(?,?,?,?,?)', id(), ...d) } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['cafe', 'currency', 'loaves'] })
  const today = () => isoDay(now())
  const minuteNow = () => now().getHours() * 60 + now().getMinutes()
  const closed = (date) => new Date(date + 'T12:00:00').getDay() === 1
  const loaf = (date) => get('SELECT * FROM bread WHERE date=?', date) ?? { date, loaves: Number(setting('loaves')), used: 0 }
  const slicesLeft = () => { const b = loaf(today()); return b.loaves * SLICES - b.used }
  const menu = () => all('SELECT * FROM dishes ORDER BY rowid').map((d) => ({ ...d, available: d.off !== today() && (!d.slices || slicesLeft() >= d.slices) }))
  const free = (n, date, start, except = '') => !get("SELECT 1 FROM bookings WHERE table_=? AND date=? AND id<>? AND state IN ('booked','seated') AND ABS(start-?)<?", n, date, except, start, SIT)
  // Smallest table that fits, keeping the window for someone who asks.
  const table = (date, start, party, window) => all('SELECT * FROM tables_ WHERE seats>=? ORDER BY seats, window_, n', party).filter((t) => (window ? t.window_ : true) && free(t.n, date, start))[0]
  const times = (date, party, window) => { day(date); if (date < today() || date > addDays(today(), 60) || closed(date)) return []; const out = []; for (let m = OPEN; m <= LAST; m += 30) if ((date > today() || m > minuteNow() + 20) && table(date, m, party, window)) out.push(clock(m)); return out }
  const reserve = (b) => tx(() => {
    const party = int(b.party, 'How many', 1, 8), window = !!b.window
    must(times(b.date, party, window).includes(b.time), window ? 'The window is taken then' : 'No table then', 409)
    const [hh, mm] = b.time.split(':').map(Number)
    const t = table(b.date, hh * 60 + mm, party, window), token = id() + id(), mail = email(b.email)
    run('INSERT INTO bookings VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, t.n, b.date, hh * 60 + mm, party, str(b.name, 'Your name', 60), mail, text(b.note, 200), 'booked')
    notify(mail, `Table for ${party}, ${b.date} at ${b.time}`, 'We hold it for fifteen minutes.')
    emit('table.booked', { date: b.date, time: b.time, party })
    return { token }
  })
  const walkIn = (b, user) => tx(() => { const n = int(b.table, 'Table', 1, 99), party = int(b.party, 'How many', 1, 12); const t = get('SELECT * FROM tables_ WHERE n=?', n); must(t, 'No such table', 404); must(party <= t.seats, `Table ${n} seats ${t.seats}`); must(free(n, today(), minuteNow()), 'That table is booked or in use', 409); run('INSERT INTO bookings VALUES(?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), n, today(), minuteNow(), party, 'Walk-in', '', '', 'seated'); audit(user.name, `seated ${party} at ${n}`) })
  const move = (bid, b, user) => { const x = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(x, 'Booking not found', 404); const next = { seat: ['booked', 'seated'], leave: ['seated', 'gone'], noshow: ['booked', 'noshow'], cancel: ['booked', 'cancelled'] }[b.what]; must(next, 'Unknown action'); must(x.state === next[0], `It is ${x.state}`, 409); run('UPDATE bookings SET state=? WHERE id=?', next[1], x.id); audit(user.name, `${b.what} ${x.name}`) }
  const order = (b) => tx(() => { const d = menu().find((x) => x.id === b.dish); must(d, 'Dish not found', 404); const qty = int(b.qty || 1, 'How many', 1, 20); must(d.available && (!d.slices || slicesLeft() >= d.slices * qty), 'The bread has run out', 409); if (d.slices) { const l = loaf(today()); run('INSERT INTO bread VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET used=excluded.used', today(), l.loaves, l.used + d.slices * qty) } })
  const day_ = (date) => all("SELECT * FROM bookings WHERE date=? AND state<>'cancelled' ORDER BY start, table_", date).map(({ token, ...x }) => ({ ...x, time: clock(x.start) }))

  route('GET', '/api/public/cafe', 'anyone', () => ({ cafe: setting('cafe'), currency: setting('currency'), today: today(), bread: Math.max(0, Math.round((slicesLeft() / SLICES) * 10) / 10), menu: menu().map(({ name, served, price, available, slices }) => ({ name, served, price, available, bread: !!slices })) }))
  route('GET', '/api/public/times', 'anyone', ({ query, req }) => { limit('t:' + req.socket.remoteAddress, 120); return { times: times(query.date, int(query.party, 'How many', 1, 8), query.window === '1') } })
  route('POST', '/api/public/bookings', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 6); return reserve(body) })
  const own = (token) => { const x = get('SELECT * FROM bookings WHERE token=?', token); must(x, 'Not found', 404); return { cafe: setting('cafe'), date: x.date, time: clock(x.start), party: x.party, table: x.table_, state: x.state, id: x.id } }
  route('GET', '/api/public/booking/:token', 'anyone', ({ params, req }) => { limit('b:' + req.socket.remoteAddress, 60); const { id: _, ...v } = own(params.token); return v })
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params, req }) => { limit('bc:' + req.socket.remoteAddress, 10); const x = own(params.token); must(x.state === 'booked', 'Nothing to cancel', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", x.id); const { id: _, ...v } = own(params.token); return v })
  route('GET', '/api/floor', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, now: minuteNow(), currency: setting('currency'), tables: all('SELECT * FROM tables_ ORDER BY n').map((t) => ({ ...t, here: day_(date).find((x) => x.table_ === t.n && x.state === 'seated') ?? null, next: day_(date).find((x) => x.table_ === t.n && x.state === 'booked') ?? null })), bookings: day_(date), menu: menu(), loaf: loaf(today()), slices: slicesLeft() } })
  route('POST', '/api/walkins', 'staff', ({ body, user }) => walkIn(body, user))
  route('POST', '/api/bookings/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/orders', 'staff', ({ body }) => order(body))
  route('POST', '/api/bread', 'staff', ({ body }) => { const l = loaf(today()); run('INSERT INTO bread VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET loaves=excluded.loaves', today(), int(body.loaves, 'Loaves baked', 0, 200), l.used) })
  route('POST', '/api/dishes/:id', 'staff', ({ params, body }) => { const d = get('SELECT * FROM dishes WHERE id=?', params.id); must(d, 'Not found', 404); if (body.price !== undefined) run('UPDATE dishes SET price=? WHERE id=?', int(body.price, 'Price', 0, 1e6), d.id); else run('UPDATE dishes SET off=? WHERE id=?', d.off === today() ? null : today(), d.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'cafe_today', description: 'Today’s bookings, bread left and sold-out dishes', inputSchema: object({}), run: () => ({ bread_loaves_left: Math.max(0, slicesLeft() / SLICES), sold_out: menu().filter((d) => !d.available).map((d) => d.name), bookings: day_(today()).map((x) => ({ time: x.time, party: x.party, table: x.table_, name: x.name, state: x.state })) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Copperkettle Cafe is running: http://localhost:${await build().listen()}`)
