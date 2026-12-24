// Morrow Architects: extensions that bring the light in. A site chat, three
// honest options including the cheapest that works, fee stages billed as they
// finish, and the planning decision clock watched.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, want TEXT NOT NULL, stage TEXT NOT NULL, budget INTEGER NOT NULL, chat TEXT, time TEXT, state TEXT NOT NULL DEFAULT 'enquiry', chosen TEXT, submitted TEXT, due TEXT, decision TEXT);
CREATE TABLE IF NOT EXISTS options_(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, title TEXT NOT NULL, words TEXT NOT NULL, build INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fees(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL, amount INTEGER NOT NULL, done TEXT, paid TEXT);
`
export const STAGES = ['Ideas', 'Planning', 'Build']
const TIMES = ['09:30', '12:00', '15:00']
// The usual decision period for a householder application is eight weeks.
export const decisionDue = (submitted) => addDays(submitted, 56)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'morrow-architects', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3335), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { studio: 'Morrow Architects', currency: 'GBP' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency'] })
  const today = () => isoDay(now())
  const chats = () => { const out = []; for (let i = 2; out.length < 12 && i < 40; i++) { const date = addDays(today(), i); if (![2, 4].includes(new Date(date + 'T12:00:00').getDay())) continue; for (const time of TIMES) if (!get("SELECT 1 FROM projects WHERE chat=? AND time=? AND state<>'closed'", date, time)) out.push({ date, time }) } return out }
  const project = (pid) => { const p = get('SELECT * FROM projects WHERE id=?', String(pid)); must(p, 'Project not found', 404); return p }
  const view = (p) => { const { token, ...rest } = p; const fees = all('SELECT id, name, amount, done, paid FROM fees WHERE project=? ORDER BY rowid', p.id); return { ...rest, options: all('SELECT id, title, words, build FROM options_ WHERE project=? ORDER BY build', p.id), fees, overdue: !!p.due && !p.decision && p.due < today() } }
  const enquire = (b) => tx(() => { must(STAGES.includes(b.stage), 'Which stage are you at?'); must(chats().some((c) => c.date === b.chat && c.time === b.time), 'That time has gone', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO projects(id,token,client,email,address,want,stage,budget,chat,time) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.client, 'Your name', 80), mail, str(b.address, 'Address', 200), str(b.want, 'What you have in mind', 800), b.stage, int(b.budget, 'Build budget', 0, 1e9), b.chat, b.time); notify(mail, `Site chat ${b.chat} at ${b.time}`, 'Walk us round and tell us what annoys you.'); emit('chat.booked', { date: b.chat }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = project(pid)
    if (b.what === 'option') { must(['enquiry', 'sketching'].includes(p.state), 'An option has been chosen', 409); must(all('SELECT 1 FROM options_ WHERE project=?', p.id).length < 3, 'Three is enough', 409); run('INSERT INTO options_ VALUES(?,?,?,?,?)', id(), p.id, str(b.title, 'Title', 80), str(b.words, 'What it is', 1500), int(b.build, 'Build cost', 1, 1e9)); run("UPDATE projects SET state='sketching' WHERE id=?", p.id) }
    else if (b.what === 'send') { must(p.state === 'sketching' && all('SELECT 1 FROM options_ WHERE project=?', p.id).length === 3, 'Send three options together', 409); run("UPDATE projects SET state='choosing' WHERE id=?", p.id); notify(p.email, 'Three options for you', 'See them on your page.') }
    else if (b.what === 'fee') { must(p.state !== 'closed', 'Closed', 409); run('INSERT INTO fees(id,project,name,amount) VALUES(?,?,?,?)', id(), p.id, str(b.name, 'Stage', 100), int(b.amount, 'Fee', 1, 1e9)) }
    else if (b.what === 'done' || b.what === 'paid') { const f = get('SELECT * FROM fees WHERE id=? AND project=?', String(b.fee), p.id); must(f, 'Not found', 404); if (b.what === 'done') { must(!f.done, 'Already done', 409); run('UPDATE fees SET done=? WHERE id=?', today(), f.id); notify(p.email, `${f.name} is finished`, 'The fee for this stage is now due.') } else { must(f.done && !f.paid, 'Nothing due', 409); run('UPDATE fees SET paid=? WHERE id=?', today(), f.id) } }
    else if (b.what === 'submit') { must(p.state === 'drawing', 'The client has to choose an option first', 409); const date = day(b.date); must(date <= today(), 'Use the date it was lodged'); run("UPDATE projects SET state='planning', submitted=?, due=? WHERE id=?", date, decisionDue(date), p.id); notify(p.email, 'Your application is in', `A decision is usually due by ${decisionDue(date)}.`) }
    else if (b.what === 'decision') { must(p.state === 'planning', 'Not with the council', 409); must(['Approved', 'Refused'].includes(b.decision), 'Approved or refused'); run('UPDATE projects SET decision=?, state=? WHERE id=?', b.decision, b.decision === 'Approved' ? 'approved' : 'drawing', p.id); notify(p.email, `Planning: ${b.decision.toLowerCase()}`, 'Details on your page.') }
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE projects SET state='closed' WHERE id=?", p.id) }
    audit(user.name, `${b.what} ${p.address}`)
  })
  const own = (token) => { const p = get('SELECT * FROM projects WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => { const { id: _, email: __, ...v } = view(p); return { studio: setting('studio'), currency: setting('currency'), ...v, options: ['enquiry', 'sketching'].includes(p.state) ? [] : v.options } }

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), stages: STAGES, chats: chats() }))
  route('POST', '/api/public/projects', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/project/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/project/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const p = own(params.token); tx(() => { must(body.what === 'choose' && p.state === 'choosing', 'Nothing to choose', 409); const o = get('SELECT * FROM options_ WHERE id=? AND project=?', String(body.option), p.id); must(o, 'Not found', 404); run("UPDATE projects SET state='drawing', chosen=? WHERE id=?", o.id, p.id); emit('option.chosen', {}) }); return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), projects: all("SELECT * FROM projects WHERE state<>'closed' ORDER BY COALESCE(due, chat)").map(view) }))
  route('POST', '/api/projects/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'planning_clock', description: 'Applications with the council and when a decision is due. No client names.', inputSchema: object({}), run: () => all("SELECT address, submitted, due FROM projects WHERE state='planning' ORDER BY due").map((p) => ({ ...p, overdue: p.due < today() })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Morrow Architects is running: http://localhost:${await build().listen()}`)
