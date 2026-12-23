// Hollowbrook Brewery: small tanks, short journeys. Brews tracked tank by tank
// with strength worked out from gravity readings, only packaged beer on sale,
// Friday to Sunday tastings, and collect-from-the-brewery orders for over-18s.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS beers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, style TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0, blurb TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS brews(id TEXT PRIMARY KEY, beer TEXT NOT NULL REFERENCES beers(id), tank INTEGER NOT NULL, litres INTEGER NOT NULL, og INTEGER NOT NULL, gravity INTEGER NOT NULL, started TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'fermenting', abv REAL);
CREATE TABLE IF NOT EXISTS tastings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, people INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, lines TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', made TEXT NOT NULL);
`
const BEERS = [['Weir Pale', 'Pale', 380, 'Citrus, dry finish.'], ['Night Porter', 'Dark', 420, 'Coffee and dark sugar.'], ['Meadow Lager', 'Lager', 370, 'Cold, clean, six weeks resting.'], ['Gooseberry Sour', 'Sour', 440, 'Sharp as the hedge it came from.'], ['Harvest Red', 'Dark', 400, 'Toffee and a little spice.'], ['Low and Bright', 'Pale', 320, 'Under one per cent, still tastes of hops.']]
const TANKS = 4
const BARREL_LITRES = 1145
export const SESSIONS = { 5: ['18:00'], 6: ['13:00', '16:00'], 0: ['13:00'] }
const SEATS = 16
// The usual homebrew formula: gravity points dropped times 0.13125.
export const abv = (og, fg) => Math.round((og - fg) * 0.13125 * 10) / 10
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'hollowbrook-brewery', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3324), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { brewery: 'Hollowbrook Brewery', currency: 'GBP', address: 'The Old Dairy, Hollowbrook', tasting: '1200' }); if (!get('SELECT 1 FROM beers LIMIT 1')) for (const [n, s, p, b] of BEERS) run('INSERT INTO beers(id,name,style,price,blurb) VALUES(?,?,?,?,?)', id(), n, s, p, b) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['brewery', 'currency', 'address', 'tasting'] })
  const today = () => isoDay(now())
  const beer = (bid) => { const b = get('SELECT * FROM beers WHERE id=?', String(bid)); must(b, 'Beer not found', 404); return b }
  const booked = (date, time) => get("SELECT COALESCE(SUM(people),0) n FROM tastings WHERE date=? AND time=? AND state='booked'", date, time).n
  const sessions = () => Array.from({ length: 28 }, (_, i) => addDays(today(), i + 1)).flatMap((date) => (SESSIONS[new Date(date + 'T12:00:00').getDay()] ?? []).map((time) => ({ date, time, left: SEATS - booked(date, time) })))
  const taste = (b) => tx(() => { const s = sessions().find((x) => x.date === b.date && x.time === b.time); must(s, 'No tasting then', 404); const people = int(b.people, 'People', 1, 8); must(b.adult === true || b.adult === 'on', 'Tastings are for over-18s'); must(people <= s.left, 'Not enough seats left', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO tastings(id,token,date,time,people,name,email) VALUES(?,?,?,?,?,?,?)', id(), token, s.date, s.time, people, str(b.name, 'Your name', 80), mail); notify(mail, `Tasting on ${s.date} at ${s.time}`, `${setting('address')}. Bring ID.`); emit('tasting.booked', { date: s.date }); return { token } })
  const order = (b) => tx(() => {
    must(b.adult === true || b.adult === 'on', 'We only sell to over-18s')
    must(Array.isArray(b.lines) && b.lines.length, 'Your box is empty')
    const want = new Map(); for (const l of b.lines) want.set(String(l.beer), (want.get(String(l.beer)) || 0) + int(l.count, 'How many', 1, 48))
    let total = 0; const lines = []
    for (const [bid, count] of want) { const x = beer(bid); must(x.stock >= count, x.stock ? `Only ${x.stock} ${x.name} left` : `${x.name} has sold out`, 409); run('UPDATE beers SET stock=stock-? WHERE id=?', count, x.id); lines.push({ beer: x.id, name: x.name, count }); total += x.price * count }
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO orders(id,token,name,email,lines,total,made) VALUES(?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, JSON.stringify(lines), total, today())
    notify(mail, 'Your beer is put by', 'Collect Friday to Sunday. Pay at the bar.')
    emit('order.placed', { total })
    return { token }
  })
  const cancelOrder = (o) => tx(() => { must(o.state === 'waiting', 'Already dealt with', 409); for (const l of JSON.parse(o.lines)) run('UPDATE beers SET stock=stock+? WHERE id=?', l.count, l.beer); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) })
  const start = (b, user) => tx(() => { const x = beer(b.beer), tank = int(b.tank, 'Tank', 1, TANKS), og = int(b.og, 'Starting gravity', 1010, 1120); must(!get("SELECT 1 FROM brews WHERE tank=? AND state<>'packaged'", tank), `Tank ${tank} is full`, 409); run('INSERT INTO brews(id,beer,tank,litres,og,gravity,started) VALUES(?,?,?,?,?,?,?)', id(), x.id, tank, int(b.litres, 'Litres', 1, BARREL_LITRES), og, og, today()); audit(user.name, `brewed ${x.name} in tank ${tank}`) })
  const brewStep = (bid, b, user) => tx(() => {
    const w = get('SELECT * FROM brews WHERE id=?', String(bid)); must(w && w.state !== 'packaged', 'Not in a tank', 404)
    if (b.what === 'reading') { const g = int(b.gravity, 'Gravity', 990, 1120); must(g <= w.gravity, 'Gravity does not rise. Check the reading.', 409); run('UPDATE brews SET gravity=?, abv=? WHERE id=?', g, abv(w.og, g), w.id) }
    else if (b.what === 'condition') { must(w.state === 'fermenting' && w.abv !== null, 'Take a gravity reading first', 409); run("UPDATE brews SET state='conditioning' WHERE id=?", w.id) }
    else { must(b.what === 'package' && w.state === 'conditioning', 'Condition it first', 409); const cans = int(b.cans, 'Cans', 1, Math.floor(w.litres / 0.44)); run("UPDATE brews SET state='packaged' WHERE id=?", w.id); run('UPDATE beers SET stock=stock+? WHERE id=?', cans, w.beer) }
    audit(user.name, `${b.what} tank ${w.tank}`)
  })
  const ownT = (token) => { const t = get('SELECT * FROM tastings WHERE token=?', token); must(t, 'Not found', 404); return t }
  const ownO = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const head_ = () => ({ brewery: setting('brewery'), currency: setting('currency'), address: setting('address') })
  const tastingView = (t) => ({ ...head_(), kind: 'tasting', date: t.date, time: t.time, people: t.people, state: t.state, total: t.people * Number(setting('tasting')) })
  const orderView = (o) => ({ ...head_(), kind: 'order', lines: JSON.parse(o.lines), total: o.total, state: o.state, made: o.made })

  route('GET', '/api/public/bar', 'anyone', () => ({ ...head_(), tasting: Number(setting('tasting')), beers: all('SELECT b.*, (SELECT abv FROM brews w WHERE w.beer=b.id AND w.abv IS NOT NULL ORDER BY started DESC, rowid DESC LIMIT 1) abv FROM beers b ORDER BY rowid'), sessions: sessions().filter((s) => s.left > 0) }))
  route('POST', '/api/public/tastings', 'anyone', ({ body, req }) => { limit('t:' + req.socket.remoteAddress, 20); return taste(body) })
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return order(body) })
  route('GET', '/api/public/tasting/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return tastingView(ownT(params.token)) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return orderView(ownO(params.token)) })
  route('POST', '/api/public/tasting/:token', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const t = ownT(params.token); must(t.state === 'booked' && t.date > today(), 'Too late to cancel here', 409); run("UPDATE tastings SET state='cancelled' WHERE id=?", t.id); return tastingView(ownT(params.token)) })
  route('POST', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); cancelOrder(ownO(params.token)); return orderView(ownO(params.token)) })
  route('GET', '/api/cellar', 'staff', () => ({ today: today(), currency: setting('currency'), tanks: TANKS, max: BARREL_LITRES, beers: all('SELECT * FROM beers ORDER BY rowid'), brews: all("SELECT w.*, b.name FROM brews w JOIN beers b ON b.id=w.beer WHERE w.state<>'packaged' ORDER BY w.tank"), tastings: all("SELECT id, date, time, people, name FROM tastings WHERE state='booked' AND date>=? ORDER BY date, time", today()), orders: all("SELECT id, name, lines, total, state, made FROM orders WHERE state='waiting' ORDER BY rowid").map((o) => ({ ...o, lines: JSON.parse(o.lines) })) }))
  route('POST', '/api/brews', 'staff', ({ body, user }) => start(body, user))
  route('POST', '/api/brews/:id', 'staff', ({ params, body, user }) => brewStep(params.id, body, user))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => { const o = get('SELECT * FROM orders WHERE id=?', params.id); must(o, 'Not found', 404); if (body.what === 'cancel') cancelOrder(o); else { must(body.what === 'collected' && o.state === 'waiting', 'Already dealt with', 409); run("UPDATE orders SET state='collected' WHERE id=?", o.id) } audit(user.name, `${body.what} order`) })
  route('POST', '/api/beers/:id', 'owner', ({ params, body }) => { beer(params.id); run('UPDATE beers SET price=?, stock=? WHERE id=?', int(body.price, 'Price', 0, 1e6), int(body.stock, 'Stock', 0, 1e6), params.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'cellar_status', description: 'What is in each tank and how many cans of each beer are in stock', inputSchema: object({}), run: () => ({ tanks: all("SELECT w.tank, b.name, w.state, w.abv, w.started FROM brews w JOIN beers b ON b.id=w.beer WHERE w.state<>'packaged' ORDER BY w.tank"), stock: all('SELECT name, stock FROM beers ORDER BY rowid') }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Hollowbrook Brewery is running: http://localhost:${await build().listen()}`)
