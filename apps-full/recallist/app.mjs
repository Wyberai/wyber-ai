// Recallist: bringing people back. Recall intervals per service, a daily call
// list, attempts recorded, consent respected, self-booking and what came back.
// Holds contact details and service dates only, never clinical notes.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, months INTEGER NOT NULL, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', consent INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS recalls(id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id), service TEXT NOT NULL REFERENCES services(id), due TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'due', next TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, booked TEXT, reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, recall TEXT NOT NULL REFERENCES recalls(id), how TEXT NOT NULL, outcome TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
export const addMonths = (date, months) => { const d = new Date(date + 'T12:00:00Z'); const dom = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + months); if (d.getUTCDate() !== dom) d.setUTCDate(0); return d.toISOString().slice(0, 10) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'recallist', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3063), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { practice: 'Bright Lane Clinic', currency: 'USD', lead: '14', gap: '7', tries: '3' })
      if (process.env.SAMPLE !== 'off') for (const s of [['checkup', 'Check-up', 6, 6000], ['hygiene', 'Hygiene visit', 3, 7500], ['eyes', 'Eye test', 24, 4500]]) run('INSERT OR IGNORE INTO services VALUES(?,?,?,?)', ...s)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'currency', 'lead', 'gap', 'tries'] })
  const today = () => isoDay(now())

  const service = (s) => { const x = get('SELECT * FROM services WHERE id=?', String(s)); must(x, 'Choose a service'); return x }
  const person = (p) => { const x = get('SELECT * FROM people WHERE id=?', String(p)); must(x, 'Person not found', 404); return x }
  const recall = (r) => { const x = get('SELECT * FROM recalls WHERE id=?', String(r)); must(x, 'Recall not found', 404); return x }
  // One live recall per person per service: a new visit replaces it.
  const schedule = (pid, sid, lastVisit) => {
    const s = service(sid), due = addMonths(lastVisit, s.months)
    run("UPDATE recalls SET stage='done' WHERE person=? AND service=? AND stage<>'done'", pid, s.id)
    run('INSERT INTO recalls(id,person,service,due,next) VALUES(?,?,?,?,?)', id(), pid, s.id, due, addDays(due, -Number(setting('lead'))))
  }
  const addPerson = (b) => tx(() => {
    const name = str(b.name, 'Name', 120), to = b.email ? email(b.email) : '', phone = text(b.phone, 40)
    must(to || phone, 'Give an email or a phone number')
    must(!(to && get('SELECT 1 FROM people WHERE email=? AND name=?', to, name)), 'They are already here', 409)
    const pid = id()
    run('INSERT INTO people(id,token,name,email,phone) VALUES(?,?,?,?,?)', pid, id() + id(), name, to, phone)
    if (b.service) { const last = day(b.lastVisit); must(last <= today(), 'The last visit is in the future'); schedule(pid, b.service, last) }
    return { id: pid }
  })
  const attempt = (rid, b, user) => tx(() => {
    const r = recall(rid), p = person(r.person)
    must(['due', 'contacted'].includes(r.stage), 'This recall is closed', 409)
    must(p.consent, `${p.name} has asked not to be contacted`, 409)
    const how = String(b.how), outcome = String(b.outcome)
    must(['call', 'email', 'text'].includes(how), 'Call, email or text')
    must(['no answer', 'left message', 'spoke'].includes(outcome), 'What happened?')
    const n = r.attempts + 1
    // After the last try the recall rests until the next cycle.
    const rest = n >= Number(setting('tries'))
    run('UPDATE recalls SET stage=?, attempts=?, next=?, reason=? WHERE id=?', rest ? 'lapsed' : 'contacted', n, addDays(today(), Number(setting('gap'))), rest ? 'No response' : r.reason, r.id)
    run('INSERT INTO attempts VALUES(?,?,?,?,?,?)', id(), r.id, how, outcome, user.name, now().getTime())
    if (how === 'email') { must(p.email, 'No email address', 409); notify(p.email, `${setting('practice')}: time for your ${service(r.service).name.toLowerCase()}`, `Ask for a time: /?me=${p.token}`) }
  })
  const book = (rid, date, who) => tx(() => { const r = recall(rid); must(['due', 'contacted', 'lapsed'].includes(r.stage), 'Already answered', 409); const d = day(date); must(d >= today(), 'Choose a date from today'); run("UPDATE recalls SET stage='booked', booked=? WHERE id=?", d, r.id); emit('recall.booked', { service: r.service, date: d }); audit(who, `booked a recall for ${d}`) })
  const decline = (rid, reason) => { const r = recall(rid); must(['due', 'contacted', 'booked'].includes(r.stage), 'This recall is closed', 409); run("UPDATE recalls SET stage='declined', reason=? WHERE id=?", str(reason, 'Why?', 300), r.id) }
  // Attending books the next recall automatically.
  const attended = (rid) => tx(() => { const r = recall(rid); must(r.stage === 'booked', 'Not booked', 409); must(r.booked <= today(), 'The appointment has not happened', 409); schedule(r.person, r.service, r.booked) })
  const consent = (pid, yes, who) => tx(() => { const p = person(pid); run('UPDATE people SET consent=? WHERE id=?', yes ? 1 : 0, p.id); audit(who, `${yes ? 'restored' : 'withdrew'} contact consent`) })
  const rows = (where, ...args) => all(`SELECT r.*, p.name, p.email, p.phone, p.consent, p.token, s.name serviceName, s.value FROM recalls r JOIN people p ON p.id=r.person JOIN services s ON s.id=r.service WHERE ${where} ORDER BY r.due`, ...args)
  const worklist = () => rows("r.stage IN ('due','contacted') AND r.next<=? AND p.consent=1", today())
  const summary = () => { const g = (s) => get('SELECT COUNT(*) n, COALESCE(SUM(s.value),0) v FROM recalls r JOIN services s ON s.id=r.service WHERE r.stage=?', s); return { toContact: worklist().length, booked: g('booked').n, bookedValue: g('booked').v, lapsed: g('lapsed').n, lapsedValue: g('lapsed').v } }

  route('GET', '/api/worklist', 'staff', () => ({ today: today(), summary: summary(), list: worklist(), booked: rows("r.stage='booked'"), services: all('SELECT * FROM services ORDER BY name') }))
  route('POST', '/api/recalls/:id/attempt', 'staff', ({ params, body, user }) => attempt(params.id, body, user))
  route('POST', '/api/recalls/:id/book', 'staff', ({ params, body, user }) => book(params.id, body.date, user.name))
  route('POST', '/api/recalls/:id/decline', 'staff', ({ params, body }) => decline(params.id, body.reason))
  route('POST', '/api/recalls/:id/attended', 'staff', ({ params }) => attended(params.id))
  route('GET', '/api/people-list', 'staff', () => all('SELECT * FROM people ORDER BY name').map((p) => ({ ...p, recalls: rows("r.person=? AND r.stage<>'done'", p.id).map((r) => ({ id: r.id, service: r.serviceName, due: r.due, stage: r.stage })) })))
  route('POST', '/api/people-list', 'staff', ({ body }) => addPerson(body))
  route('POST', '/api/people-list/:id/visit', 'staff', ({ params, body }) => tx(() => { const p = person(params.id); const d = day(body.date); must(d <= today(), 'That visit has not happened'); schedule(p.id, body.service, d) }))
  route('POST', '/api/people-list/:id/consent', 'staff', ({ params, body, user }) => consent(params.id, !!body.consent, user.name))
  route('POST', '/api/services', 'owner', ({ body }) => { const name = str(body.name, 'Service', 80); must(!get('SELECT 1 FROM services WHERE name=?', name), 'That service exists', 409); run('INSERT INTO services VALUES(?,?,?,?)', id(), name, int(body.months, 'Months between visits', 1, 120), int(body.value, 'Typical value', 0, 1e9)) })

  const byToken = (t) => { const p = get('SELECT * FROM people WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const mine = (p) => ({ practice: setting('practice'), today: today(), name: p.name, consent: !!p.consent, recalls: rows("r.person=? AND r.stage<>'done'", p.id).map((r) => ({ id: r.id, service: r.serviceName, due: r.due, stage: r.stage, booked: r.booked })) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const p = byToken(params.token); if (body.stop) consent(p.id, false, p.name); else { must(recall(body.recall).person === p.id, 'Recall not found', 404); book(body.recall, body.date, p.name) } return mine(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'call_list', description: 'Who is due to be contacted today', inputSchema: object({}), run: () => worklist().map((r) => ({ recallId: r.id, name: r.name, service: r.serviceName, due: r.due, attempts: r.attempts })) },
    { name: 'recall_summary', description: 'Booked and lapsed counts and value (cents)', inputSchema: object({}), run: () => summary() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Recallist is running: http://localhost:${await build().listen()}`)
