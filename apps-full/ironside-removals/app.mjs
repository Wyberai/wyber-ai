// Ironside Removals: your sofa, unscratched. A list of what you have becomes a
// volume, the volume a van and crew, and that a price that does not change. The
// crew note the condition of things at both ends and the customer signs.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS moves(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, from_ TEXT NOT NULL, to_ TEXT NOT NULL, miles INTEGER NOT NULL, floors INTEGER NOT NULL, lift INTEGER NOT NULL, packing INTEGER NOT NULL, date TEXT NOT NULL, list TEXT NOT NULL, volume REAL NOT NULL, crew INTEGER NOT NULL, vans INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'quoted', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, move TEXT NOT NULL REFERENCES moves(id) ON DELETE CASCADE, end_ TEXT NOT NULL, item TEXT NOT NULL, condition TEXT NOT NULL, by_ TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS signs(move TEXT NOT NULL REFERENCES moves(id) ON DELETE CASCADE, end_ TEXT NOT NULL, name TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(move, end_));
`
// Cubic metres for each thing people most often have.
export const ITEMS = { Sofa: 1.8, Armchair: 0.9, 'Double bed and mattress': 1.6, 'Single bed': 0.9, Wardrobe: 1.5, 'Chest of drawers': 0.7, 'Dining table': 0.9, Chair: 0.25, 'Washing machine': 0.6, Fridge: 0.8, 'Television': 0.3, Desk: 0.8, Bookcase: 0.8, Bicycle: 0.5, Piano: 2.5, 'Packing box': 0.08 }
const ENDS = ['Collect', 'Deliver']
export function estimate(b, rates) {
  let volume = 0
  const list = {}
  for (const [name, size] of Object.entries(ITEMS)) { const n = Math.max(0, Math.min(300, Math.floor(Number(b.items?.[name]) || 0))); if (n) { list[name] = n; volume += n * size } }
  volume = Math.round(volume * 10) / 10
  const miles = Math.max(0, Math.min(800, Math.floor(Number(b.miles) || 0))), floors = Math.max(0, Math.min(30, Math.floor(Number(b.floors) || 0)))
  const vans = Math.max(1, Math.ceil(volume / 18)), crew = Math.max(vans * 2, list.Piano ? 3 : 2)
  const price = Math.round(rates.base * vans + volume * rates.metre + miles * rates.mile * vans + (b.lift ? 0 : floors * 1500) + (b.packing ? volume * 1800 : 0) + (list.Piano ? 9000 : 0))
  return { list, volume, vans, crew, price, miles, floors }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ironside-removals', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3317), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Ironside Removals', currency: 'GBP', phone: '01234 000000', vans: '3', base: '18000', metre: '1400', mile: '150' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone', 'vans', 'base', 'metre', 'mile'] })
  const today = () => isoDay(now())
  const rates = () => ({ base: Number(setting('base')), metre: Number(setting('metre')), mile: Number(setting('mile')) })
  const vansUsed = (date) => get("SELECT COALESCE(SUM(vans),0) n FROM moves WHERE date=? AND state IN ('booked','done')", date).n
  const room = (date, vans) => vansUsed(date) + vans <= Number(setting('vans'))
  const move = (mid) => { const m = get('SELECT * FROM moves WHERE id=?', String(mid)); must(m, 'Move not found', 404); return m }
  const view = (m) => ({ id: m.id, name: m.name, email: m.email, phone: m.phone, from: m.from_, to: m.to_, miles: m.miles, floors: m.floors, lift: !!m.lift, packing: !!m.packing, date: m.date, list: JSON.parse(m.list), volume: m.volume, crew: m.crew, vans: m.vans, price: m.price, state: m.state, notes: all('SELECT end_ AS end, item, condition, by_ FROM notes WHERE move=? ORDER BY rowid', m.id), signs: all('SELECT end_ AS end, name, at FROM signs WHERE move=?', m.id) })
  const quote = (b) => tx(() => {
    const e = estimate(b, rates()); must(e.volume > 0, 'Tell us what you have')
    const date = day(b.date); must(date > addDays(today(), 1), 'We need two clear days')
    must(e.vans <= Number(setting('vans')), 'That is more than our vans; please ring')
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO moves(id,token,name,email,phone,from_,to_,miles,floors,lift,packing,date,list,volume,crew,vans,price,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.from, 'Moving from', 200), str(b.to, 'Moving to', 200), e.miles, e.floors, b.lift ? 1 : 0, b.packing ? 1 : 0, date, JSON.stringify(e.list), e.volume, e.crew, e.vans, e.price, now().getTime())
    notify(mail, 'Your fixed quote', 'Accept it on your move page to take the date.')
    emit('quote.made', { date, volume: e.volume })
    return { token }
  })
  const accept = (m) => { must(m.state === 'quoted', 'Nothing to accept', 409); must(m.date > today(), 'That date has passed', 409); must(room(m.date, m.vans), 'The vans are full that day, please ring', 409); run("UPDATE moves SET state='booked' WHERE id=?", m.id); emit('move.booked', { date: m.date }) }
  const own = (token) => { const m = get('SELECT * FROM moves WHERE token=?', token); must(m, 'Not found', 404); return m }
  const theirs = (m) => { const { id: _, email: __, ...v } = view(m); return { firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), today: today(), free: m.state !== 'quoted' || room(m.date, m.vans), ...v } }

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), today: today(), items: ITEMS }))
  route('POST', '/api/public/estimate', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 300); const { list, ...e } = estimate(body, rates()); return e })
  route('POST', '/api/public/moves', 'anyone', ({ body, req }) => { limit('m:' + req.socket.remoteAddress, 8); return quote(body) })
  route('GET', '/api/public/move/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/move/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const m = own(params.token); tx(() => { if (body.what === 'accept') accept(m); else if (body.what === 'sign') { must(m.state === 'booked' && ENDS.includes(body.end) && m.date <= today(), 'Signing opens on the day', 409); must(get('SELECT 1 FROM notes WHERE move=? AND end_=?', m.id, body.end), 'The crew have not filled that list in yet', 409); must(!get('SELECT 1 FROM signs WHERE move=? AND end_=?', m.id, body.end), 'Already signed', 409); run('INSERT INTO signs VALUES(?,?,?,?)', m.id, body.end, str(body.name, 'Your name', 80), now().toISOString()) } else { must(body.what === 'cancel' && ['quoted', 'booked'].includes(m.state) && m.date > addDays(today(), 2), 'Within two days, please ring', 409); run("UPDATE moves SET state='cancelled' WHERE id=?", m.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), vans: Number(setting('vans')), rates: rates(), moves: all("SELECT * FROM moves WHERE state<>'cancelled' AND (date>=? OR state='booked') ORDER BY date", addDays(today(), -14)).map(view) }))
  route('POST', '/api/moves/:id/note', 'staff', ({ params, body, user }) => { const m = move(params.id); must(m.state === 'booked', 'Not a booked move', 409); must(ENDS.includes(body.end), 'Which end?'); must(!get('SELECT 1 FROM signs WHERE move=? AND end_=?', m.id, body.end), 'The customer has signed that list', 409); run('INSERT INTO notes VALUES(?,?,?,?,?,?)', id(), m.id, body.end, str(body.item, 'Item', 80), str(body.condition, 'Condition', 200), user.name) })
  route('POST', '/api/moves/:id/finish', 'staff', ({ params, user }) => { const m = move(params.id); must(m.state === 'booked' && m.date <= today(), 'Not yet', 409); must(get("SELECT COUNT(*) n FROM signs WHERE move=?", m.id).n === 2, 'Both ends need signing', 409); run("UPDATE moves SET state='done' WHERE id=?", m.id); audit(user.name, `finished ${m.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'van_diary', description: 'Booked moves by date with crew and vans needed. No names or addresses.', inputSchema: object({}), run: () => all("SELECT date, crew, vans, volume FROM moves WHERE state='booked' AND date>=? ORDER BY date", today()) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ironside Removals is running: http://localhost:${await build().listen()}`)
