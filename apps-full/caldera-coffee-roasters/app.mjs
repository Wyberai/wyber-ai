// Caldera Coffee Roasters: roasted on Monday, with you by Friday. A supply that
// repeats weekly, fortnightly or monthly, can be skipped or paused any time
// before roasting, and a Monday roast sheet worked out from who is due.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS coffees(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, farm TEXT NOT NULL, brew TEXT NOT NULL, price INTEGER NOT NULL, green INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS supplies(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, kind TEXT NOT NULL, coffee TEXT NOT NULL REFERENCES coffees(id), bags INTEGER NOT NULL, every INTEGER NOT NULL, next TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'on');
CREATE TABLE IF NOT EXISTS parcels(id TEXT PRIMARY KEY, supply TEXT NOT NULL REFERENCES supplies(id) ON DELETE CASCADE, roasted TEXT NOT NULL, coffee TEXT NOT NULL, bags INTEGER NOT NULL, total INTEGER NOT NULL, sent TEXT, paid TEXT, UNIQUE(supply, roasted));
`
const COFFEES = [['House blend', 'Two farms in Huila, Colombia', '17 g to 260 g, three minutes', 850, 24000], ['Single origin', 'Washing station in Yirgacheffe, Ethiopia', '15 g to 250 g, pour over', 1100, 9000], ['Decaf', 'Cooperative in Cauca, Colombia', '18 g to 270 g, four minutes', 900, 6000]]
export const EVERY = { Weekly: 7, Fortnightly: 14, 'Every four weeks': 28 }
export const KINDS = ['Home', 'Office', 'Cafe']
const BAG = 250
// Roasting loses weight, so each roasted bag needs more green coffee.
export const greenFor = (bags) => Math.ceil((bags * BAG) / 0.85)
export const nextMonday = (from) => { let d = addDays(from, 1); while (new Date(d + 'T12:00:00').getDay() !== 1) d = addDays(d, 1); return d }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'caldera-coffee-roasters', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3334), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { roastery: 'Caldera Coffee Roasters', currency: 'GBP' }); if (!get('SELECT 1 FROM coffees LIMIT 1')) for (const c of COFFEES) run('INSERT INTO coffees VALUES(?,?,?,?,?,?)', id(), ...c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['roastery', 'currency'] })
  const today = () => isoDay(now())
  const coffee = (cid) => { const c = get('SELECT * FROM coffees WHERE id=?', String(cid)); must(c, 'Choose a coffee', 404); return c }
  const start = (b) => tx(() => { must(KINDS.includes(b.kind) && EVERY[b.every], 'Home, office or cafe, and how often'); const c = coffee(b.coffee), token = id() + id(), mail = email(b.email), next = nextMonday(today()); run('INSERT INTO supplies(id,token,name,email,address,kind,coffee,bags,every,next) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.address, 'Address', 200), b.kind, c.id, int(b.bags, 'Bags', 1, 100), EVERY[b.every], next); notify(mail, 'Your supply has started', `First roast ${next}. Change it any time on your page.`); emit('supply.started', { kind: b.kind }); return { token } })
  const change = (s, b) => tx(() => {
    must(s.state !== 'stopped', 'This supply has stopped', 409)
    if (b.what === 'change') { must(EVERY[b.every], 'How often?'); run('UPDATE supplies SET coffee=?, bags=?, every=? WHERE id=?', coffee(b.coffee).id, int(b.bags, 'Bags', 1, 100), EVERY[b.every], s.id) }
    else if (b.what === 'skip') { must(s.state === 'on', 'It is paused', 409); run('UPDATE supplies SET next=? WHERE id=?', addDays(s.next, s.every), s.id) }
    else if (b.what === 'pause') run("UPDATE supplies SET state='paused' WHERE id=?", s.id)
    else if (b.what === 'resume') { must(s.state === 'paused', 'It is not paused', 409); run("UPDATE supplies SET state='on', next=? WHERE id=?", s.next > today() ? s.next : nextMonday(today()), s.id) }
    else { must(b.what === 'stop', 'Unknown action'); run("UPDATE supplies SET state='stopped' WHERE id=?", s.id) }
  })
  const due = (date) => all("SELECT s.*, c.name coffee_name, c.price FROM supplies s JOIN coffees c ON c.id=s.coffee WHERE s.state='on' AND s.next<=? ORDER BY c.name, s.name", date)
  const sheet = (date) => { const by = new Map(); for (const s of due(date)) by.set(s.coffee, (by.get(s.coffee) || 0) + s.bags); return all('SELECT * FROM coffees ORDER BY rowid').map((c) => { const bags = by.get(c.id) || 0; return { coffee: c.id, name: c.name, bags, grams: greenFor(bags), stock: c.green, short: greenFor(bags) > c.green } }) }
  // Roasting turns everyone due into parcels, uses the green coffee and moves dates on.
  const roast = (user) => tx(() => { const date = today(); must(new Date(date + 'T12:00:00').getDay() === 1, 'We roast on Mondays', 409); const list = due(date); must(list.length, 'No one is due', 409); for (const line of sheet(date)) { must(!line.short, `Not enough green ${line.name}`, 409); run('UPDATE coffees SET green=green-? WHERE id=?', line.grams, line.coffee) } for (const s of list) { run('INSERT INTO parcels(id,supply,roasted,coffee,bags,total) VALUES(?,?,?,?,?,?)', id(), s.id, date, s.coffee_name, s.bags, s.bags * s.price); let next = s.next; while (next <= date) next = addDays(next, s.every); run('UPDATE supplies SET next=? WHERE id=?', next, s.id) } audit(user.name, `roasted for ${list.length}`); return { parcels: list.length } })
  const own = (token) => { const s = get('SELECT * FROM supplies WHERE token=?', token); must(s, 'Not found', 404); return s }
  const theirs = (s) => { const c = coffee(s.coffee); return { roastery: setting('roastery'), currency: setting('currency'), name: s.name, address: s.address, coffee: s.coffee, coffeeName: c.name, farm: c.farm, brew: c.brew, price: c.price, bags: s.bags, every: Object.keys(EVERY).find((k) => EVERY[k] === s.every), next: s.next, state: s.state, coffees: all('SELECT id, name, price FROM coffees ORDER BY rowid'), parcels: all('SELECT roasted, coffee, bags, total, sent, paid FROM parcels WHERE supply=? ORDER BY roasted DESC LIMIT 12', s.id) } }

  route('GET', '/api/public/roastery', 'anyone', () => ({ roastery: setting('roastery'), currency: setting('currency'), every: Object.keys(EVERY), kinds: KINDS, coffees: all('SELECT id, name, farm, brew, price FROM coffees ORDER BY rowid'), next: nextMonday(today()) }))
  route('POST', '/api/public/supplies', 'anyone', ({ body, req }) => { limit('s:' + req.socket.remoteAddress, 20); return start(body) })
  route('GET', '/api/public/supply/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/supply/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); change(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/roast', 'staff', () => { const date = new Date(today() + 'T12:00:00').getDay() === 1 ? today() : nextMonday(today()); return { today: today(), date, currency: setting('currency'), sheet: sheet(date), supplies: all("SELECT s.id, s.name, s.email, s.kind, s.bags, s.every, s.next, s.state, c.name coffee FROM supplies s JOIN coffees c ON c.id=s.coffee WHERE s.state<>'stopped' ORDER BY s.next, s.name"), parcels: all('SELECT p.*, s.name, s.address FROM parcels p JOIN supplies s ON s.id=p.supply WHERE p.sent IS NULL OR p.paid IS NULL ORDER BY p.roasted, s.name') } })
  route('POST', '/api/roast', 'staff', ({ user }) => roast(user))
  route('POST', '/api/parcels/:id', 'staff', ({ params, body }) => { must(['sent', 'paid'].includes(body.what), 'Unknown action'); must(run(`UPDATE parcels SET ${body.what}=? WHERE id=? AND ${body.what} IS NULL`, today(), params.id).changes, 'Already done', 409) })
  route('POST', '/api/coffees/:id/green', 'staff', ({ params, body, user }) => { const c = coffee(params.id); run('UPDATE coffees SET green=green+? WHERE id=?', int(body.kg, 'Kilograms', 1, 1000) * 1000, c.id); audit(user.name, `received green ${c.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'roast_sheet', description: 'What to roast next Monday and whether green coffee is enough', inputSchema: object({}), run: () => sheet(nextMonday(today())).map((l) => ({ coffee: l.name, bags: l.bags, green_grams: l.grams, in_stock_grams: l.stock, short: l.short })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Caldera Coffee Roasters is running: http://localhost:${await build().listen()}`)
