// Kindred Care: home visits. Clients with care tasks, a planned rota, check in
// and out by the carer, no visit closed with tasks unaccounted for, late alerts.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, family TEXT UNIQUE NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', needs TEXT NOT NULL DEFAULT '', tasks TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS carers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id), carer TEXT NOT NULL REFERENCES carers(id), date TEXT NOT NULL, start INTEGER NOT NULL, length INTEGER NOT NULL, tasks TEXT NOT NULL, done TEXT, note TEXT NOT NULL DEFAULT '', concern TEXT NOT NULL DEFAULT '', seen TEXT, checkin INTEGER, checkout INTEGER);
`
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const minutes = (s) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s)), 'Times look like 08:30'); const [h, m] = s.split(':').map(Number); return h * 60 + m }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kindred-care', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3087), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { service: 'Kindred Home Care', lateAfter: '15' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['service', 'lateAfter'] })
  const today = () => isoDay(now())
  const nowMinutes = () => now().getHours() * 60 + now().getMinutes()

  const client = (c) => { const x = get('SELECT * FROM clients WHERE id=?', String(c)); must(x, 'Client not found', 404); return { ...x, tasks: JSON.parse(x.tasks) } }
  const carer = (c) => { const x = get('SELECT * FROM carers WHERE id=? AND active=1', String(c)); must(x, 'Choose a carer'); return x }
  const one = (v) => { const x = get('SELECT * FROM visits WHERE id=?', String(v)); must(x, 'Visit not found', 404); return { ...x, tasks: JSON.parse(x.tasks), done: x.done && JSON.parse(x.done) } }
  const stage = (v) => (v.checkout ? 'completed' : v.note || v.done ? 'notes added' : v.checkin ? 'checked in' : 'planned')
  const shape = (v) => { const c = client(v.client); return { ...v, clientName: c.name, address: c.address, needs: c.needs, carerName: get('SELECT name FROM carers WHERE id=?', v.carer).name, stage: stage(v), late: !v.checkin && (v.date < today() || (v.date === today() && nowMinutes() > v.start + Number(setting('lateAfter')))) } }
  const day_ = (date) => all('SELECT id FROM visits WHERE date=? ORDER BY start', date).map((x) => shape(one(x.id)))
  const concerns = () => all("SELECT id FROM visits WHERE concern<>'' AND seen IS NULL ORDER BY date, start").map((x) => shape(one(x.id)))

  const overlap = (col, val, date, start, length) => get(`SELECT 1 FROM visits WHERE ${col}=? AND date=? AND start < ? AND start+length > ?`, val, date, start + length, start)
  const plan = (b) => tx(() => {
    const c = client(b.client), k = carer(b.carer), date = day(b.date), start = minutes(b.start), length = int(b.length, 'Minutes', 15, 720)
    must(date >= today(), 'That day has passed')
    const repeat = int(b.weeks ?? 1, 'Weeks', 1, 12)
    let made = 0
    for (let i = 0; i < repeat; i++) { const d = addDays(date, i * 7); must(!overlap('carer', k.id, d, start, length), `${k.name} is already visiting then on ${d}`, 409); must(!overlap('client', c.id, d, start, length), `${c.name} already has a visit then on ${d}`, 409); run('INSERT INTO visits(id,client,carer,date,start,length,tasks) VALUES(?,?,?,?,?,?,?)', id(), c.id, k.id, d, start, length, JSON.stringify(c.tasks)); made++ }
    return { made }
  })
  const act = (v, k, b) => tx(() => {
    must(v.carer === k.id, 'Not your visit', 404); must(v.date === today(), 'Only today’s visits', 409); must(!v.checkout, 'This visit is closed', 409)
    if (b.action === 'checkin') { must(!v.checkin, 'Already checked in', 409); run('UPDATE visits SET checkin=? WHERE id=?', now().getTime(), v.id); return }
    must(v.checkin, 'Check in first', 409)
    // Every task needs an answer, and anything not done needs a reason.
    must(Array.isArray(b.tasks) && b.tasks.length === v.tasks.length, 'Answer every task')
    const done = v.tasks.map((t, i) => { const a = b.tasks[i]; must(typeof a?.done === 'boolean', `Say whether “${t}” was done`); must(a.done || String(a.why ?? '').trim(), `Say why “${t}” was not done`); return { task: t, done: a.done, why: a.done ? '' : text(a.why, 200) } })
    const note = str(b.note, 'Visit note', 2000), concern = text(b.concern, 1000)
    run('UPDATE visits SET done=?, note=?, concern=?, checkout=? WHERE id=?', JSON.stringify(done), note, concern, now().getTime(), v.id)
    const c = client(v.client)
    if (concern) emit('visit.concern', { client: c.name })
    if (c.email) notify(c.email, `Today’s visit to ${c.name}`, `/?family=${c.family}`)
    audit(k.name, `visited ${c.name}`)
  })

  route('GET', '/api/rota', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, visits: day_(date), concerns: concerns(), clients: all('SELECT * FROM clients ORDER BY name').map((c) => ({ ...c, tasks: JSON.parse(c.tasks) })), carers: all('SELECT * FROM carers WHERE active=1 ORDER BY name') } })
  route('POST', '/api/clients', 'staff', ({ body }) => { const tasks = (Array.isArray(body.tasks) ? body.tasks : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 20); must(tasks.length, 'List at least one care task'); run('INSERT INTO clients(id,family,name,address,email,needs,tasks) VALUES(?,?,?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), str(body.address, 'Address', 200), body.email ? email(body.email) : '', text(body.needs, 1000), JSON.stringify(tasks.map((t) => t.slice(0, 120)))) })
  route('POST', '/api/carers', 'owner', ({ body }) => { const name = str(body.name, 'Name', 80); must(!get('SELECT 1 FROM carers WHERE name=?', name), 'Already added', 409); run('INSERT INTO carers(id,token,name) VALUES(?,?,?)', id(), id() + id(), name) })
  route('POST', '/api/carers/:id/leave', 'owner', ({ params, user }) => tx(() => { const k = carer(params.id); must(!get('SELECT 1 FROM visits WHERE carer=? AND date>=? AND checkout IS NULL', k.id, today()), 'Reassign their visits first', 409); run('UPDATE carers SET active=0, token=? WHERE id=?', id() + id(), k.id); audit(user.name, `${k.name} left`) }))
  route('POST', '/api/visits', 'staff', ({ body }) => plan(body))
  route('POST', '/api/visits/:id/carer', 'staff', ({ params, body }) => tx(() => { const v = one(params.id); must(!v.checkin, 'Already started', 409); const k = carer(body.carer); must(!overlap('carer', k.id, v.date, v.start, v.length), `${k.name} is already visiting then`, 409); run('UPDATE visits SET carer=? WHERE id=?', k.id, v.id) }))
  route('POST', '/api/visits/:id/cancel', 'staff', ({ params, user }) => { const v = one(params.id); must(!v.checkin, 'Already started', 409); run('DELETE FROM visits WHERE id=?', v.id); audit(user.name, `cancelled a visit on ${v.date}`) })
  route('POST', '/api/visits/:id/seen', 'staff', ({ params, body, user }) => { const v = one(params.id); must(v.concern && !v.seen, 'No open concern', 409); run('UPDATE visits SET seen=? WHERE id=?', `${user.name}: ${str(body.action, 'What was done', 300)}`, v.id); audit(user.name, 'closed a concern') })

  const byCarer = (t) => { const k = get('SELECT * FROM carers WHERE token=? AND active=1', t); must(k, 'That link does not work', 404); return k }
  // A carer sees only today's and tomorrow's own visits.
  const mine = (k) => ({ name: k.name, today: today(), visits: all('SELECT id FROM visits WHERE carer=? AND date IN (?,?) ORDER BY date, start', k.id, today(), addDays(today(), 1)).map((x) => { const v = shape(one(x.id)); return { id: v.id, date: v.date, start: clock(v.start), length: v.length, client: v.clientName, address: v.address, needs: v.needs, tasks: v.tasks, stage: v.stage } }) })
  route('GET', '/api/public/carer/:token', 'anyone', ({ params }) => mine(byCarer(params.token)))
  route('POST', '/api/public/carer/:token', 'anyone', ({ params, body, req }) => { limit('carer:' + req.socket.remoteAddress, 120); const k = byCarer(params.token); act(one(body.id), k, body); return mine(k) })
  // Family see that visits happened and what was done, not staff concerns.
  route('GET', '/api/public/family/:token', 'anyone', ({ params }) => { const c = get('SELECT * FROM clients WHERE family=?', params.token); must(c, 'That link does not work', 404); return { service: setting('service'), name: c.name, visits: all('SELECT date, start, carer, done, note, checkin, checkout FROM visits WHERE client=? AND checkout IS NOT NULL ORDER BY date DESC, start DESC LIMIT 20', c.id).map((v) => ({ date: v.date, start: clock(v.start), carer: get('SELECT name FROM carers WHERE id=?', v.carer).name.split(' ')[0], minutes: Math.round((v.checkout - v.checkin) / 60000), tasks: JSON.parse(v.done), note: v.note })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'today_visits', description: 'Today’s visits with stage and whether late', inputSchema: object({}), run: () => day_(today()).map((v) => ({ time: clock(v.start), client: v.clientName, carer: v.carerName, stage: v.stage, late: v.late })) },
    { name: 'open_concerns', description: 'Concerns raised and not yet acted on', inputSchema: object({}), run: () => concerns().map((v) => ({ date: v.date, client: v.clientName, concern: v.concern })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kindred Care is running: http://localhost:${await build().listen()}`)
