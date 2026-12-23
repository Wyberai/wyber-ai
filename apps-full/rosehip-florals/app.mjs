// Rosehip Florals: seasonal stems, never wrapped in plastic. Each arrangement is
// offered only in the months its flowers grow, the bench has a daily limit,
// weekly orders repeat, and the delivery run is a list in postcode order.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, price INTEGER NOT NULL, effort INTEGER NOT NULL, notice INTEGER NOT NULL, months TEXT NOT NULL, stems TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, piece TEXT NOT NULL REFERENCES pieces(id), name TEXT NOT NULL, email TEXT NOT NULL, to_name TEXT NOT NULL, address TEXT NOT NULL, postcode TEXT NOT NULL, occasion TEXT NOT NULL, message TEXT NOT NULL, price INTEGER NOT NULL, every INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'on', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drops(id TEXT PRIMARY KEY, order_ TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, date TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'due', UNIQUE(order_, date));
`
const ALL = '1,2,3,4,5,6,7,8,9,10,11,12'
const PIECES = [['Bridal bouquet', 'Weddings', 16500, 5, 14, ALL, 'Garden roses or ranunculus, foliage'], ['Table jars', 'Weddings', 2500, 1, 5, ALL, 'Whatever is best that week'], ['Arch dressing', 'Weddings', 48000, 12, 14, '4,5,6,7,8,9', 'Delphinium, roses, jasmine'], ['Weekly desk flowers', 'Weekly', 2800, 1, 2, ALL, 'Three kinds of stem'], ['Funeral tribute', 'Events', 9500, 4, 2, ALL, 'Seasonal whites'], ['Gift posy', 'Events', 3500, 1, 1, ALL, 'A small tied handful'], ['Restaurant vases', 'Weekly', 12000, 3, 3, ALL, 'Long stems for six vases'], ['Wreath workshop', 'Events', 6500, 6, 7, '11,12', 'Spruce, hips and dried grasses']]
const BENCH = 24
export const seasonal = (piece, date) => piece.months.split(',').includes(String(Number(date.slice(5, 7))))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'rosehip-florals', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3316), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { studio: 'Rosehip Florals', currency: 'GBP', delivery: '600' }); if (!get('SELECT 1 FROM pieces LIMIT 1')) for (const p of PIECES) run('INSERT INTO pieces VALUES(?,?,?,?,?,?,?,?)', id(), ...p) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'delivery'] })
  const today = () => isoDay(now())
  const piece = (pid) => { const p = get('SELECT * FROM pieces WHERE id=?', String(pid)); must(p, 'Choose an arrangement', 404); return p }
  // The bench holds a fixed amount of work each day; Sundays are closed.
  const load = (date) => get("SELECT COALESCE(SUM(p.effort),0) n FROM drops d JOIN orders o ON o.id=d.order_ JOIN pieces p ON p.id=o.piece WHERE d.date=? AND d.state<>'skipped' AND o.state='on'", date).n
  const can = (p, date) => date >= addDays(today(), p.notice) && new Date(date + 'T12:00:00').getDay() !== 0 && seasonal(p, date) && load(date) + p.effort <= BENCH
  // Weekly orders keep four weeks of drops ahead while their flowers are in season.
  const roll = () => { for (const o of all("SELECT o.id, o.every, p.months FROM orders o JOIN pieces p ON p.id=o.piece WHERE o.state='on' AND o.every>0")) { let last = get('SELECT MAX(date) d FROM drops WHERE order_=?', o.id).d; while (last && addDays(last, o.every) <= addDays(today(), 28)) { last = addDays(last, o.every); if (seasonal(o, last)) run('INSERT OR IGNORE INTO drops(id,order_,date) VALUES(?,?,?)', id(), o.id, last); else break } } }
  const order = (b) => tx(() => {
    const p = piece(b.piece), date = day(b.date); must(date <= addDays(today(), 400), 'Too far ahead')
    must(seasonal(p, date), `${p.name} is not in season then`)
    must(can(p, date), date < addDays(today(), p.notice) ? `We need ${p.notice} days for that` : 'The bench is full that day', 409)
    const every = p.kind === 'Weekly' && b.weekly ? 7 : 0
    const price = p.price + (b.collect ? 0 : Number(setting('delivery')))
    const token = id() + id(), oid = id(), mail = email(b.email)
    run('INSERT INTO orders(id,token,piece,name,email,to_name,address,postcode,occasion,message,price,every,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', oid, token, p.id, str(b.name, 'Your name', 80), mail, b.collect ? 'Collection' : str(b.to_name, 'Who it is for', 80), b.collect ? '' : str(b.address, 'Address', 200), b.collect ? '' : str(b.postcode, 'Postcode', 12).toUpperCase(), text(b.occasion, 120), text(b.message, 200), price, every, now().getTime())
    run('INSERT INTO drops(id,order_,date) VALUES(?,?,?)', id(), oid, date)
    roll()
    notify(mail, `${p.name} for ${date}`, 'Thank you. We will cut what is best.')
    emit('order.placed', { piece: p.name, date })
    return { token }
  })
  const own = (token) => { const o = get('SELECT o.*, p.name piece_name, p.stems FROM orders o JOIN pieces p ON p.id=o.piece WHERE o.token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => { roll(); return { studio: setting('studio'), currency: setting('currency'), today: today(), piece: o.piece_name, stems: o.stems, to: o.to_name, address: o.address, message: o.message, price: o.price, weekly: !!o.every, state: o.state, drops: all('SELECT id, date, state FROM drops WHERE order_=? ORDER BY date', o.id).map((d) => ({ ...d, can_skip: !!o.every && d.state === 'due' && d.date > addDays(today(), 2) })) } }

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), today: today(), delivery: Number(setting('delivery')), pieces: all('SELECT * FROM pieces ORDER BY rowid') }))
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 10); return order(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const o = own(params.token); if (body.what === 'skip') { const d = get('SELECT * FROM drops WHERE id=? AND order_=?', String(body.drop), o.id); must(o.every && d && d.state === 'due' && d.date > addDays(today(), 2), 'Too late to skip that one', 409); run("UPDATE drops SET state='skipped' WHERE id=?", d.id) } else { must(body.what === 'stop' && o.every && o.state === 'on', 'Unknown action', 409); run("UPDATE orders SET state='stopped' WHERE id=?", o.id); run("DELETE FROM drops WHERE order_=? AND state='due' AND date>?", o.id, addDays(today(), 2)) } return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', ({ query }) => { roll(); const date = query.date ? day(query.date) : today(); const rows = all("SELECT d.id, d.state, o.id order_, o.name, o.to_name, o.address, o.postcode, o.occasion, o.message, o.paid, o.price, o.every, p.name piece, p.stems, p.effort FROM drops d JOIN orders o ON o.id=d.order_ JOIN pieces p ON p.id=o.piece WHERE d.date=? AND d.state<>'skipped' AND (o.state='on' OR d.state='delivered') ORDER BY o.postcode, o.name", date); return { today: today(), date, currency: setting('currency'), load: load(date), bench: BENCH, drops: rows, ahead: Array.from({ length: 14 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, load: load(d) })), pieces: all('SELECT * FROM pieces ORDER BY rowid') } })
  route('POST', '/api/drops/:id', 'staff', ({ params, body, user }) => { const d = get('SELECT * FROM drops WHERE id=?', params.id); must(d, 'Not found', 404); must(['made', 'delivered'].includes(body.state), 'Unknown state'); must(body.state === 'made' ? d.state === 'due' : d.state === 'made', `It is ${d.state}`, 409); run('UPDATE drops SET state=? WHERE id=?', body.state, d.id); if (body.state === 'delivered') { const o = get('SELECT email, to_name FROM orders WHERE id=?', d.order_); notify(o.email, 'Delivered', `Your flowers reached ${o.to_name}.`) } audit(user.name, `${body.state} drop`) })
  route('POST', '/api/orders/:id/paid', 'staff', ({ params }) => { must(run('UPDATE orders SET paid=1-paid WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/pieces/:id', 'owner', ({ params, body }) => { const months = String(body.months).split(',').map((m) => Number(m.trim())).filter((m) => m >= 1 && m <= 12); must(months.length, 'Months as numbers, 1 to 12'); must(run('UPDATE pieces SET price=?, months=?, stems=? WHERE id=?', int(body.price, 'Price', 0, 1e8), [...new Set(months)].join(','), str(body.stems, 'Stems', 200), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'flower_week', description: 'Arrangements due each day for a week, with bench load. No addresses or messages.', inputSchema: object({}), run: () => { roll(); return Array.from({ length: 7 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, load: `${load(d)}/${BENCH}`, pieces: all("SELECT p.name FROM drops x JOIN orders o ON o.id=x.order_ JOIN pieces p ON p.id=o.piece WHERE x.date=? AND x.state<>'skipped' AND o.state='on'", d).map((r) => r.name) })) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Rosehip Florals is running: http://localhost:${await build().listen()}`)
