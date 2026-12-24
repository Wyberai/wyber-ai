// Alterations Lane: hems, zips and fit fixes. Each garment is tagged and priced
// from a list, work minutes fill the bench so promised dates are honest, extra
// work found later needs a yes, and nothing is handed back unpaid.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked in', taken TEXT NOT NULL, promised TEXT NOT NULL, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, collected TEXT);
CREATE TABLE IF NOT EXISTS garments(id TEXT PRIMARY KEY, ticket TEXT NOT NULL REFERENCES tickets(id), tag TEXT UNIQUE NOT NULL, item TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS work(id TEXT PRIMARY KEY, garment TEXT NOT NULL REFERENCES garments(id), name TEXT NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, approved INTEGER NOT NULL DEFAULT 1, done_on TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'alterations-lane', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3163), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Alterations Lane', currency: 'USD', minutesDay: '360', restDay: '0', minDays: '2', depositOver: '5000' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM services').length) for (const [n, p, m] of [['Hem trousers', 1400, 30], ['Take in waist', 2200, 45], ['Replace zip', 2000, 40], ['Shorten sleeves', 2400, 50], ['Patch and darn', 1200, 30], ['Wedding dress hem', 9500, 240]]) run('INSERT INTO services(id,name,price,minutes) VALUES(?,?,?,?)', id(), n, p, m)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'minutesDay', 'restDay', 'minDays', 'depositOver'] })
  const today = () => isoDay(now())
  const rest = (d) => String(new Date(d + 'T12:00:00Z').getUTCDay()) === setting('restDay')
  const openWork = () => get("SELECT COALESCE(SUM(w.minutes),0) n FROM work w JOIN garments g ON g.id=w.garment JOIN tickets t ON t.id=g.ticket WHERE w.done_on IS NULL AND w.approved=1 AND t.state IN ('booked in','sewing','waiting on you')").n
  // The date is found by filling working days with what is already on the bench.
  const promise = (minutes) => { const per = Number(setting('minutesDay')); let left = openWork() + minutes, d = today(), lead = Number(setting('minDays')); for (let i = 0; i < 400; i++) { d = addDays(d, 1); if (rest(d)) continue; left -= per; if (lead > 0) lead--; if (left <= 0 && lead <= 0) return d } return d }
  const load = () => { const per = Number(setting('minutesDay')); const days = openWork() / per; return days > 10 ? 'paused' : days > 4 ? 'busy' : 'open' }

  const service = (sid) => { const s = get('SELECT * FROM services WHERE id=? AND off=0', String(sid)); must(s, 'Service not found', 404); return s }
  const bookIn = (b, user) => tx(() => { const items = (Array.isArray(b.garments) ? b.garments : []).slice(0, 20); must(items.length, 'Add a garment'); const lines = items.map((g) => ({ item: str(g.item, 'Garment', 60), note: text(g.note, 200), services: (Array.isArray(g.services) ? g.services : []).map(service) })); must(lines.every((l) => l.services.length), 'Choose the work for each garment'); const minutes = lines.flatMap((l) => l.services).reduce((s, x) => s + x.minutes, 0), total = lines.flatMap((l) => l.services).reduce((s, x) => s + x.price, 0); const deposit = int(b.deposit || 0, 'Deposit', 0, total); must(total <= Number(setting('depositOver')) || deposit >= Math.round(total / 2), 'Take half as a deposit on a job this size', 409); const tid = id(), token = id() + id(), n = get('SELECT COUNT(*) n FROM tickets').n + 101, ref = 'AL' + n, to = email(b.email), promised = promise(minutes); run('INSERT INTO tickets(id,token,ref,name,email,phone,taken,promised,deposit,paid) VALUES(?,?,?,?,?,?,?,?,?,?)', tid, token, ref, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), today(), promised, deposit, deposit); lines.forEach((l, i) => { const gid = id(); run('INSERT INTO garments(id,ticket,tag,item,note) VALUES(?,?,?,?,?)', gid, tid, `${n}-${i + 1}`, l.item, l.note); for (const s of l.services) run('INSERT INTO work(id,garment,name,price,minutes) VALUES(?,?,?,?,?)', id(), gid, s.name, s.price, s.minutes) }); notify(to, `${ref}: ready ${promised}`, `/?ticket=${token}`); audit(user.name, `${ref} booked in`); emit('ticket.opened', { ref }); return { id: tid, ref, promised, total, token } })
  const ticket = (tid) => { const t = get('SELECT * FROM tickets WHERE id=?', String(tid)); must(t, 'Ticket not found', 404); return t }
  const lines = (tid) => all('SELECT w.*, g.tag, g.item, g.note FROM work w JOIN garments g ON g.id=w.garment WHERE g.ticket=? ORDER BY g.tag', tid)
  const total = (tid) => lines(tid).filter((w) => w.approved === 1).reduce((s, w) => s + w.price, 0)
  // Extra work waits for the customer before it can be done or charged.
  const addWork = (gid, b) => tx(() => { const g = get('SELECT * FROM garments WHERE id=?', String(gid)); must(g, 'Garment not found', 404); const t = ticket(g.ticket); must(['booked in', 'sewing'].includes(t.state), `The ticket is ${t.state}`, 409); const s = service(b.service); run('INSERT INTO work(id,garment,name,price,minutes,approved) VALUES(?,?,?,?,?,0)', id(), g.id, s.name, s.price, s.minutes); run("UPDATE tickets SET state='waiting on you' WHERE id=?", t.id); notify(t.email, `${t.ref}: we found something`, `${s.name} on your ${g.item}. Say yes or no: /?ticket=${t.token}`) })
  const finishWork = (wid, user) => tx(() => { const w = get('SELECT w.*, g.ticket, g.id gid FROM work w JOIN garments g ON g.id=w.garment WHERE w.id=?', String(wid)); must(w && !w.done_on, 'Nothing to tick', 409); must(w.approved === 1, 'They have not said yes', 409); const t = ticket(w.ticket); must(['booked in', 'sewing', 'waiting on you'].includes(t.state), `The ticket is ${t.state}`, 409); run('UPDATE work SET done_on=? WHERE id=?', today(), w.id); if (t.state === 'booked in') run("UPDATE tickets SET state='sewing' WHERE id=?", t.id); if (!get('SELECT 1 FROM work WHERE garment=? AND approved=1 AND done_on IS NULL', w.gid)) run('UPDATE garments SET done=1 WHERE id=?', w.gid); settle(t.id); audit(user.name, `${t.ref} ${w.name} done`) })
  const settle = (tid) => { const t = ticket(tid); if (['booked in', 'sewing'].includes(t.state) && lines(tid).every((w) => w.done_on || w.approved === -1)) { run("UPDATE tickets SET state='ready' WHERE id=?", tid); notify(t.email, `${t.ref} is ready to collect`, `/?ticket=${t.token}`); emit('ticket.ready', { ref: t.ref }) } }
  const collect = (tid, b, user) => tx(() => { const t = ticket(tid); must(t.state === 'ready', 'It is not ready', 409); const owed = total(t.id) - t.paid; const took = int(b.amount || 0, 'Amount', 0, 1e8); must(took === owed, `${owed} is owed`, 409); run("UPDATE tickets SET state='collected', paid=paid+?, collected=? WHERE id=?", took, today(), t.id); audit(user.name, `${t.ref} collected, took ${took}`) })

  const full = (t) => { const { token, ...rest } = t; const w = lines(t.id); return { ...rest, total: total(t.id), late: !['ready', 'collected', 'cancelled'].includes(t.state) && t.promised < today(), garments: all('SELECT * FROM garments WHERE ticket=? ORDER BY tag', t.id).map((g) => ({ ...g, work: w.filter((x) => x.garment === g.id) })) } }
  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), load: load(), next: promise(30), minutes: openWork(), tickets: all("SELECT * FROM tickets WHERE state NOT IN ('collected','cancelled') OR collected>=? ORDER BY state IN ('collected','cancelled'), promised, ref", addDays(today(), -7)).map(full), services: all('SELECT * FROM services ORDER BY name') }))
  route('POST', '/api/tickets', 'staff', ({ body, user }) => bookIn(body, user))
  route('POST', '/api/garments/:id/work', 'staff', ({ params, body }) => addWork(params.id, body))
  route('POST', '/api/work/:id/done', 'staff', ({ params, user }) => finishWork(params.id, user))
  route('POST', '/api/tickets/:id/collect', 'staff', ({ params, body, user }) => collect(params.id, body, user))
  route('POST', '/api/services', 'owner', ({ body }) => { run('INSERT INTO services VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, minutes=excluded.minutes, off=excluded.off', id(), str(body.name, 'Service', 60), int(body.price, 'Price', 0, 1e7), int(body.minutes, 'Minutes', 5, 2000), body.off ? 1 : 0) })

  route('GET', '/api/public/prices', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), load: load(), next: promise(30), services: all('SELECT name, price FROM services WHERE off=0 ORDER BY price') }))
  const byToken = (tk) => { const t = get('SELECT * FROM tickets WHERE token=?', tk); must(t, 'Ticket not found', 404); return t }
  const view = (t) => ({ shop: setting('shop'), currency: setting('currency'), ref: t.ref, state: t.state, promised: t.promised, total: total(t.id), paid: t.paid, lines: lines(t.id).map((w) => ({ id: w.id, tag: w.tag, item: w.item, name: w.name, price: w.price, approved: w.approved, done: !!w.done_on })) })
  route('GET', '/api/public/ticket/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/ticket/:token/answer', 'anyone', ({ params, body, req }) => { limit('alter:' + req.socket.remoteAddress, 30); const t = byToken(params.token); tx(() => { const w = lines(t.id).find((x) => x.id === body.work && x.approved === 0); must(w, 'Nothing waiting for an answer', 409); run('UPDATE work SET approved=? WHERE id=?', body.yes ? 1 : -1, w.id); if (!lines(t.id).some((x) => x.approved === 0)) { run("UPDATE tickets SET state=? WHERE id=?", lines(t.id).some((x) => x.done_on) ? 'sewing' : 'booked in', t.id); settle(t.id) } audit('customer', `${t.ref} ${body.yes ? 'said yes to' : 'declined'} ${w.name}`) }); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'prices', description: 'Alteration prices and the next honest ready date', inputSchema: object({}), run: () => ({ next_ready: promise(30), status: load(), services: all('SELECT name, price FROM services WHERE off=0') }) },
    { name: 'late_tickets', description: 'Tickets past their promised date', inputSchema: object({}), run: () => all("SELECT ref, promised, state FROM tickets WHERE state NOT IN ('ready','collected','cancelled') AND promised<?", today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Alterations Lane is running: http://localhost:${await build().listen()}`)
