// Cardigan Club: hand knits made to order. Each pattern takes knitter hours,
// the order book is only open while knitters have hours, measurements are kept
// with the order, a deposit buys the yarn, and progress is shown to the buyer.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS patterns(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, hours INTEGER NOT NULL, price INTEGER NOT NULL, grams INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS yarns(id TEXT PRIMARY KEY, colour TEXT UNIQUE NOT NULL, hex TEXT NOT NULL, grams INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS knitters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, weekly INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, pattern TEXT NOT NULL REFERENCES patterns(id), yarn TEXT NOT NULL REFERENCES yarns(id), name TEXT NOT NULL, email TEXT NOT NULL, chest INTEGER NOT NULL, length INTEGER NOT NULL, sleeve INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, deposit INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, knitter TEXT, progress INTEGER NOT NULL DEFAULT 0, due TEXT, at TEXT NOT NULL, seq INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cardigan-club', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3180), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { club: 'Cardigan Club', currency: 'USD', weeksOpen: '10', depositPercent: '40' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM patterns').length) { for (const [n, a, hrs, p, g] of [['Classic button cardigan', 'Ribbed cuffs, five horn buttons', 30, 18000, 600], ['Cable cardigan', 'Deep cables, shawl collar', 45, 26000, 800], ['Baby matinee jacket', 'Soft, washable, three buttons', 8, 6500, 150]]) run('INSERT INTO patterns(id,name,about,hours,price,grams) VALUES(?,?,?,?,?,?)', id(), n, a, hrs, p, g); for (const [c, x, g] of [['Oatmeal', '#cdbb98', 4000], ['Forest', '#33553d', 1800], ['Rust', '#a4502a', 900], ['Navy', '#22304f', 500]]) run('INSERT INTO yarns VALUES(?,?,?,?)', id(), c, x, g); for (const [n, w] of [['Brenda', 15], ['Yusuf', 10]]) run('INSERT INTO knitters(id,token,name,weekly) VALUES(?,?,?,?)', id(), id() + id(), n, w) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'weeksOpen', 'depositPercent'] })
  const today = () => isoDay(now())
  const weekly = () => get('SELECT COALESCE(SUM(weekly),0) n FROM knitters WHERE off=0').n
  // Hours still to knit across every live order.
  const backlog = () => all("SELECT p.hours, o.progress FROM orders o JOIN patterns p ON p.id=o.pattern WHERE o.state IN ('waiting for deposit','queued','knitting')").reduce((s, o) => s + (o.hours * (100 - o.progress)) / 100, 0)
  const weeksFor = (hours) => (weekly() ? Math.ceil((backlog() + hours) / weekly()) + 1 : Infinity)
  const stage = (hours = 30) => { const w = weeksFor(hours); return w <= Number(setting('weeksOpen')) ? 'taking orders' : w <= Number(setting('weeksOpen')) * 2 ? 'waitlist' : 'closed' }
  const yarn = (yid) => { const y = get('SELECT * FROM yarns WHERE id=?', String(yid)); must(y, 'Colour not found', 404); return y }
  const pattern = (pid) => { const p = get('SELECT * FROM patterns WHERE id=?', String(pid)); must(p, 'Pattern not found', 404); return p }
  const one = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }

  const order = (b) => tx(() => { const p = pattern(b.pattern), y = yarn(b.yarn); must(!p.off, 'That pattern is resting', 409); const st = stage(p.hours); must(st !== 'closed', 'The order book is closed for now', 409); const chest = int(b.chest, 'Chest (cm)', 30, 200), length = int(b.length, 'Length (cm)', 20, 120), sleeve = int(b.sleeve, 'Sleeve (cm)', 15, 90); must(y.grams >= p.grams, `Not enough ${y.colour} left for this one`, 409); const state = st === 'waitlist' ? 'waitlist' : 'waiting for deposit'; if (state !== 'waitlist') run('UPDATE yarns SET grams=grams-? WHERE id=?', p.grams, y.id); const due = state === 'waitlist' ? null : addDays(today(), 7 * weeksFor(p.hours)); const oid = id(), token = id() + id(), seq = get('SELECT COALESCE(MAX(seq),0)+1 n FROM orders').n, ref = 'CC' + (100 + seq), deposit = Math.round((p.price * Number(setting('depositPercent'))) / 100), to = email(b.email); run('INSERT INTO orders(id,token,ref,pattern,yarn,name,email,chest,length,sleeve,note,price,deposit,state,due,at,seq) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, p.id, y.id, str(b.name, 'Name', 60), to, chest, length, sleeve, text(b.note, 300), p.price, deposit, state, due, today(), seq); notify(to, state === 'waitlist' ? `${ref}: you are on the list` : `${ref}: send your deposit to start`, `/?order=${token}`); emit('order.placed', { ref, state }); return { token, ref, state, due } })
  const promote = () => { for (const o of all("SELECT * FROM orders WHERE state='waitlist' ORDER BY seq")) { const p = pattern(o.pattern), y = yarn(o.yarn); if (stage(p.hours) !== 'taking orders' || y.grams < p.grams) break; const due = addDays(today(), 7 * weeksFor(p.hours)); run('UPDATE yarns SET grams=grams-? WHERE id=?', p.grams, y.id); run("UPDATE orders SET state='waiting for deposit', due=? WHERE id=?", due, o.id); notify(o.email, `${o.ref}: a slot has opened`, `Send your deposit to start: /?order=${o.token}`) } }
  const cancel = (o, who) => tx(() => { must(['waitlist', 'waiting for deposit', 'queued'].includes(o.state), 'The knitting has started', 409); if (o.state !== 'waitlist') run('UPDATE yarns SET grams=grams+? WHERE id=?', pattern(o.pattern).grams, o.yarn); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id); audit(who, `${o.ref} cancelled, paid ${o.paid}`); promote() })
  const takeMoney = (oid, b, user) => tx(() => { const o = one(oid); must(!['cancelled', 'waitlist'].includes(o.state), 'Not taking money on that', 409); const amount = int(b.amount, 'Amount', 1, o.price - o.paid); run('UPDATE orders SET paid=paid+? WHERE id=?', amount, o.id); if (o.state === 'waiting for deposit' && o.paid + amount >= o.deposit) { run("UPDATE orders SET state='queued' WHERE id=?", o.id); notify(o.email, `${o.ref} is in the queue`, `Due about ${o.due}.`) } audit(user.name, `${o.ref} took ${amount}`) })
  const assign = (oid, b, user) => tx(() => { const o = one(oid); must(['queued', 'knitting'].includes(o.state), 'Not ready to knit', 409); const k = get('SELECT * FROM knitters WHERE id=? AND off=0', String(b.knitter)); must(k, 'Knitter not found', 404); run("UPDATE orders SET knitter=?, state='knitting' WHERE id=?", k.id, o.id); audit(user.name, `${o.ref} to ${k.name}`) })
  const progress = (k, b) => tx(() => { const o = one(b.order); must(o.knitter === k.id && o.state === 'knitting', 'Not on your needles', 404); const pct = int(b.progress, 'Progress', o.progress, 100); run('UPDATE orders SET progress=? WHERE id=?', pct, o.id); if (pct === 100) { run("UPDATE orders SET state='finished' WHERE id=?", o.id); notify(o.email, `${o.ref} is off the needles`, `Balance to send: ${((o.price - o.paid) / 100).toFixed(2)}. /?order=${o.token}`); emit('order.finished', { ref: o.ref }); promote() } })
  const post = (oid, b, user) => { const o = one(oid); must(o.state === 'finished', 'Not finished', 409); must(o.paid >= o.price, 'The balance is not paid', 409); const tracking = str(b.tracking, 'Tracking number', 60); run("UPDATE orders SET state='posted' WHERE id=?", o.id); notify(o.email, `${o.ref} is in the post`, `Tracking ${tracking}`); audit(user.name, `${o.ref} posted`) }

  const full = (o) => { const { token, ...rest } = o; return { ...rest, pattern_name: pattern(o.pattern).name, colour: yarn(o.yarn).colour, knitter_name: o.knitter ? get('SELECT name FROM knitters WHERE id=?', o.knitter)?.name : null, late: !!o.due && o.due < today() && ['queued', 'knitting'].includes(o.state) } }
  route('GET', '/api/studio', 'staff', () => ({ today: today(), currency: setting('currency'), book: stage(), weeks: weekly() ? weeksFor(30) : null, orders: all("SELECT * FROM orders WHERE state<>'cancelled' ORDER BY state='posted', seq").map(full), knitters: all('SELECT * FROM knitters ORDER BY name'), yarns: all('SELECT * FROM yarns ORDER BY colour'), patterns: all('SELECT * FROM patterns ORDER BY name') }))
  route('POST', '/api/orders/:id/pay', 'staff', ({ params, body, user }) => takeMoney(params.id, body, user))
  route('POST', '/api/orders/:id/assign', 'staff', ({ params, body, user }) => assign(params.id, body, user))
  route('POST', '/api/orders/:id/post', 'staff', ({ params, body, user }) => post(params.id, body, user))
  route('POST', '/api/orders/:id/cancel', 'staff', ({ params, user }) => cancel(one(params.id), user.name))
  route('POST', '/api/yarns', 'staff', ({ body }) => tx(() => { const hex = str(body.hex, 'Shade', 7); must(/^#[0-9a-f]{6}$/i.test(hex), 'A shade like #33553d'); run('INSERT INTO yarns VALUES(?,?,?,?) ON CONFLICT(colour) DO UPDATE SET hex=excluded.hex, grams=excluded.grams', id(), str(body.colour, 'Colour', 40), hex, int(body.grams, 'Grams', 0, 1e6)); promote() }))
  route('POST', '/api/knitters', 'owner', ({ body }) => tx(() => { run('INSERT INTO knitters(id,token,name,weekly,off) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET weekly=excluded.weekly, off=excluded.off', id(), id() + id(), str(body.name, 'Name', 60), int(body.weekly, 'Hours a week', 1, 80), body.off ? 1 : 0); promote() }))
  route('POST', '/api/patterns', 'owner', ({ body }) => { run('INSERT INTO patterns(id,name,about,hours,price,grams,off) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, hours=excluded.hours, price=excluded.price, grams=excluded.grams, off=excluded.off', id(), str(body.name, 'Pattern', 80), str(body.about, 'About', 200), int(body.hours, 'Hours', 1, 300), int(body.price, 'Price', 100, 1e7), int(body.grams, 'Grams', 20, 5000), body.off ? 1 : 0) })

  route('GET', '/api/public/book', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), depositPercent: Number(setting('depositPercent')), patterns: all('SELECT * FROM patterns WHERE off=0 ORDER BY price').map((p) => ({ id: p.id, name: p.name, about: p.about, price: p.price, grams: p.grams, stage: stage(p.hours), weeks: stage(p.hours) === 'taking orders' ? weeksFor(p.hours) : null })), yarns: all('SELECT id, colour, hex, grams FROM yarns WHERE grams>=150 ORDER BY colour') }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('knit:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => { const x = full(o); return { club: setting('club'), currency: setting('currency'), ref: x.ref, state: x.state, pattern: x.pattern_name, colour: x.colour, hex: yarn(o.yarn).hex, chest: x.chest, length: x.length, sleeve: x.sleeve, price: x.price, deposit: x.deposit, paid: x.paid, progress: x.progress, due: x.due, knitter: x.knitter_name, canCancel: ['waitlist', 'waiting for deposit', 'queued'].includes(x.state) } }
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })
  const knitter = (t) => { const k = get('SELECT * FROM knitters WHERE token=?', t); must(k, 'That link does not work', 404); return k }
  const needles = (k) => ({ club: setting('club'), name: k.name, orders: all("SELECT * FROM orders WHERE knitter=? AND state='knitting' ORDER BY due", k.id).map((o) => { const x = full(o); return { id: x.id, ref: x.ref, pattern: x.pattern_name, colour: x.colour, chest: x.chest, length: x.length, sleeve: x.sleeve, note: x.note, progress: x.progress, due: x.due } }) })
  route('GET', '/api/public/knitter/:token', 'anyone', ({ params }) => needles(knitter(params.token)))
  route('POST', '/api/public/knitter/:token', 'anyone', ({ params, body, req }) => { limit('needle:' + req.socket.remoteAddress, 60); progress(knitter(params.token), body); return needles(knitter(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'order_book', description: 'Whether orders are open and how long each pattern would take', inputSchema: object({}), run: () => all('SELECT * FROM patterns WHERE off=0').map((p) => ({ pattern: p.name, price: p.price, status: stage(p.hours), weeks: weekly() ? weeksFor(p.hours) : null })) },
    { name: 'late_knits', description: 'Orders past their due date', inputSchema: object({}), run: () => all("SELECT ref, due, progress FROM orders WHERE state IN ('queued','knitting') AND due<?", today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cardigan Club is running: http://localhost:${await build().listen()}`)
