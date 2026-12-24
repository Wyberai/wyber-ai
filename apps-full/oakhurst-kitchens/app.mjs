// Oakhurst Kitchens: cabinets built around how you cook. A rough estimate from
// the wall run and finish, design visits two a day, a fixed quote split into
// stage payments, and one fitting a week booked into the joinery diary.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, type TEXT NOT NULL, from_ INTEGER NOT NULL, per_metre INTEGER NOT NULL DEFAULT 0, weeks INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, service TEXT NOT NULL REFERENCES services(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, room TEXT NOT NULL, metres REAL NOT NULL, finish TEXT NOT NULL, visit TEXT, slot TEXT, state TEXT NOT NULL DEFAULT 'visit', total INTEGER, fitting TEXT, weeks INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stages(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, label TEXT NOT NULL, amount INTEGER NOT NULL, paid TEXT);
CREATE TABLE IF NOT EXISTS updates(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, date TEXT NOT NULL, note TEXT NOT NULL);
`
const FINISH = { Painted: 1, Oak: 1.35, 'Painted and oak': 1.18 }
const STARTERS = [['Shaker kitchen', 'Build', 650000, 180000, 2], ['Flat front kitchen', 'Build', 520000, 150000, 2], ['Larder unit', 'Build', 180000, 0, 1], ['Island build', 'Build', 240000, 0, 1], ['Worktop swap', 'Refit', 60000, 25000, 1], ['Door respray', 'Refit', 45000, 12000, 1], ['Utility room', 'Build', 260000, 110000, 1], ['Design only', 'Design', 15000, 0, 0]]
export const estimate = (s, metres, finish) => { const mid = (s.from_ + Math.max(0, metres - 2) * s.per_metre) * (FINISH[finish] ?? 1); return { low: Math.round(mid / 10000) * 10000, high: Math.round((mid * 1.25) / 10000) * 10000 } }
const monday = (date) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDay(d) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'oakhurst-kitchens', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3302), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { workshop: 'Oakhurst Kitchens', phone: '01234 000000', currency: 'GBP' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of STARTERS) run('INSERT INTO services(id,name,type,from_,per_metre,weeks) VALUES(?,?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['workshop', 'phone', 'currency'] })
  const today = () => isoDay(now())
  const services = () => all('SELECT * FROM services WHERE active=1 ORDER BY rowid')
  const service = (sid) => { const s = get('SELECT * FROM services WHERE id=? AND active=1', String(sid)); must(s, 'Service not found', 404); return s }
  // Visits are weekdays and Saturdays, at ten or two, from the day after tomorrow.
  const visits = () => { const out = []; for (let i = 2; out.length < 24 && i < 45; i++) { const date = addDays(today(), i); if (new Date(date + 'T12:00:00').getDay() === 0) continue; for (const slot of ['10:00', '14:00']) if (!get("SELECT 1 FROM projects WHERE visit=? AND slot=? AND state<>'closed'", date, slot)) out.push({ date, slot }) } return out }
  // Weeks the workshop already has a fitting in.
  const busy = (except) => { const set = new Set(); for (const p of all("SELECT id, fitting, weeks FROM projects WHERE fitting IS NOT NULL AND state<>'closed'")) if (p.id !== except) for (let w = 0; w < p.weeks; w++) set.add(addDays(p.fitting, w * 7)); return set }
  const weeks = (p) => { const taken = busy(p.id); const out = []; for (let w = monday(addDays(today(), 28)); out.length < 8; w = addDays(w, 7)) if (Array.from({ length: Math.max(1, p.weeks) }, (_, i) => addDays(w, i * 7)).every((x) => !taken.has(x))) out.push(w); return out }
  const view = (p) => ({ ...p, service_name: get('SELECT name FROM services WHERE id=?', p.service).name, stages: all('SELECT * FROM stages WHERE project=? ORDER BY rowid', p.id), updates: all('SELECT date, note FROM updates WHERE project=? ORDER BY rowid DESC', p.id) })
  const project = (pid) => { const p = get('SELECT * FROM projects WHERE id=?', String(pid)); must(p, 'Project not found', 404); return p }
  const enquire = (b) => tx(() => {
    const s = service(b.service)
    must(visits().some((v) => v.date === b.date && v.slot === b.slot), 'That visit time has gone', 409)
    const metres = Number(b.metres); must(Number.isFinite(metres) && metres >= 1 && metres <= 30, 'Wall run in metres, 1 to 30')
    must(Object.hasOwn(FINISH, b.finish), 'Choose a finish')
    const token = id() + id()
    run('INSERT INTO projects(id,token,service,name,email,phone,room,metres,finish,visit,slot,weeks,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, s.id, str(b.name, 'Your name', 80), email(b.email), str(b.phone, 'Phone', 30), text(b.room, 600), metres, b.finish, b.date, b.slot, s.weeks, now().getTime())
    emit('visit.booked', { date: b.date, slot: b.slot, service: s.name })
    notify(email(b.email), `Design visit ${b.date} at ${b.slot}`, 'We will measure and listen; nothing to prepare.')
    return { token }
  })
  // The price is fixed here and split 30, 60 and 10 so that nothing is paid
  // ahead of the work it covers.
  const quote = (pid, b, user) => tx(() => {
    const p = project(pid); must(['visit', 'quoted'].includes(p.state), 'Already agreed', 409)
    const total = int(b.total, 'Price', 100, 1e9)
    const deposit = Math.round(total * 0.3), delivery = Math.round(total * 0.6)
    run('DELETE FROM stages WHERE project=?', p.id)
    for (const [label, amount] of [['Deposit to order timber', deposit], ['When cabinets arrive', delivery], ['When you are happy', total - deposit - delivery]]) run('INSERT INTO stages VALUES(?,?,?,?,NULL)', id(), p.id, label, amount)
    run("UPDATE projects SET state='quoted', total=? WHERE id=?", total, p.id)
    notify(p.email, 'Your drawings and fixed price', 'Open your project page to accept and choose a fitting week.')
    audit(user.name, `quoted ${p.name}`)
  })
  const staff = (pid, b, user) => tx(() => {
    const p = project(pid)
    if (b.what === 'note') run('INSERT INTO updates VALUES(?,?,?)', p.id, today(), str(b.note, 'Update', 300))
    else if (b.what === 'paid') { const s = get('SELECT * FROM stages WHERE id=? AND project=? AND paid IS NULL', String(b.stage), p.id); must(s, 'Nothing to mark', 409); const first = get('SELECT id FROM stages WHERE project=? AND paid IS NULL ORDER BY rowid LIMIT 1', p.id); must(first.id === s.id, 'Take the earlier payment first', 409); run('UPDATE stages SET paid=? WHERE id=?', today(), s.id) }
    else if (b.what === 'fitted') { must(p.state === 'booked', 'No fitting booked', 409); run("UPDATE projects SET state='fitted' WHERE id=?", p.id) }
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE projects SET state='closed' WHERE id=?", p.id) }
    audit(user.name, `${b.what} ${p.name}`)
  })

  route('GET', '/api/public/workshop', 'anyone', () => ({ workshop: setting('workshop'), phone: setting('phone'), currency: setting('currency'), finishes: Object.keys(FINISH), visits: visits(), services: services().map(({ id: i, name, type, from_ }) => ({ id: i, name, type, from: from_ })) }))
  route('GET', '/api/public/estimate', 'anyone', ({ query }) => estimate(service(query.service), Math.min(30, Math.max(1, Number(query.metres) || 3)), query.finish))
  route('POST', '/api/public/projects', 'anyone', ({ body, req }) => { limit('enq:' + req.socket.remoteAddress, 6); return enquire(body) })
  const own = (token) => { const p = get('SELECT * FROM projects WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => { const v = view(p); return { workshop: setting('workshop'), currency: setting('currency'), service: v.service_name, finish: v.finish, state: v.state, visit: v.visit, slot: v.slot, total: v.total, fitting: v.fitting, stages: v.stages.map(({ label, amount, paid }) => ({ label, amount, paid })), updates: v.updates, weeks: v.state === 'quoted' && v.weeks ? weeks(p) : [] } }
  route('GET', '/api/public/project/:token', 'anyone', ({ params, req }) => { limit('p:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/project/:token/accept', 'anyone', ({ params, body, req }) => { limit('pa:' + req.socket.remoteAddress, 10); return tx(() => { const p = own(params.token); must(p.state === 'quoted', 'Nothing to accept', 409); if (p.weeks) must(weeks(p).includes(body.week), 'That week has just been taken', 409); run("UPDATE projects SET state='booked', fitting=? WHERE id=?", p.weeks ? body.week : null, p.id); emit('project.accepted', { total: p.total, week: body.week ?? null }); return theirs(own(params.token)) }) })
  route('GET', '/api/diary', 'staff', () => ({ today: today(), currency: setting('currency'), services: services(), projects: all("SELECT * FROM projects WHERE state<>'closed' ORDER BY COALESCE(fitting, visit), created").map(view) }))
  route('POST', '/api/projects/:id/quote', 'owner', ({ params, body, user }) => quote(params.id, body, user))
  route('POST', '/api/projects/:id', 'staff', ({ params, body, user }) => staff(params.id, body, user))
  route('POST', '/api/services', 'owner', ({ body }) => { run('INSERT INTO services(id,name,type,from_,per_metre,weeks) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET type=excluded.type, from_=excluded.from_, per_metre=excluded.per_metre, weeks=excluded.weeks, active=1', id(), str(body.name, 'Name', 60), str(body.type, 'Type', 30), int(body.from, 'From price', 0, 1e9), int(body.per_metre || 0, 'Per metre', 0, 1e8), int(body.weeks ?? 1, 'Weeks to fit', 0, 6)) })
  route('DELETE', '/api/services/:id', 'owner', ({ params }) => { run('UPDATE services SET active=0 WHERE id=?', service(params.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'joinery_diary', description: 'Upcoming design visits, booked fitting weeks and money still to come', inputSchema: object({}), run: () => all("SELECT * FROM projects WHERE state<>'closed'").map(view).map((p) => ({ customer: p.name, work: p.service_name, state: p.state, visit: p.state === 'visit' ? `${p.visit} ${p.slot}` : null, fitting_week: p.fitting, unpaid: p.stages.filter((s) => !s.paid).reduce((t, s) => t + s.amount, 0) / 100 })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Oakhurst Kitchens is running: http://localhost:${await build().listen()}`)
