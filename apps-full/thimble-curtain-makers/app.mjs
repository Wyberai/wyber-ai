// Thimble Curtain Makers: lined, weighted and hung. A home measure booked into a
// slot, a fabric working that turns window sizes into drops, widths and metres
// with pattern repeat, a quote, workroom stages and a fitting date.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, wants TEXT NOT NULL, measure_date TEXT NOT NULL, slot TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'measure', quote INTEGER, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, fit TEXT, at INTEGER NOT NULL, UNIQUE(measure_date, slot));
CREATE TABLE IF NOT EXISTS windows(id TEXT PRIMARY KEY, order_ TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, room TEXT NOT NULL, style TEXT NOT NULL, width REAL NOT NULL, drop_ REAL NOT NULL, fabric TEXT NOT NULL, fabric_width REAL NOT NULL, repeat_ REAL NOT NULL, per_metre INTEGER NOT NULL);
`
// Fullness is how much wider than the track the fabric is cut; make is labour.
export const STYLES = { 'Pencil pleat': { fullness: 2.2, hem: 30, make: 6500, lining: true }, 'Wave heading': { fullness: 2.1, hem: 30, make: 8000, lining: true }, 'Roman blind': { fullness: 1, hem: 25, make: 7500, lining: true }, 'Roller blind': { fullness: 1, hem: 20, make: 3500, lining: false }, 'Window seat': { fullness: 1.1, hem: 10, make: 9000, lining: false }, 'Cushion set': { fullness: 1.2, hem: 8, make: 4500, lining: false }, 'Track fitting': { fullness: 0, hem: 0, make: 4000, lining: false }, 'Alterations': { fullness: 0, hem: 0, make: 3500, lining: false } }
export const SLOTS = ['09:00', '11:00', '14:00', '16:00']
const LINING_PER_METRE = 900, STAGES = ['cutting', 'sewing', 'ready']
// Sizes in centimetres. Each drop is rounded up to a whole pattern repeat.
export function working(w) {
  const s = STYLES[w.style]; if (!s.fullness) return { widths: 0, cut: 0, metres: 0, total: s.make }
  const widths = Math.max(1, Math.ceil(w.width * s.fullness / w.fabric_width))
  const raw = w.drop_ + s.hem, cut = w.repeat_ > 0 ? Math.ceil(raw / w.repeat_) * w.repeat_ : raw
  const metres = Math.ceil(widths * cut / 10) / 10
  return { widths, cut, metres, total: Math.round(metres * (w.per_metre + (s.lining ? LINING_PER_METRE : 0))) + s.make * (s.fullness > 1.5 ? widths : 1) }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'thimble-curtain-makers', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3389), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { workroom: 'Thimble Curtain Makers', currency: 'GBP', phone: '01234 000000', sequence: '600' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['workroom', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const order = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Not found', 404); return o }
  const windows = (o) => all('SELECT * FROM windows WHERE order_=? ORDER BY rowid', o.id).map((w) => ({ ...w, ...working(w) }))
  const slots = (date) => { const d = day(date); must(d > today() && d <= addDays(today(), 60), 'A date in the next two months'); if (new Date(d + 'T12:00:00').getDay() === 0) return []; return SLOTS.filter((s) => !get("SELECT 1 FROM orders WHERE measure_date=? AND slot=?", d, s)) }
  const book = (b) => tx(() => { must(slots(b.date).includes(b.slot), 'That time has gone', 409); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email); run('INSERT INTO orders(id,token,ref,name,email,phone,address,wants,measure_date,slot,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, `TC-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), str(b.wants, 'What are we measuring for', 400), b.date, b.slot, now().getTime()); notify(mail, `We measure on ${b.date} at ${b.slot}`, `/?job=${token}`); emit('measure.booked', { date: b.date }); return { token } })
  const quoteOf = (o) => windows(o).reduce((n, w) => n + w.total, 0)
  const move = (oid, b, user) => tx(() => {
    const o = order(oid); must(!['fitted', 'dropped'].includes(o.state), 'Closed', 409)
    const open = ['measure', 'quoted'].includes(o.state)
    if (b.what === 'window') { must(open, 'Already being made', 409); must(Object.hasOwn(STYLES, b.style), 'Which style?'); const num = (v, name, min, max) => { const n = Number(v); must(n >= min && n <= max, name); return n }; run('INSERT INTO windows VALUES(?,?,?,?,?,?,?,?,?,?)', id(), o.id, str(b.room, 'Which window', 80), b.style, num(b.width, 'Width in cm', 10, 1000), num(b.drop, 'Drop in cm', 10, 600), text(b.fabric, 80), num(b.fabric_width || 137, 'Fabric width in cm', 50, 320), num(b.repeat || 0, 'Pattern repeat in cm', 0, 150), int(b.per_metre || 0, 'Price per metre', 0, 1e6)); run("UPDATE orders SET state='measure', quote=NULL WHERE id=?", o.id) }
    else if (b.what === 'unwindow') { must(open, 'Already being made', 409); must(run('DELETE FROM windows WHERE id=? AND order_=?', String(b.window), o.id).changes, 'Not found', 404); run("UPDATE orders SET state='measure', quote=NULL WHERE id=?", o.id) }
    else if (b.what === 'quote') { must(o.state === 'measure' && windows(o).length, 'Measure the windows first', 409); run("UPDATE orders SET state='quoted', quote=? WHERE id=?", quoteOf(o), o.id); notify(o.email, `${o.ref}: your quote`, 'See the working on your page.') }
    else if (b.what === 'payment') { must(o.quote && o.state !== 'measure', 'No quote yet', 409); const amount = int(b.amount, 'Amount', 1, o.quote - o.paid); if (o.state === 'accepted') { must((o.paid + amount) * 2 >= o.quote, 'The deposit is half'); run("UPDATE orders SET state='cutting' WHERE id=?", o.id) } else must(o.state !== 'quoted', 'Waiting for the customer to accept', 409); run('UPDATE orders SET paid=paid+? WHERE id=?', amount, o.id) }
    else if (b.what === 'advance') { const next = STAGES[STAGES.indexOf(o.state) + 1]; must(STAGES.includes(o.state) && next, 'Not at that stage', 409); run('UPDATE orders SET state=? WHERE id=?', next, o.id); if (next === 'ready') notify(o.email, `${o.ref} is made`, 'We will arrange fitting.') }
    else if (b.what === 'fit') { must(o.state === 'ready', 'Not made yet', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run('UPDATE orders SET fit=? WHERE id=?', date, o.id); notify(o.email, `Fitting ${date}`, 'Please clear the window sills.') }
    else if (b.what === 'fitted') { must(o.state === 'ready' && o.fit && o.fit <= today(), 'Not fitting day', 409); must(o.paid >= o.quote, 'Take the balance first', 409); run("UPDATE orders SET state='fitted' WHERE id=?", o.id) }
    else { must(b.what === 'drop' && !o.paid, 'Money has been taken', 409); run("UPDATE orders SET state='dropped', measure_date=measure_date || ' ' || id WHERE id=?", o.id) }
    audit(user.name, `${b.what} ${o.ref}`)
  })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => ({ workroom: setting('workroom'), phone: setting('phone'), currency: setting('currency'), ref: o.ref, address: o.address, date: o.measure_date.slice(0, 10), slot: o.slot, state: o.state, quote: o.quote, paid: o.paid, fit: o.fit, windows: o.quote ? windows(o).map((w) => ({ room: w.room, style: w.style, width: w.width, drop: w.drop_, fabric: w.fabric, widths: w.widths, cut: w.cut, metres: w.metres, total: w.total })) : [] })

  route('GET', '/api/public/workroom', 'anyone', () => ({ workroom: setting('workroom'), phone: setting('phone'), today: today(), styles: Object.keys(STYLES) }))
  route('GET', '/api/public/slots', 'anyone', ({ query, req }) => { limit('s:' + req.socket.remoteAddress, 60); return slots(query.date) })
  route('POST', '/api/public/measures', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token/accept', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const o = own(params.token); must(o.state === 'quoted', 'Nothing to accept', 409); run("UPDATE orders SET state='accepted' WHERE id=?", o.id); emit('quote.accepted', { ref: o.ref }) }); return theirs(own(params.token)) })
  route('GET', '/api/workroom', 'staff', () => ({ today: today(), currency: setting('currency'), styles: Object.keys(STYLES), orders: all("SELECT * FROM orders WHERE state<>'dropped' ORDER BY state='fitted', measure_date, slot").map(({ token, ...o }) => ({ ...o, windows: windows(o), working: quoteOf(o) })) }))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'fabric_working', description: 'Widths, cut drop and metres for a window, in centimetres', inputSchema: object({ style: { type: 'string', enum: Object.keys(STYLES) }, width: { type: 'number' }, drop: { type: 'number' }, fabric_width: { type: 'number' }, repeat: { type: 'number' } }, ['style', 'width', 'drop']), run: (a) => { must(Object.hasOwn(STYLES, a.style) && a.width > 0 && a.drop > 0, 'Check the style and sizes'); const { widths, cut, metres } = working({ style: a.style, width: a.width, drop_: a.drop, fabric_width: a.fabric_width > 0 ? a.fabric_width : 137, repeat_: a.repeat > 0 ? a.repeat : 0, per_metre: 0 }); return { widths, cut_cm: cut, metres } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Thimble Curtain Makers is running: http://localhost:${await build().listen()}`)
