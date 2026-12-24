// Sable Tailoring: made to your shoulders, not a chart. Measurements recorded
// and kept, two fittings before anything is finished, cloth and stage tracked,
// deposit to cut and balance on collection.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(email TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, measures TEXT NOT NULL DEFAULT '{}', measured TEXT);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, email TEXT NOT NULL REFERENCES clients(email), garment TEXT NOT NULL, occasion TEXT NOT NULL, wanted TEXT, fitting TEXT, time TEXT, stage TEXT NOT NULL DEFAULT 'consult', cloth TEXT NOT NULL DEFAULT '', price INTEGER, paid INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS history(orderid TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, stage TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL);
`
export const GARMENTS = ['Two piece suit', 'Three piece', 'Sport jacket', 'Trousers', 'Waistcoat', 'Shirt', 'Overcoat', 'Remodelling']
export const MEASURES = ['chest', 'waist', 'hips', 'shoulder', 'sleeve', 'back', 'inside leg', 'neck']
export const STAGES = ['consult', 'measured', 'cutting', 'basted', 'finishing', 'ready', 'collected']
const TIMES = ['10:00', '11:30', '14:00', '15:30']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sable-tailoring', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3353), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { shop: 'Sable Tailoring', currency: 'GBP', weeks: '8' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'weeks'] })
  const today = () => isoDay(now())
  const slots = () => { const out = []; for (let i = 1; out.length < 20 && i < 40; i++) { const date = addDays(today(), i); if ([0, 1].includes(new Date(date + 'T12:00:00').getDay())) continue; for (const time of TIMES) if (!get("SELECT 1 FROM orders WHERE fitting=? AND time=? AND stage<>'collected'", date, time)) out.push({ date, time }) } return out }
  const free = (date, time) => must(slots().some((s) => s.date === date && s.time === time), 'That time has gone', 409)
  const order = (oid) => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404); return o }
  const client = (mail) => get('SELECT * FROM clients WHERE email=?', mail)
  const history = (o) => all('SELECT stage, date, note FROM history WHERE orderid=? ORDER BY rowid', o.id)
  const enquire = (b) => tx(() => { must(GARMENTS.includes(b.garment), 'What are we making?'); free(b.date, b.time); const mail = email(b.email), token = id() + id(); const wanted = b.wanted ? day(b.wanted) : null; if (!client(mail)) run('INSERT INTO clients(email,name,phone) VALUES(?,?,?)', mail, str(b.name, 'Your name', 80), str(b.phone, 'Phone', 30)); run('INSERT INTO orders(id,token,email,garment,occasion,wanted,fitting,time,at) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, mail, b.garment, str(b.occasion, 'What is it for', 300), wanted, b.date, b.time, now().getTime()); notify(mail, `${b.date} at ${b.time}`, `Come and talk cloth. Your page: /?order=${token}`); emit('fitting.booked', { date: b.date }); return { token } })
  const advance = (o, stage, note) => { run('UPDATE orders SET stage=?, fitting=NULL, time=NULL WHERE id=?', stage, o.id); run('INSERT INTO history VALUES(?,?,?,?)', o.id, stage, today(), note) }
  const move = (oid, b, user) => tx(() => {
    const o = order(oid)
    must(o.stage !== 'collected', 'Collected', 409)
    if (b.what === 'measure') { const m = {}; for (const k of MEASURES) if (b.measures?.[k] !== undefined && b.measures[k] !== '') { const n = Number(b.measures[k]); must(Number.isFinite(n) && n >= 10 && n <= 250, `${k} in centimetres, 10 to 250`); m[k] = n } must(Object.keys(m).length >= 4, 'Take at least four measurements'); run('UPDATE clients SET measures=?, measured=? WHERE email=?', JSON.stringify(m), today(), o.email); if (o.stage === 'consult') advance(o, 'measured', 'Measured') }
    else if (b.what === 'quote') { must(['consult', 'measured'].includes(o.stage), 'The cloth is cut', 409); run('UPDATE orders SET cloth=?, price=? WHERE id=?', str(b.cloth, 'Cloth', 200), int(b.price, 'Price', Math.max(1, o.paid), 1e8), o.id); notify(o.email, 'Your price', 'Half to cut, half when you collect.') }
    else if (b.what === 'payment') { must(o.price, 'Quote first', 409); run('UPDATE orders SET paid=paid+? WHERE id=?', int(b.amount, 'Amount', 1, o.price - o.paid), o.id) }
    else if (b.what === 'note') run('UPDATE orders SET notes=? WHERE id=?', text(b.notes, 2000), o.id)
    else {
      must(b.what === 'next', 'Unknown action')
      const next = STAGES[STAGES.indexOf(o.stage) + 1]
      must(next && next !== 'measured', 'Record measurements first', 409)
      if (next === 'cutting') must(o.price && o.paid * 2 >= o.price, 'Half is needed before cutting', 409)
      if (next === 'collected') must(o.paid === o.price, 'Balance owing', 409)
      // The second fitting is never skipped: basted, then finishing only with its notes.
      if (next === 'finishing') must(str(b.note, 'What changed at the basted fitting', 500), 'Note the fitting')
      advance(o, next, text(b.note, 500))
      if (next === 'basted') notify(o.email, 'Ready for your basted fitting', 'Choose a time on your page.')
      if (next === 'ready') notify(o.email, 'Ready to collect', 'Choose a time for the final press and try-on.')
    }
    audit(user.name, `${b.what} ${o.email}`)
  })
  const own = (token) => { const o = get('SELECT * FROM orders WHERE token=?', token); must(o, 'Not found', 404); return o }
  const theirs = (o) => ({ shop: setting('shop'), currency: setting('currency'), name: client(o.email).name, garment: o.garment, stage: o.stage, cloth: o.cloth, price: o.price, paid: o.paid, fitting: o.fitting, time: o.time, history: history(o), canBook: ['consult', 'basted', 'ready'].includes(o.stage) && !o.fitting, slots: ['consult', 'basted', 'ready'].includes(o.stage) && !o.fitting ? slots() : [] })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), weeks: Number(setting('weeks')), garments: GARMENTS, slots: slots() }))
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/order/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const o = own(params.token); tx(() => { if (body.what === 'book') { must(['consult', 'basted', 'ready'].includes(o.stage) && !o.fitting, 'Nothing to book now', 409); free(body.date, body.time); run('UPDATE orders SET fitting=?, time=? WHERE id=?', body.date, body.time, o.id) } else { must(body.what === 'unbook' && o.fitting > today(), 'Please ring us', 409); run('UPDATE orders SET fitting=NULL, time=NULL WHERE id=?', o.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', () => { const t = today(); return { today: t, currency: setting('currency'), stages: STAGES, measures: MEASURES, orders: all("SELECT o.*, c.name, c.phone, c.measures, c.measured FROM orders o JOIN clients c ON c.email=o.email WHERE o.stage<>'collected' ORDER BY COALESCE(o.wanted,'9999'), o.at").map(({ token, ...o }) => ({ ...o, measures: JSON.parse(o.measures), history: history(o), tight: !!o.wanted && o.wanted < addDays(t, 21) && !['ready'].includes(o.stage) })) } })
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'fitting_diary', description: 'Booked fittings by date. No client details.', inputSchema: object({}), run: () => all("SELECT fitting date, time, garment, stage FROM orders WHERE fitting>=? ORDER BY fitting, time", today()) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sable Tailoring is running: http://localhost:${await build().listen()}`)
