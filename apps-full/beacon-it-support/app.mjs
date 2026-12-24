// Beacon IT Support: a human who fixes the printer. Tickets with a response
// promise by plan, remote fix tried before a visit, time logged and priced, and
// a plain words explanation the customer can read. Passwords are never stored.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS customers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, plan TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, customer TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, title TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'new', opened INTEGER NOT NULL, due INTEGER NOT NULL, answered INTEGER, visit TEXT, minutes INTEGER NOT NULL DEFAULT 0, remote INTEGER NOT NULL DEFAULT 0, cause TEXT NOT NULL DEFAULT '', total INTEGER, paid TEXT);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, ticket TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, who TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
`
// Hours within which someone replies, and the price for each started quarter hour.
export const PLANS = { Home: { hours: 24, quarter: 1500 }, 'Small office': { hours: 8, quarter: 2000 }, 'Growing team': { hours: 4, quarter: 1800 } }
export const cost = (plan, minutes) => Math.ceil(minutes / 15) * PLANS[plan].quarter
// Things that look like a password are kept out of the record.
export const scrub = (s) => s.replace(/\b(pass(?:word|code)?|pwd|pin)\b(\s*(?:is|:|=)\s*)\S+/gi, '$1$2[removed]')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'beacon-it-support', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3348), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Beacon IT Support', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const ticket = (tid) => { const t = get('SELECT * FROM tickets WHERE id=?', String(tid)); must(t, 'Ticket not found', 404); return t }
  const customer = (cid) => get('SELECT * FROM customers WHERE id=?', cid)
  const say = (t, who, body) => run('INSERT INTO messages VALUES(?,?,?,?,?)', id(), t, who, scrub(str(body, 'Message', 1500)), now().getTime())
  const raise = (c, title, detail) => { const t = id(), ref = 'B' + id().slice(0, 6).toUpperCase(); run('INSERT INTO tickets(id,ref,customer,title,opened,due) VALUES(?,?,?,?,?,?)', t, ref, c.id, scrub(str(title, 'What is broken', 120)), now().getTime(), now().getTime() + PLANS[c.plan].hours * 3600000); say(t, 'customer', detail); notify(c.email, `We have it: ${ref}`, `We reply within ${PLANS[c.plan].hours} hours.`); emit('ticket.opened', { ref }) }
  const open = (b) => tx(() => { const mail = email(b.email); let c = get('SELECT * FROM customers WHERE email=?', mail); if (c) { raise(c, b.title, b.detail); notify(mail, 'Your support page', `/?me=${c.token}`); return { sent: true } } must(PLANS[b.plan], 'Home, small office or growing team'); const token = id() + id(); run('INSERT INTO customers VALUES(?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.plan); c = get('SELECT * FROM customers WHERE token=?', token); raise(c, b.title, b.detail); return { token } })
  const view = (t) => ({ ...t, messages: all('SELECT who, body, at FROM messages WHERE ticket=? ORDER BY at, rowid', t.id) })
  const move = (tid, b, user) => tx(() => {
    const t = ticket(tid), c = customer(t.customer)
    must(t.state !== 'fixed' || b.what === 'paid', 'Already fixed', 409)
    if (b.what === 'reply') { say(t.id, 'us', b.body); run("UPDATE tickets SET answered=COALESCE(answered,?), state=CASE WHEN state='new' THEN 'working' ELSE state END WHERE id=?", now().getTime(), t.id); notify(c.email, `Reply on ${t.ref}`, scrub(b.body)) }
    else if (b.what === 'remote') { run("UPDATE tickets SET remote=1, state='working', answered=COALESCE(answered,?) WHERE id=?", now().getTime(), t.id) }
    else if (b.what === 'visit') { must(t.remote, 'Try a remote fix first', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run("UPDATE tickets SET state='visit', visit=? WHERE id=?", date, t.id); notify(c.email, `We will visit on ${date}`, t.ref) }
    else if (b.what === 'time') { run('UPDATE tickets SET minutes=minutes+? WHERE id=?', int(b.minutes, 'Minutes', 1, 600), t.id) }
    else if (b.what === 'fixed') { must(t.answered, 'Reply to them first', 409); const total = cost(c.plan, t.minutes); run("UPDATE tickets SET state='fixed', cause=?, total=? WHERE id=?", scrub(str(b.cause, 'What was wrong, in plain words', 1000)), total, t.id); notify(c.email, `${t.ref} is fixed`, b.cause) }
    else { must(b.what === 'paid', 'Unknown action'); must(t.state === 'fixed' && !t.paid, 'Nothing to take', 409); run('UPDATE tickets SET paid=? WHERE id=?', today(), t.id) }
    audit(user.name, `${b.what} ${t.ref}`)
  })
  const own = (token) => { const c = get('SELECT * FROM customers WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), name: c.name, plan: c.plan, hours: PLANS[c.plan].hours, tickets: all('SELECT * FROM tickets WHERE customer=? ORDER BY opened DESC, rowid DESC', c.id).map(view).map(({ customer: _, ...t }) => t) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), plans: PLANS }))
  route('POST', '/api/public/tickets', 'anyone', ({ body, req }) => { limit('t:' + req.socket.remoteAddress, 20); return open(body) })
  route('GET', '/api/public/customer/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/customer/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const c = own(params.token); tx(() => { if (body.what === 'new') raise(c, body.title, body.detail); else { must(body.what === 'reply', 'Unknown action'); const t = get('SELECT * FROM tickets WHERE id=? AND customer=?', String(body.ticket), c.id); must(t, 'Not found', 404); say(t.id, 'customer', body.body); if (t.state === 'fixed') run("UPDATE tickets SET state='working', total=NULL, due=? WHERE id=? AND paid IS NULL", now().getTime() + PLANS[c.plan].hours * 3600000, t.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => { const t = now().getTime(); return { today: today(), currency: setting('currency'), tickets: all('SELECT t.*, c.name, c.email, c.phone, c.plan FROM tickets t JOIN customers c ON c.id=t.customer WHERE t.state<>\'fixed\' OR t.paid IS NULL ORDER BY (t.state=\'fixed\'), t.due').map(view).map((x) => ({ ...x, late: !x.answered && x.due < t })) } })
  route('POST', '/api/tickets/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'ticket_queue', description: 'Open tickets with reply deadlines. No customer details.', inputSchema: object({}), run: () => all("SELECT ref, title, state, due, answered FROM tickets WHERE state<>'fixed' ORDER BY due").map((t) => ({ ref: t.ref, title: t.title, state: t.state, reply_by: new Date(t.due).toISOString(), late: !t.answered && t.due < now().getTime() })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Beacon IT Support is running: http://localhost:${await build().listen()}`)
