// Ashgrove Funeral Care: unhurried help at a hard time. A call logged at any
// hour, an itemised estimate from printed prices, the chapel never double
// booked, the steps still to do, and wording the family approves before print.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS prices(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, main INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, at TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, urgent INTEGER NOT NULL, message TEXT NOT NULL, answered TEXT, by_ TEXT);
CREATE TABLE IF NOT EXISTS families(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, contact TEXT NOT NULL, phone TEXT NOT NULL, remembering TEXT NOT NULL, service TEXT NOT NULL DEFAULT '', date TEXT, time TEXT, wording TEXT NOT NULL DEFAULT '', approved TEXT, state TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS lines_(family TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, price TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(family, price));
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, family TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, what TEXT NOT NULL, whose TEXT NOT NULL, done TEXT);
`
const PRICES = [['Simple cremation', 110000, 1], ['Attended service', 275000, 1], ['Woodland burial', 310000, 1], ['Celebration gathering', 240000, 1], ['Memorial stone', 95000, 0], ['Flowers', 12000, 0], ['Order of service', 9000, 0], ['Extra car', 18000, 0]]
const TASKS = [['Medical certificate from the doctor', 'family'], ['Register the death', 'family'], ['Bring clothes, if wished', 'family'], ['Bring your loved one into our care', 'us'], ['Confirm with the crematorium or burial ground', 'us'], ['Book the minister or celebrant', 'us']]
const TIMES = ['10:00', '11:30', '13:00', '14:30']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ashgrove-funeral-care', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3328), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { home: 'Ashgrove Funeral Care', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM prices LIMIT 1')) for (const p of PRICES) run('INSERT INTO prices VALUES(?,?,?,?)', id(), ...p) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['home', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const family = (fid) => { const f = get('SELECT * FROM families WHERE id=?', String(fid)); must(f, 'Family not found', 404); return f }
  const lines = (f) => all('SELECT price, name, amount FROM lines_ WHERE family=? ORDER BY rowid', f.id)
  const view = (f) => ({ ...f, lines: lines(f), total: lines(f).reduce((n, l) => n + l.amount, 0), tasks: all('SELECT id, what, whose, done FROM tasks WHERE family=? ORDER BY rowid', f.id) })
  const call = (b) => tx(() => { const urgent = b.urgent === true || b.urgent === 'on'; run('INSERT INTO calls(id,at,name,phone,urgent,message) VALUES(?,?,?,?,?,?)', id(), now().toISOString(), str(b.name, 'Your name', 80), str(b.phone, 'Your phone', 30), urgent ? 1 : 0, text(b.message, 600)); emit('call.requested', { urgent }); return { ring: setting('phone'), urgent } })
  const open = (b, user) => tx(() => { const token = id() + id(), fid = id(); run('INSERT INTO families(id,token,contact,phone,remembering) VALUES(?,?,?,?,?)', fid, token, str(b.contact, 'Contact', 80), str(b.phone, 'Phone', 30), str(b.remembering, 'Who we are caring for', 120)); for (const [what, whose] of TASKS) run('INSERT INTO tasks VALUES(?,?,?,?,NULL)', id(), fid, what, whose); audit(user.name, 'opened a family file'); return { id: fid, token } })
  const move = (fid, b, user) => tx(() => {
    const f = family(fid)
    must(f.state === 'open', 'This file is closed', 409)
    if (b.what === 'add') { const p = get('SELECT * FROM prices WHERE id=?', String(b.price)); must(p, 'Not on the price list', 404); if (p.main) { for (const m of all('SELECT id FROM prices WHERE main=1')) run('DELETE FROM lines_ WHERE family=? AND price=?', f.id, m.id); run('UPDATE families SET service=? WHERE id=?', p.name, f.id) } run('INSERT OR REPLACE INTO lines_ VALUES(?,?,?,?)', f.id, p.id, p.name, p.price) }
    else if (b.what === 'remove') run('DELETE FROM lines_ WHERE family=? AND price=?', f.id, String(b.price))
    else if (b.what === 'date') { const date = day(b.date); must(date > today() && TIMES.includes(b.time), 'Choose a coming date and time'); must(!get("SELECT 1 FROM families WHERE date=? AND time=? AND id<>? AND state='open'", date, b.time, f.id), 'The chapel and car are already taken then', 409); run('UPDATE families SET date=?, time=? WHERE id=?', date, b.time, f.id) }
    else if (b.what === 'wording') run('UPDATE families SET wording=?, approved=NULL WHERE id=?', str(b.wording, 'Wording', 4000), f.id)
    else if (b.what === 'task') must(run('UPDATE tasks SET done=CASE WHEN done IS NULL THEN ? ELSE NULL END WHERE id=? AND family=?', today(), String(b.task), f.id).changes, 'Not found', 404)
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE families SET state='closed' WHERE id=?", f.id) }
    audit(user.name, `${b.what} on a family file`)
  })
  const own = (token) => { const f = get("SELECT * FROM families WHERE token=? AND state='open'", token); must(f, 'Not found', 404); return f }
  const theirs = (f) => { const { id: _, token: __, phone: ___, ...v } = view(f); return { home: setting('home'), call: setting('phone'), currency: setting('currency'), ...v } }

  route('GET', '/api/public/home', 'anyone', () => ({ home: setting('home'), phone: setting('phone'), currency: setting('currency'), prices: all('SELECT name, price, main FROM prices ORDER BY main DESC, rowid') }))
  route('POST', '/api/public/calls', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return call(body) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const f = own(params.token); if (body.what === 'approve') { must(f.wording && body.wording === f.wording, 'The wording has changed. Please read it again.', 409); run('UPDATE families SET approved=? WHERE id=?', today(), f.id) } else must(body.what === 'task' && run("UPDATE tasks SET done=CASE WHEN done IS NULL THEN ? ELSE NULL END WHERE id=? AND family=? AND whose='family'", today(), String(body.task), f.id).changes, 'Not yours to tick', 409); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), times: TIMES, prices: all('SELECT * FROM prices ORDER BY main DESC, rowid'), calls: all('SELECT * FROM calls WHERE answered IS NULL ORDER BY urgent DESC, at'), families: all("SELECT * FROM families WHERE state='open' ORDER BY COALESCE(date,'9999'), rowid").map((f) => view(f)) }))
  route('POST', '/api/calls/:id', 'staff', ({ params, user }) => { must(run('UPDATE calls SET answered=?, by_=? WHERE id=? AND answered IS NULL', now().toISOString(), user.name, params.id).changes, 'Already answered', 409) })
  route('POST', '/api/families', 'staff', ({ body, user }) => open(body, user))
  route('POST', '/api/families/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/prices/:id', 'owner', ({ params, body }) => { must(run('UPDATE prices SET price=? WHERE id=?', int(body.price, 'Price', 0, 1e8), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'price_list', description: 'The printed prices for services and extras', inputSchema: object({}), run: () => all('SELECT name, price FROM prices ORDER BY main DESC, rowid') })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ashgrove Funeral Care is running: http://localhost:${await build().listen()}`)
