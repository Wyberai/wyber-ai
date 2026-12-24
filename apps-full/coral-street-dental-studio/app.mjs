// Coral Street Dental Studio: straight answers about straighter teeth. A scan and
// chat, a written plan with every price before anything is agreed, consent before
// treatment, numbered stages at the patient's pace and instalments against them.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS patients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, born TEXT NOT NULL, want TEXT NOT NULL, visit TEXT, time TEXT, state TEXT NOT NULL DEFAULT 'consult', agreed TEXT, signature TEXT NOT NULL DEFAULT '', months INTEGER NOT NULL DEFAULT 1, stage INTEGER NOT NULL DEFAULT 0, stages INTEGER NOT NULL DEFAULT 0, next TEXT);
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, name TEXT NOT NULL, price INTEGER NOT NULL, why TEXT NOT NULL, optional INTEGER NOT NULL, chosen INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS payments(patient TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, date TEXT NOT NULL, amount INTEGER NOT NULL);
`
export const WANTS = ['Clear aligners', 'Fixed brace', 'Retainers', 'Whitening kit', 'Bonding', 'Veneers', 'Implant', 'Hygiene visit']
const TIMES = ['09:00', '10:30', '12:00', '14:30', '16:00', '17:30']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'coral-street-dental-studio', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3354), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { studio: 'Coral Street Dental Studio', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const slots = () => { const out = []; for (let i = 1; out.length < 18 && i < 30; i++) { const date = addDays(today(), i); if (new Date(date + 'T12:00:00').getDay() === 0) continue; for (const time of TIMES) if (!get("SELECT 1 FROM patients WHERE (visit=? AND time=? AND state<>'closed')", date, time)) out.push({ date, time }) } return out }
  const patient = (pid) => { const p = get('SELECT * FROM patients WHERE id=?', String(pid)); must(p, 'Patient not found', 404); return p }
  const items = (p) => all('SELECT id, name, price, why, optional, chosen FROM items WHERE patient=? ORDER BY optional, rowid', p.id)
  const money_ = (p) => { const total = items(p).filter((i) => i.chosen).reduce((n, i) => n + i.price, 0); const paid = get('SELECT COALESCE(SUM(amount),0) n FROM payments WHERE patient=?', p.id).n; return { total, paid, owing: total - paid, monthly: Math.ceil(total / p.months) } }
  const view = (p) => { const { token, ...rest } = p; return { ...rest, items: items(p), ...money_(p) } }
  const enquire = (b) => tx(() => { must(WANTS.includes(b.want), 'What are you thinking about?'); must(slots().some((s) => s.date === b.date && s.time === b.time), 'That time has gone', 409); const born = day(b.born); must(born <= addDays(today(), -18 * 365 - 4), 'This studio treats adults'); const token = id() + id(), mail = email(b.email); run('INSERT INTO patients(id,token,name,email,phone,born,want,visit,time) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), born, b.want, b.date, b.time); notify(mail, `${b.date} at ${b.time}`, `Scan and chat. Your page: /?plan=${token}`); emit('consult.booked', { date: b.date }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = patient(pid)
    must(p.state !== 'closed', 'Closed', 409)
    if (b.what === 'item') { must(['consult', 'plan'].includes(p.state), 'The plan is agreed. Start a new one for extra work.', 409); run('INSERT INTO items(id,patient,name,price,why,optional,chosen) VALUES(?,?,?,?,?,?,?)', id(), p.id, str(b.name, 'Treatment', 100), int(b.price, 'Price', 0, 1e8), str(b.why, 'Why', 400), b.optional ? 1 : 0, b.optional ? 0 : 1) }
    else if (b.what === 'remove') { must(['consult', 'plan'].includes(p.state), 'The plan is agreed', 409); run('DELETE FROM items WHERE id=? AND patient=?', String(b.item), p.id) }
    else if (b.what === 'send') { must(['consult', 'plan'].includes(p.state) && items(p).some((i) => !i.optional), 'Add the treatment first', 409); run("UPDATE patients SET state='plan', months=?, stages=?, visit=NULL, time=NULL WHERE id=?", int(b.months, 'Months to pay', 1, 24), int(b.stages, 'Stages', 1, 40), p.id); notify(p.email, 'Your written plan', 'Every price is on your page. Take your time.') }
    else if (b.what === 'payment') { must(p.agreed, 'Nothing agreed yet', 409); const amount = int(b.amount, 'Amount', 1, money_(p).owing); run('INSERT INTO payments VALUES(?,?,?)', p.id, today(), amount) }
    else if (b.what === 'stage') { must(p.state === 'treatment', 'Not in treatment', 409); must(p.stage < p.stages, 'All stages done', 409); const stage = p.stage + 1; const m = money_(p); const due = Math.min(m.total, Math.ceil(m.total * Math.min(stage, p.months) / p.months)); must(m.paid >= due || stage === 1, 'An instalment is behind', 409); run('UPDATE patients SET stage=?, next=?, state=? WHERE id=?', stage, stage < p.stages ? day(b.next) : null, stage < p.stages ? 'treatment' : 'retain', p.id); notify(p.email, `Stage ${stage} of ${p.stages}`, stage < p.stages ? `Next visit ${b.next}.` : 'Finished. Wear your retainer.') }
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE patients SET state='closed', visit=NULL WHERE id=?", p.id) }
    audit(user.name, `${b.what} ${p.name}`)
  })
  const own = (token) => { const p = get('SELECT * FROM patients WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => { const { id: _, email: __, born: ___, phone: ____, ...v } = view(p); return { studio: setting('studio'), phone: setting('phone'), currency: setting('currency'), ...v, items: p.state === 'consult' ? [] : v.items } }

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), wants: WANTS, slots: slots() }))
  route('POST', '/api/public/patients', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/plan/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/plan/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const p = own(params.token); tx(() => { must(p.state === 'plan', 'Nothing to decide', 409); if (body.what === 'choose') must(run('UPDATE items SET chosen=? WHERE id=? AND patient=? AND optional=1', body.chosen ? 1 : 0, String(body.item), p.id).changes, 'Not an optional item', 409); else { must(body.what === 'agree', 'Unknown action'); const sig = str(body.signature, 'Signature', 80); must(sig.toLowerCase() === p.name.toLowerCase(), 'Type your name exactly to agree'); run("UPDATE patients SET state='treatment', agreed=?, signature=? WHERE id=?", today(), sig, p.id); emit('plan.agreed', {}) } }); return theirs(own(params.token)) })
  route('GET', '/api/chair', 'staff', () => ({ today: today(), currency: setting('currency'), patients: all("SELECT * FROM patients WHERE state<>'closed' ORDER BY COALESCE(visit, next, '9999'), name").map(view) }))
  route('POST', '/api/patients/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'consult_slots', description: 'Free scan and chat times', inputSchema: object({}), run: () => slots() })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Coral Street Dental Studio is running: http://localhost:${await build().listen()}`)
