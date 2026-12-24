// Silverbirch Care at Home: the same friendly face at the door. Each client is
// given a team of no more than three carers, visits are only rostered to that
// team without clashes, carers clock in and out with a note, and the family sees
// what happened.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS carers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, checked TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, person TEXT NOT NULL, contact TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, need TEXT NOT NULL, home TEXT NOT NULL, care TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'enquiry');
CREATE TABLE IF NOT EXISTS team(client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, carer TEXT NOT NULL REFERENCES carers(id), PRIMARY KEY(client, carer));
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, carer TEXT NOT NULL REFERENCES carers(id), date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, kind TEXT NOT NULL, arrived TEXT, left_ TEXT, note TEXT NOT NULL DEFAULT '', concern INTEGER NOT NULL DEFAULT 0);
`
export const NEEDS = ['Morning help', 'Meal visit', 'Companionship', 'Medication prompt', 'Respite day', 'Night sitting', 'Hospital discharge', 'Shopping trip']
const TEAM = 3
const mins = (hhmm) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm), 'Time as 08:30'); const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'silverbirch-care-at-home', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3336), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { agency: 'Silverbirch Care at Home', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['agency', 'phone'] })
  const today = () => isoDay(now())
  const client = (cid) => { const c = get('SELECT * FROM clients WHERE id=?', String(cid)); must(c, 'Client not found', 404); return c }
  const team = (cid) => all('SELECT k.id, k.name FROM team t JOIN carers k ON k.id=t.carer WHERE t.client=? ORDER BY k.name', cid)
  const enquire = (b) => tx(() => { must(NEEDS.includes(b.need), 'What would help?'); const token = id() + id(), mail = email(b.email); run('INSERT INTO clients(id,token,person,contact,email,phone,need,home) VALUES(?,?,?,?,?,?,?,?)', id(), token, str(b.person, 'Who needs care', 80), str(b.contact, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.need, str(b.home, 'Their address', 200)); notify(mail, 'We will ring you to arrange a visit', `Or ring us on ${setting('phone')}.`); emit('care.enquiry', {}); return { token } })
  // A carer cannot be in two homes at once, with 15 minutes to get between them.
  const clash = (carer, date, start, minutes, except = '') => get('SELECT 1 FROM visits WHERE carer=? AND date=? AND id<>? AND start < ? AND start + minutes + 15 > ?', carer, date, except, start + minutes + 15, start)
  const roster = (c, b) => { must(c.state === 'care', 'Start their care first', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); const start = mins(b.time), minutes = int(b.minutes, 'Minutes', 15, 720); must(team(c.id).some((k) => k.id === b.carer), 'Not one of their carers', 409); must(NEEDS.includes(b.kind), 'Kind of visit'); const weeks = int(b.weeks || 1, 'Weeks', 1, 8); for (let i = 0; i < weeks; i++) { const d = addDays(date, i * 7); must(!clash(b.carer, d, start, minutes), `That carer is busy on ${d}`, 409); run('INSERT INTO visits(id,client,carer,date,start,minutes,kind) VALUES(?,?,?,?,?,?,?)', id(), c.id, b.carer, d, start, minutes, b.kind) } }
  const move = (cid, b, user) => tx(() => {
    const c = client(cid)
    if (b.what === 'start') { must(c.state !== 'care', 'Already started', 409); run("UPDATE clients SET state='care', care=? WHERE id=?", str(b.care, 'Care notes', 2000), c.id); notify(c.email, `Care for ${c.person}`, 'You can follow visits on your family page.') }
    else if (b.what === 'add') { const k = get('SELECT * FROM carers WHERE id=?', String(b.carer)); must(k, 'Carer not found', 404); must(k.checked >= today(), `${k.name}’s background check has lapsed`, 409); must(team(c.id).length < TEAM, `No more than ${TEAM} carers for one person`, 409); must(!team(c.id).some((t) => t.id === k.id), 'Already on the team', 409); run('INSERT INTO team VALUES(?,?)', c.id, k.id) }
    else if (b.what === 'remove') { must(!get('SELECT 1 FROM visits WHERE client=? AND carer=? AND date>=? AND arrived IS NULL', c.id, String(b.carer), today()), 'They still have visits rostered', 409); run('DELETE FROM team WHERE client=? AND carer=?', c.id, String(b.carer)) }
    else if (b.what === 'roster') roster(c, b)
    else if (b.what === 'unroster') must(run('DELETE FROM visits WHERE id=? AND client=? AND arrived IS NULL', String(b.visit), c.id).changes, 'Cannot remove that', 409)
    else { must(b.what === 'end', 'Unknown action'); run("UPDATE clients SET state='ended' WHERE id=?", c.id); run('DELETE FROM visits WHERE client=? AND date>=? AND arrived IS NULL', c.id, today()) }
    audit(user.name, `${b.what} ${c.person}`)
  })
  const clockIn = (vid, b, user) => tx(() => { const v = get('SELECT * FROM visits WHERE id=?', String(vid)); must(v && v.date === today(), 'Not one of today’s visits', 404); if (b.what === 'arrive') { must(!v.arrived, 'Already clocked in', 409); run('UPDATE visits SET arrived=? WHERE id=?', now().toISOString(), v.id) } else { must(b.what === 'leave' && v.arrived && !v.left_, 'Clock in first', 409); const concern = b.concern === true || b.concern === 'on'; run('UPDATE visits SET left_=?, note=?, concern=? WHERE id=?', now().toISOString(), str(b.note, 'What happened', 800), concern ? 1 : 0, v.id); if (concern) { notify(client(v.client).email, 'Please ring us about today’s visit', `Ring ${setting('phone')}.`); emit('visit.concern', {}) } } audit(user.name, `${b.what} visit`) })
  const own = (token) => { const c = get('SELECT * FROM clients WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ agency: setting('agency'), phone: setting('phone'), person: c.person, state: c.state, carers: team(c.id).map((k) => k.name), visits: all("SELECT v.date, v.start, v.minutes, v.kind, k.name carer, v.arrived, v.left_, v.note FROM visits v JOIN carers k ON k.id=v.carer WHERE v.client=? AND v.date>=? AND v.date<=? ORDER BY v.date DESC, v.start", c.id, addDays(today(), -7), addDays(today(), 7)).map((v) => ({ ...v, time: clock(v.start) })) })

  route('GET', '/api/public/agency', 'anyone', () => ({ agency: setting('agency'), phone: setting('phone'), needs: NEEDS }))
  route('POST', '/api/public/clients', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/rota', 'staff', () => ({ today: today(), needs: NEEDS, carers: all('SELECT * FROM carers ORDER BY name'), clients: all("SELECT id, person, contact, email, phone, need, home, care, state, token FROM clients WHERE state<>'ended' ORDER BY state DESC, person").map((c) => ({ ...c, team: team(c.id), upcoming: all('SELECT v.id, v.date, v.start, v.minutes, v.kind, k.name carer FROM visits v JOIN carers k ON k.id=v.carer WHERE v.client=? AND v.date>=? AND v.arrived IS NULL ORDER BY v.date, v.start LIMIT 8', c.id, today()).map((v) => ({ ...v, time: clock(v.start) })) })), todays: all('SELECT v.id, v.start, v.minutes, v.kind, v.arrived, v.left_, v.note, v.concern, c.person, c.home, c.care, k.name carer FROM visits v JOIN clients c ON c.id=v.client JOIN carers k ON k.id=v.carer WHERE v.date=? ORDER BY v.start', today()).map((v) => ({ ...v, time: clock(v.start) })) }))
  route('POST', '/api/clients/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => clockIn(params.id, body, user))
  route('POST', '/api/carers', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60), checked = day(body.checked); run('INSERT INTO carers VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET checked=excluded.checked', id(), name, checked) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'rota_gaps', description: 'Today’s visits by time and whether a carer has clocked in. No client details.', inputSchema: object({}), run: () => all('SELECT start, minutes, kind, arrived IS NOT NULL AS arrived FROM visits WHERE date=? ORDER BY start', today()).map((v) => ({ time: clock(v.start), minutes: v.minutes, kind: v.kind, arrived: !!v.arrived })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Silverbirch Care at Home is running: http://localhost:${await build().listen()}`)
