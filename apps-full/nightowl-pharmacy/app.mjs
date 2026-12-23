// Nightowl Pharmacy: repeat prescriptions. A patient asks for their repeats,
// a pharmacist (owner or a person marked as pharmacist) checks each request
// before it can be prepared, early repeats are flagged, and collection needs
// the date of birth to match. This is a counter workflow, not a dispensing system.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS patients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, born TEXT NOT NULL, email TEXT NOT NULL, allergies TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS repeats(id TEXT PRIMARY KEY, patient TEXT NOT NULL REFERENCES patients(id), medicine TEXT NOT NULL, directions TEXT NOT NULL, days INTEGER NOT NULL, left INTEGER NOT NULL, review_by TEXT NOT NULL, stopped INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, repeat TEXT NOT NULL REFERENCES repeats(id), state TEXT NOT NULL DEFAULT 'asked', early INTEGER NOT NULL, asked TEXT NOT NULL, pharmacist TEXT, note TEXT NOT NULL DEFAULT '', ready TEXT, collected TEXT, handed_by TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'nightowl-pharmacy', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3146), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { pharmacy: 'Nightowl Pharmacy', currency: 'USD', open: 'Open until midnight, every night', early: '7', pharmacists: '' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['pharmacy', 'open', 'early', 'pharmacists'] })
  const today = () => isoDay(now())
  // Only the owner, or staff the owner names, may make the clinical decision.
  const isPharmacist = (user) => user.role === 'owner' || setting('pharmacists').toLowerCase().split(',').map((x) => x.trim()).includes(user.name.toLowerCase())

  const patient = (pid) => { const p = get('SELECT * FROM patients WHERE id=?', String(pid)); must(p, 'Patient not found', 404); return p }
  const lastCollected = (rid) => get("SELECT MAX(collected) d FROM requests WHERE repeat=? AND state='collected'", rid).d
  const openRequest = (rid) => get("SELECT * FROM requests WHERE repeat=? AND state IN ('asked','approved','ready','query')", rid)
  // When the next supply is due, and why it might not be possible to ask.
  const repeatView = (r) => { const last = lastCollected(r.id); const due = last ? addDays(last.slice(0, 10), r.days) : today(); const open = openRequest(r.id); const blocked = r.stopped ? 'stopped' : r.left < 1 ? 'no repeats left: see your prescriber' : r.review_by < today() ? 'review overdue: see your prescriber' : open ? `already ${open.state === 'query' ? 'with the pharmacist' : open.state}` : ''; return { ...r, due, early: due > addDays(today(), Number(setting('early'))), blocked } }
  const repeatsOf = (pid) => all('SELECT * FROM repeats WHERE patient=? ORDER BY medicine', pid).map(repeatView)

  const ask = (p, ids) => tx(() => { const list = (Array.isArray(ids) ? ids : []).map(String); must(list.length, 'Choose a medicine'); for (const rid of new Set(list)) { const r = get('SELECT * FROM repeats WHERE id=? AND patient=?', rid, p.id); must(r, 'Not on your list', 404); const v = repeatView(r); must(!v.blocked, `${r.medicine}: ${v.blocked}`, 409); run('INSERT INTO requests(id,repeat,early,asked) VALUES(?,?,?,?)', id(), r.id, v.early ? 1 : 0, today()) } emit('repeat.requested', { count: list.length }) })
  const queue = () => all("SELECT q.*, r.medicine, r.directions, r.days, r.left, p.id patient_id, p.name, p.born, p.allergies FROM requests q JOIN repeats r ON r.id=q.repeat JOIN patients p ON p.id=r.patient WHERE q.state IN ('asked','approved','ready','query') OR q.collected LIKE ? ORDER BY q.asked, p.name", today() + '%').map((q) => ({ ...q, others: all('SELECT medicine FROM repeats WHERE patient=? AND id<>? AND stopped=0', q.patient_id, q.repeat).map((x) => x.medicine) }))
  const request = (qid) => { const q = get('SELECT q.*, r.medicine, r.patient, r.left FROM requests q JOIN repeats r ON r.id=q.repeat WHERE q.id=?', String(qid)); must(q, 'Request not found', 404); return q }
  const decide = (qid, b, user) => tx(() => { must(isPharmacist(user), 'Only a pharmacist can do this', 403); const q = request(qid); must(['asked', 'query'].includes(q.state), 'Already decided', 409); const p = patient(q.patient); must(['approve', 'query', 'refuse'].includes(b.decision), 'approve, query or refuse'); const note = text(b.note, 300); must(b.decision === 'approve' || note, 'Say why'); must(b.decision !== 'approve' || !q.early || note, 'This is early: note why it is all right'); const state = { approve: 'approved', query: 'query', refuse: 'refused' }[b.decision]; run('UPDATE requests SET state=?, pharmacist=?, note=? WHERE id=?', state, user.name, note, q.id); if (state !== 'approved') notify(p.email, `Your request needs a word with us`, `Please ring or call in. /?me=${p.token}`); audit(user.name, `request ${state}`) })
  const ready = (qid, user) => { const q = request(qid); must(q.state === 'approved', 'A pharmacist has to approve it first', 409); run("UPDATE requests SET state='ready', ready=? WHERE id=?", today(), q.id); const p = patient(q.patient); notify(p.email, 'Your prescription is ready', `Bring your date of birth. /?me=${p.token}`); audit(user.name, 'marked ready') }
  const collect = (qid, b, user) => tx(() => { const q = request(qid); must(q.state === 'ready', 'Not ready', 409); const p = patient(q.patient); must(String(b.born) === p.born, 'The date of birth does not match. Do not hand it over.', 409); run("UPDATE requests SET state='collected', collected=?, handed_by=? WHERE id=?", today(), user.name, q.id); run('UPDATE repeats SET left=left-1 WHERE id=?', q.repeat); audit(user.name, 'handed over') })

  route('GET', '/api/counter', 'staff', ({ user }) => ({ today: today(), pharmacist: isPharmacist(user), queue: queue() }))
  route('GET', '/api/patients', 'staff', () => all('SELECT * FROM patients ORDER BY name').map(({ token, ...p }) => ({ ...p, link: token, repeats: repeatsOf(p.id) })))
  route('POST', '/api/patients', 'staff', ({ body }) => { const born = day(body.born, 'Date of birth'); must(born <= today(), 'Check the date of birth'); const to = email(body.email), token = id() + id(); run('INSERT INTO patients VALUES(?,?,?,?,?,?)', id(), token, str(body.name, 'Name', 60), born, to, str(body.allergies, 'Allergies (write none if none)', 200)); notify(to, `Order your repeats from ${setting('pharmacy')}`, `/?me=${token}`) })
  route('POST', '/api/patients/:id/repeats', 'staff', ({ params, body, user }) => { must(isPharmacist(user), 'Only a pharmacist can do this', 403); const p = patient(params.id); run('INSERT INTO repeats(id,patient,medicine,directions,days,left,review_by) VALUES(?,?,?,?,?,?,?)', id(), p.id, str(body.medicine, 'Medicine and strength', 100), str(body.directions, 'Directions', 200), int(body.days, 'Days supply', 1, 180), int(body.left, 'Repeats', 1, 24), day(body.review_by, 'Review by')); audit(user.name, 'repeat added') })
  route('POST', '/api/repeats/:id/stop', 'staff', ({ params, user }) => tx(() => { must(isPharmacist(user), 'Only a pharmacist can do this', 403); const r = run('UPDATE repeats SET stopped=1 WHERE id=?', params.id); must(r.changes, 'Not found', 404); run("UPDATE requests SET state='refused', note='medicine stopped' WHERE repeat=? AND state IN ('asked','approved','ready','query')", params.id); audit(user.name, 'repeat stopped') }))
  route('POST', '/api/requests/:id/decide', 'staff', ({ params, body, user }) => decide(params.id, body, user))
  route('POST', '/api/requests/:id/ready', 'staff', ({ params, user }) => ready(params.id, user))
  route('POST', '/api/requests/:id/collect', 'staff', ({ params, body, user }) => collect(params.id, body, user))

  route('GET', '/api/public/about', 'anyone', () => ({ pharmacy: setting('pharmacy'), open: setting('open') }))
  const byToken = (t) => { const p = get('SELECT * FROM patients WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  // The link shows medicines only after the date of birth is given.
  const view = (p) => ({ pharmacy: setting('pharmacy'), open: setting('open'), name: p.name, repeats: repeatsOf(p.id).filter((r) => !r.stopped).map((r) => ({ id: r.id, medicine: r.medicine, directions: r.directions, left: r.left, due: r.due, early: r.early, blocked: r.blocked, state: openRequest(r.id)?.state ?? '' })) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('rx:' + req.socket.remoteAddress, 20); const p = byToken(params.token); limit('rxp:' + p.id, 10); must(String(body.born) === p.born, 'That date of birth does not match', 403); if (body.action === 'ask') ask(p, body.repeats); return view(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'queue_counts', description: 'How many requests are waiting at each step, without patient details', inputSchema: object({}), run: () => queue().reduce((t, q) => ({ ...t, [q.state]: (t[q.state] ?? 0) + 1 }), {}) },
    { name: 'opening_hours', description: 'Pharmacy name and opening times', inputSchema: object({}), run: () => ({ pharmacy: setting('pharmacy'), open: setting('open') }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Nightowl Pharmacy is running: http://localhost:${await build().listen()}`)
