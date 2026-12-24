// Larch Hill Retreat: three days of nothing urgent. Themed weekends with twelve
// beds in single and shared rooms, meal needs collected once, a waiting list
// that moves up by itself, and gift vouchers that pay for a stay.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS retreats(id TEXT PRIMARY KEY, title TEXT NOT NULL, theme TEXT NOT NULL, arrive TEXT NOT NULL, nights INTEGER NOT NULL, single INTEGER NOT NULL, shared INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS guests(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, retreat TEXT NOT NULL REFERENCES retreats(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, room TEXT NOT NULL, diet TEXT NOT NULL, price INTEGER NOT NULL, voucher INTEGER NOT NULL DEFAULT 0, code TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS vouchers(code TEXT PRIMARY KEY, amount INTEGER NOT NULL, balance INTEGER NOT NULL, buyer TEXT NOT NULL, email TEXT NOT NULL, forname TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, date TEXT NOT NULL);
`
export const THEMES = ['Writing', 'Walking', 'Rest']
export const BEDS = { single: 4, shared: 8 }
const DEPOSIT = 0.25
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'larch-hill-retreat', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3374), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => {
    defaults(run, { house: 'Larch Hill Retreat', currency: 'GBP', phone: '01234 000000' })
    if (!get('SELECT 1 FROM retreats LIMIT 1')) { const t = isoDay((options.now ?? (() => new Date()))()); for (const [n, title, theme, single, shared] of [[30, 'Writers weekend', 'Writing', 46000, 34000], [58, 'Walking retreat', 'Walking', 42000, 31000], [86, 'Silent days', 'Rest', 38000, 26000]]) run('INSERT INTO retreats(id,title,theme,arrive,nights,single,shared) VALUES(?,?,?,?,?,?,?)', id(), title, theme, addDays(t, n), 2, single, shared) }
  } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['house', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const retreat = (rid) => { const r = get('SELECT * FROM retreats WHERE id=? AND cancelled=0', String(rid)); must(r, 'Not found', 404); return r }
  const left = (r, room) => BEDS[room] - get("SELECT COUNT(*) n FROM guests WHERE retreat=? AND room=? AND state='booked'", r.id, room).n
  const open = () => all('SELECT * FROM retreats WHERE cancelled=0 AND arrive>? ORDER BY arrive', today()).map((r) => ({ ...r, singleLeft: left(r, 'single'), sharedLeft: left(r, 'shared') }))
  const reserve = (b) => tx(() => {
    const r = retreat(b.retreat); must(r.arrive > today(), 'That weekend has started', 409)
    must(Object.hasOwn(BEDS, b.room), 'Single or shared room'); const mail = email(b.email)
    must(!get("SELECT 1 FROM guests WHERE retreat=? AND lower(email)=lower(?) AND state<>'cancelled'", r.id, mail), 'You already have a place', 409)
    const state = left(r, b.room) > 0 ? 'booked' : 'waiting', price = r[b.room]
    let voucher = 0
    const code = text(b.voucher, 20).toUpperCase()
    if (code && state === 'booked') { const v = get('SELECT * FROM vouchers WHERE code=? AND active=1', code); must(v && v.balance > 0, 'That voucher is not valid', 409); voucher = Math.min(v.balance, price); run('UPDATE vouchers SET balance=balance-? WHERE code=?', voucher, code) }
    const token = id() + id()
    run('INSERT INTO guests(id,token,retreat,name,email,phone,room,diet,price,voucher,code,state,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, r.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.room, text(b.diet, 300), price, voucher, voucher ? code : '', state, now().getTime())
    notify(mail, state === 'booked' ? `${r.title}, ${r.arrive}` : `Waiting list, ${r.title}`, `Your page: /?stay=${token}`); emit('place.' + state, { retreat: r.title }); return { token, state }
  })
  const cancel = (g) => { must(g.state !== 'cancelled', 'Already cancelled', 409); const r = retreat(g.retreat); run("UPDATE guests SET state='cancelled' WHERE id=?", g.id); if (g.voucher) run('UPDATE vouchers SET balance=balance+? WHERE code=?', g.voucher, g.code)
    if (g.state === 'booked') { const next = get("SELECT * FROM guests WHERE retreat=? AND room=? AND state='waiting' ORDER BY at, rowid", r.id, g.room); if (next) { run("UPDATE guests SET state='booked' WHERE id=?", next.id); notify(next.email, `A bed is yours: ${r.title}`, 'Pay the deposit to keep it.') } } }
  const own = (token) => { const g = get('SELECT * FROM guests WHERE token=?', token); must(g, 'Not found', 404); return g }
  const theirs = (g) => { const r = get('SELECT * FROM retreats WHERE id=?', g.retreat); const due = g.price - g.voucher - g.paid; return { house: setting('house'), phone: setting('phone'), currency: setting('currency'), name: g.name, title: r.title, arrive: r.arrive, nights: r.nights, room: g.room, diet: g.diet, state: r.cancelled ? 'cancelled' : g.state, price: g.price, voucher: g.voucher, paid: g.paid, due, deposit: Math.max(0, Math.round(g.price * DEPOSIT) - g.voucher - g.paid), balanceBy: addDays(r.arrive, -14) } }

  route('GET', '/api/public/house', 'anyone', () => ({ house: setting('house'), phone: setting('phone'), currency: setting('currency'), retreats: open().map(({ cancelled, ...r }) => r) }))
  route('POST', '/api/public/guests', 'anyone', ({ body, req }) => { limit('g:' + req.socket.remoteAddress, 20); return reserve(body) })
  route('POST', '/api/public/vouchers', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); const amount = int(body.amount, 'Amount', 2000, 100000), code = 'LH-' + id().slice(0, 8).toUpperCase(), mail = email(body.email); run('INSERT INTO vouchers(code,amount,balance,buyer,email,forname,date) VALUES(?,?,?,?,?,?,?)', code, amount, amount, str(body.name, 'Your name', 80), mail, str(body.forname, 'Who is it for', 80), today()); notify(mail, 'Your gift voucher', 'The code is sent once payment arrives.'); return { ok: true } })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/stay/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => cancel(own(params.token))); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), themes: THEMES, retreats: open().map((r) => ({ ...r, guests: all("SELECT id,name,email,phone,room,diet,price,voucher,paid,state FROM guests WHERE retreat=? AND state<>'cancelled' ORDER BY state, at", r.id) })), vouchers: all('SELECT * FROM vouchers ORDER BY active, rowid DESC LIMIT 30') }))
  route('POST', '/api/retreats', 'staff', ({ body, user }) => { must(THEMES.includes(body.theme), 'Choose a theme'); const arrive = day(body.arrive); must(arrive > today(), 'A future date'); const nights = int(body.nights, 'Nights', 1, 7); must(!all('SELECT arrive, nights FROM retreats WHERE cancelled=0').some((r) => arrive < addDays(r.arrive, r.nights) && r.arrive < addDays(arrive, nights)), 'The house is taken then', 409); run('INSERT INTO retreats(id,title,theme,arrive,nights,single,shared) VALUES(?,?,?,?,?,?,?)', id(), str(body.title, 'Title', 80), body.theme, arrive, nights, int(body.single, 'Single price', 100, 1e7), int(body.shared, 'Shared price', 100, 1e7)); audit(user.name, `added ${body.title}`) })
  route('POST', '/api/guests/:id', 'staff', ({ params, body, user }) => tx(() => { const g = get('SELECT * FROM guests WHERE id=?', params.id); must(g, 'Not found', 404); if (body.what === 'payment') { must(g.state === 'booked', 'Not booked', 409); run('UPDATE guests SET paid=paid+? WHERE id=?', int(body.amount, 'Amount', 1, g.price - g.voucher - g.paid), g.id) } else { must(body.what === 'cancel', 'Unknown action'); cancel(g) } audit(user.name, `${body.what} ${g.name}`) }))
  route('POST', '/api/vouchers/:code', 'staff', ({ params }) => tx(() => { const v = get('SELECT * FROM vouchers WHERE code=? AND active=0', params.code); must(v, 'Nothing to activate', 409); run('UPDATE vouchers SET active=1 WHERE code=?', v.code); notify(v.email, `Voucher for ${v.forname}`, `Code ${v.code}`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'weekends', description: 'Coming retreats with beds left and prices in pence', inputSchema: object({}), run: () => open().map(({ id: _, cancelled, ...r }) => r) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Larch Hill Retreat is running: http://localhost:${await build().listen()}`)
