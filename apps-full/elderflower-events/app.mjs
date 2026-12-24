// Elderflower Events: parties that run themselves. An occasion and a budget in, a
// costed plan out, one booking a day per planner, a deposit to hold it, a
// checklist that counts back from the date and a run sheet on the day.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS events_(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, occasion TEXT NOT NULL, date TEXT NOT NULL, guests INTEGER NOT NULL, budget INTEGER NOT NULL, venue TEXT NOT NULL, wishes TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', paid INTEGER NOT NULL DEFAULT 0, planner TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, event TEXT NOT NULL REFERENCES events_(id) ON DELETE CASCADE, label TEXT NOT NULL, cost INTEGER NOT NULL, supplier TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, event TEXT NOT NULL REFERENCES events_(id) ON DELETE CASCADE, label TEXT NOT NULL, due TEXT NOT NULL, done TEXT);
CREATE TABLE IF NOT EXISTS run_(id TEXT PRIMARY KEY, event TEXT NOT NULL REFERENCES events_(id) ON DELETE CASCADE, time TEXT NOT NULL, what TEXT NOT NULL);
`
export const OCCASIONS = ['Garden party', 'Milestone birthday', 'Summer fete', 'Product launch', 'Staff away day', 'Anniversary', 'Christmas do', 'Street party']
const CHECKLIST = [['Confirm suppliers', 42], ['Toilets and power booked', 35], ['Final guest numbers', 14], ['Run sheet to the client', 7], ['Weather plan agreed', 3], ['Pack the van', 1]]
const PLANNERS = 2, FEE = 15
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'elderflower-events', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3362), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Elderflower Events', currency: 'GBP' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency'] })
  const today = () => isoDay(now())
  const booked = (date) => get("SELECT COUNT(*) n FROM events_ WHERE date=? AND state='booked'", date).n
  const event = (eid) => { const e = get('SELECT * FROM events_ WHERE id=?', String(eid)); must(e, 'Not found', 404); return e }
  const lines = (e) => all('SELECT id, label, cost, supplier, confirmed FROM lines WHERE event=? ORDER BY rowid', e.id)
  const costs = (e) => { const cost = lines(e).reduce((n, l) => n + l.cost, 0); const fee = Math.round(cost * FEE / 100); return { cost, fee, total: cost + fee } }
  const ask = (b) => tx(() => { must(OCCASIONS.includes(b.occasion), 'What is the occasion?'); const date = day(b.date); must(date >= addDays(today(), 14), 'We need two weeks'); must(booked(date) < PLANNERS, 'Both planners are out that day', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO events_(id,token,name,email,phone,occasion,date,guests,budget,venue,wishes,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.occasion, date, int(b.guests, 'Guests', 5, 2000), int(b.budget, 'Budget', 30000, 2e8), str(b.venue, 'Where', 200), text(b.wishes, 1500), now().getTime()); notify(mail, 'Thank you', `A costed plan is coming. /?party=${token}`); emit('party.asked', { date }); return { token } })
  const move = (eid, b, user) => tx(() => {
    const e = event(eid)
    must(!['done', 'cancelled'].includes(e.state), 'This one is over', 409)
    if (b.what === 'line') { must(['asked', 'planned', 'booked'].includes(e.state), 'Closed', 409); must(e.state !== 'booked', 'Agreed with the client already. Ring them and reopen.', 409); run('INSERT INTO lines(id,event,label,cost,supplier) VALUES(?,?,?,?,?)', id(), e.id, str(b.label, 'Item', 100), int(b.cost, 'Cost', 0, 1e8), str(b.supplier, 'Supplier', 100)) }
    else if (b.what === 'unline') { must(e.state !== 'booked', 'Agreed already', 409); run('DELETE FROM lines WHERE id=? AND event=?', String(b.line), e.id) }
    else if (b.what === 'send') { must(lines(e).length, 'Cost the plan first', 409); run("UPDATE events_ SET state='planned' WHERE id=?", e.id); notify(e.email, 'Your costed plan', costs(e).total > e.budget ? 'It is over your budget; see the lines to trim.' : 'It is within budget.') }
    else if (b.what === 'reopen') { must(e.state === 'booked', 'Not booked', 409); run("UPDATE events_ SET state='asked' WHERE id=?", e.id) }
    else if (b.what === 'payment') { must(['planned', 'booked'].includes(e.state), 'Send the plan first', 409); run('UPDATE events_ SET paid=paid+? WHERE id=?', int(b.amount, 'Amount', 1, costs(e).total - e.paid), e.id) }
    else if (b.what === 'confirm') { must(run('UPDATE lines SET confirmed=1 WHERE id=? AND event=?', String(b.line), e.id).changes, 'Not found', 404) }
    else if (b.what === 'task') { must(run('UPDATE tasks SET done=? WHERE id=? AND event=?', today(), String(b.task), e.id).changes, 'Not found', 404) }
    else if (b.what === 'run') { const time = str(b.time, 'Time', 5); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Time like 14:30'); run('INSERT INTO run_ VALUES(?,?,?,?)', id(), e.id, time, str(b.entry, 'What happens', 200)) }
    else if (b.what === 'complete') { must(e.state === 'booked' && e.date <= today(), 'Not yet', 409); must(e.paid >= costs(e).total, 'Balance owing', 409); run("UPDATE events_ SET state='done' WHERE id=?", e.id) }
    else { must(b.what === 'cancel', 'Unknown action'); run("UPDATE events_ SET state='cancelled' WHERE id=?", e.id) }
    audit(user.name, `${b.what} ${e.occasion} ${e.date}`)
  })
  const own = (token) => { const e = get('SELECT * FROM events_ WHERE token=?', token); must(e, 'Not found', 404); return e }
  const theirs = (e) => ({ firm: setting('firm'), currency: setting('currency'), name: e.name, occasion: e.occasion, date: e.date, guests: e.guests, budget: e.budget, venue: e.venue, state: e.state, paid: e.paid, deposit: Math.ceil(costs(e).total * 0.3), ...(e.state === 'asked' ? { lines: [], fee: 0, total: 0 } : { lines: lines(e).map(({ supplier, ...l }) => l), ...costs(e) }), run: e.state === 'booked' || e.state === 'done' ? all('SELECT time, what FROM run_ WHERE event=? ORDER BY time', e.id) : [] })
  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), currency: setting('currency'), occasions: OCCASIONS, earliest: addDays(today(), 14) }))
  route('POST', '/api/public/events', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/party/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/party/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const e = own(params.token); tx(() => {
    if (body.what === 'guests') { must(['planned', 'booked'].includes(e.state) && e.date > addDays(today(), 14), 'Numbers are fixed now. Ring us.', 409); run('UPDATE events_ SET guests=? WHERE id=?', int(body.guests, 'Guests', 5, 2000), e.id) }
    else { must(body.what === 'agree' && e.state === 'planned', 'Nothing to agree', 409); must(booked(e.date) < PLANNERS, 'That day has just gone', 409); run("UPDATE events_ SET state='booked' WHERE id=?", e.id); if (!get('SELECT 1 FROM tasks WHERE event=?', e.id)) for (const [label, before] of CHECKLIST) { const due = addDays(e.date, -before); run('INSERT INTO tasks(id,event,label,due) VALUES(?,?,?,?)', id(), e.id, label, due < today() ? today() : due) } emit('party.booked', { date: e.date }) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), events: all("SELECT * FROM events_ WHERE state NOT IN ('cancelled','done') ORDER BY date").map(({ token, ...e }) => ({ ...e, ...costs(e), lines: lines(e), tasks: all('SELECT id, label, due, done FROM tasks WHERE event=? ORDER BY due', e.id), run: all('SELECT time, what FROM run_ WHERE event=? ORDER BY time', e.id) })) }))
  route('POST', '/api/events/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'date_free', description: 'Whether a planner is free on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => ({ date: day(a.date), free: booked(a.date) < PLANNERS }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Elderflower Events is running: http://localhost:${await build().listen()}`)
