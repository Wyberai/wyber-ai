// Poppyfield Funfair Hire: the fete sorted in one call. Stock of stalls and rides
// checked by date, staff counted per booking, pitch size and power checked, an
// insurance certificate for the organiser, and a wet weather call.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS attractions(name TEXT PRIMARY KEY, kind TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, width INTEGER NOT NULL, depth INTEGER NOT NULL, staff INTEGER NOT NULL, power INTEGER NOT NULL, inflatable INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, group_ TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, postcode TEXT NOT NULL, date TEXT NOT NULL, hours INTEGER NOT NULL, ground TEXT NOT NULL, total INTEGER NOT NULL, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'held', note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lines(booking TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, attraction TEXT NOT NULL REFERENCES attractions(name), qty INTEGER NOT NULL, price INTEGER NOT NULL);
`
const STOCK = [['Coconut shy', 'Games', 9000, 2, 4, 6, 1, 0, 0], ['Hook a duck', 'Games', 8000, 3, 3, 3, 1, 0, 0], ['Tombola stall', 'Games', 4500, 4, 3, 2, 0, 0, 0], ['Swing boats', 'Rides', 42000, 1, 10, 6, 2, 0, 0], ['Helter skelter', 'Rides', 85000, 1, 9, 9, 2, 1, 0], ['Bouncy castle', 'Rides', 14000, 2, 8, 8, 1, 1, 1], ['Candyfloss cart', 'Food', 16000, 2, 2, 2, 1, 1, 0]]
export const GROUNDS = ['Grass', 'Tarmac', 'Indoor hall']
const CREW = 6, FREE_HOURS = 4, EXTRA_HOUR = 2500
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'poppyfield-funfair-hire', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3382), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { company: 'Poppyfield Funfair Hire', currency: 'GBP', phone: '01234 000000', sequence: '300', insurer: 'Add your insurer and policy number here', cover: '£5,000,000 public liability' }); if (!get('SELECT 1 FROM attractions LIMIT 1')) for (const a of STOCK) run('INSERT INTO attractions VALUES(?,?,?,?,?,?,?,?,?)', ...a) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'phone', 'insurer', 'cover'] })
  const today = () => isoDay(now())
  const LIVE = "b.state IN ('held','confirmed','run')"
  const used = (date, name) => get(`SELECT COALESCE(SUM(l.qty),0) n FROM lines l JOIN bookings b ON b.id=l.booking WHERE b.date=? AND l.attraction=? AND ${LIVE}`, date, name).n
  const staffUsed = (date) => get(`SELECT COALESCE(SUM(l.qty*a.staff),0) n FROM lines l JOIN bookings b ON b.id=l.booking JOIN attractions a ON a.name=l.attraction WHERE b.date=? AND ${LIVE}`, date).n
  const check = (q) => { const date = day(q.date); must(date > today(), 'A future date'); return { date, crewFree: CREW - staffUsed(date), items: all('SELECT * FROM attractions ORDER BY kind, name').map((a) => ({ ...a, left: a.stock - used(date, a.name) })) } }
  const wanted = (b, date) => { const list = Object.entries(b.items ?? {}).map(([name, n]) => [name, int(n || 0, name, 0, 10)]).filter(([, n]) => n); must(list.length, 'Choose at least one stall or ride'); const stock = check({ date }); let crew = 0; return { list: list.map(([name, qty]) => { const a = stock.items.find((x) => x.name === name); must(a, 'Unknown item', 404); must(qty <= a.left, a.left ? `Only ${a.left} of ${name} left that day` : `${name} is out that day`, 409); crew += qty * a.staff; return { ...a, qty } }), crew, stock } }
  const book = (b) => tx(() => {
    const date = day(b.date), w = wanted(b, date); must(w.crew <= w.stock.crewFree, 'We do not have the crew free for all that', 409); must(GROUNDS.includes(b.ground), 'Grass, tarmac or a hall?')
    must(b.ground !== 'Indoor hall' || !w.list.some((a) => a.name === 'Swing boats' || a.name === 'Helter skelter'), 'Big rides need to be outdoors', 409)
    const hours = int(b.hours, 'Hours', 2, 10), extra = Math.max(0, hours - FREE_HOURS) * EXTRA_HOUR * w.crew
    const total = w.list.reduce((n, a) => n + a.price * a.qty, 0) + extra
    const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq))
    const bid = id(), token = id() + id(), mail = email(b.email)
    run('INSERT INTO bookings(id,token,ref,name,group_,email,phone,postcode,date,hours,ground,total,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', bid, token, `PF-${seq}`, str(b.name, 'Your name', 80), str(b.group, 'School or group', 120), mail, str(b.phone, 'Phone', 30), str(b.postcode, 'Postcode', 12), date, hours, b.ground, total, now().getTime())
    for (const a of w.list) run('INSERT INTO lines VALUES(?,?,?,?)', bid, a.name, a.qty, a.price)
    notify(mail, `Held: ${date}`, `Pay the deposit within a week to keep it. /?fete=${token}`); emit('date.held', { date }); return { token, total }
  })
  const lines = (bid) => all('SELECT l.attraction, l.qty, l.price, a.width, a.depth, a.power, a.inflatable, a.staff FROM lines l JOIN attractions a ON a.name=l.attraction WHERE l.booking=?', bid)
  const pitch = (list) => ({ square: list.reduce((n, l) => n + l.qty * l.width * l.depth, 0), sockets: list.reduce((n, l) => n + l.qty * l.power, 0), staff: list.reduce((n, l) => n + l.qty * l.staff, 0), inflatable: list.some((l) => l.inflatable) })
  const own = (token) => { const b = get('SELECT * FROM bookings WHERE token=?', token); must(b, 'Not found', 404); return b }
  const theirs = (b) => { const list = lines(b.id); return { company: setting('company'), phone: setting('phone'), currency: setting('currency'), insurer: setting('insurer'), cover: setting('cover'), ref: b.ref, group: b.group_, date: b.date, hours: b.hours, ground: b.ground, state: b.state, note: b.note, total: b.total, paid: b.paid, deposit: Math.ceil(b.total * .2), items: list.map((l) => ({ name: l.attraction, qty: l.qty, size: `${l.width} × ${l.depth} m` })), pitch: pitch(list) } }
  const move = (bid, b, user) => tx(() => {
    const x = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(x, 'Not found', 404); must(!['run', 'cancelled'].includes(x.state), 'Closed', 409)
    if (b.what === 'payment') { const amount = int(b.amount, 'Amount', 1, x.total - x.paid); if (x.state === 'held') { must((x.paid + amount) * 5 >= x.total, 'The deposit is twenty percent'); run("UPDATE bookings SET state='confirmed', deposit=? WHERE id=?", amount, x.id); notify(x.email, `Confirmed: ${x.date}`, 'See you there.') } run('UPDATE bookings SET paid=paid+? WHERE id=?', amount, x.id) }
    else if (b.what === 'weather') { must(x.state === 'confirmed', 'Not confirmed', 409); must(x.date <= addDays(today(), 3), 'Call it within three days of the fete', 409); const note = str(b.note, 'What to tell them', 400); run('UPDATE bookings SET note=? WHERE id=?', note, x.id); notify(x.email, `Weather for ${x.date}`, note) }
    else if (b.what === 'run') { must(x.state === 'confirmed' && x.date <= today(), 'Not yet', 409); run("UPDATE bookings SET state='run' WHERE id=?", x.id) }
    else { must(b.what === 'release', 'Unknown action'); run("UPDATE bookings SET state='cancelled' WHERE id=?", x.id); notify(x.email, `Released: ${x.date}`, `Ring ${setting('phone')} if this is a surprise.`) }
    audit(user.name, `${b.what} ${x.ref}`)
  })

  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), grounds: GROUNDS, today: today(), items: all('SELECT name, kind, price, width, depth, power FROM attractions ORDER BY price') }))
  route('GET', '/api/public/check', 'anyone', ({ query, req }) => { limit('c:' + req.socket.remoteAddress, 60); const c = check(query); return { date: c.date, crewFree: c.crewFree, items: c.items.map((a) => ({ name: a.name, price: a.price, left: a.left })) } })
  route('POST', '/api/public/bookings', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/fete/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), crew: CREW, bookings: all("SELECT * FROM bookings WHERE state<>'cancelled' ORDER BY state='run', date").map(({ token, ...b }) => { const list = lines(b.id); return { ...b, items: list.map((l) => `${l.qty} × ${l.attraction}`), pitch: pitch(list), stale: b.state === 'held' && b.at < now().getTime() - 7 * 86400000 } }), attractions: all('SELECT * FROM attractions ORDER BY kind, name') }))
  route('POST', '/api/bookings/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/stock', 'staff', ({ body }) => { must(run('UPDATE attractions SET stock=? WHERE name=?', int(body.stock, 'Stock', 0, 50), String(body.name)).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_on_date', description: 'Stalls and rides free on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => check(a).items.map((x) => ({ name: x.name, left: x.left, pence: x.price })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Poppyfield Funfair Hire is running: http://localhost:${await build().listen()}`)
