// Meadowsweet Midwives: care that remembers your name. A no cost chat, one named
// midwife with a small caseload around each due month, home visits with notes,
// a birth plan in the family's words, and urgent signs sent straight to a phone.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS families(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, due TEXT NOT NULL, first INTEGER NOT NULL, message TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'chat', chat TEXT, midwife TEXT REFERENCES users(id), plan TEXT NOT NULL DEFAULT '', born TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, family TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, date TEXT NOT NULL, time TEXT NOT NULL, kind TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', advice TEXT NOT NULL DEFAULT '');
`
export const KINDS = ['Antenatal visit', 'Birth planning', 'Home visit', 'Feeding help', 'Postnatal check', 'Partner class']
export const URGENT = ['Bleeding', 'Waters broken before 37 weeks', 'Baby moving less', 'Severe headache or vision change', 'Regular pains before 37 weeks']
export const URGENT_ADVICE = 'Ring 999 or your maternity unit now. Do not wait for a reply.'
const CAP = 3
// Pregnancy is counted as forty weeks ending on the due date.
export const weeks = (due, today) => Math.floor((280 - Math.round((Date.parse(due) - Date.parse(today)) / 86400000)) / 7)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'meadowsweet-midwives', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3369), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { practice: 'Meadowsweet Midwives', currency: 'GBP', phone: '01234 000000', oncall: '07000 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'currency', 'phone', 'oncall'] })
  const today = () => isoDay(now())
  const family = (fid) => { const f = get('SELECT * FROM families WHERE id=?', String(fid)); must(f, 'Not found', 404); return f }
  const visits = (f) => all('SELECT id, date, time, kind, done, notes, advice FROM visits WHERE family=? ORDER BY date, time', f.id)
  const dueThatMonth = (midwife, due) => get("SELECT COUNT(*) n FROM families WHERE midwife=? AND state IN ('care','born') AND substr(due,1,7)=?", midwife, due.slice(0, 7)).n
  const enquire = (b) => tx(() => { const due = day(b.due); const w = weeks(due, today()); must(w >= 4 && w <= 42, 'Check the due date'); const chat = day(b.chat); must(chat > today(), 'Choose a future day for the chat'); const token = id() + id(), mail = email(b.email); run('INSERT INTO families(id,token,name,email,phone,due,first,message,chat,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), due, b.first ? 1 : 0, text(b.message, 1000), chat, now().getTime()); notify(mail, `We will ring on ${chat}`, `Your page: /?family=${token}`); emit('chat.asked', { due: due.slice(0, 7) }); return { token } })
  const mine = (f, user) => must(user.role === 'owner' || f.midwife === user.id, 'Only their midwife may do that', 403)
  const move = (fid, b, user) => tx(() => {
    const f = family(fid)
    must(f.state !== 'closed', 'Closed', 409)
    if (b.what === 'take') { must(f.state === 'chat', 'Already has a midwife', 409); must(dueThatMonth(user.id, f.due) < CAP, `You already have ${CAP} births due that month`, 409); run("UPDATE families SET state='care', midwife=?, chat=NULL WHERE id=?", user.id, f.id); notify(f.email, `${user.name} is your midwife`, 'The same face from first visit to last.') }
    else if (b.what === 'close') { if (f.midwife) mine(f, user); run("UPDATE families SET state='closed' WHERE id=?", f.id); run('DELETE FROM visits WHERE family=? AND done=0', f.id) }
    else {
      must(['care', 'born'].includes(f.state), 'Take them on first', 409); mine(f, user)
      if (b.what === 'visit') { const date = day(b.date); must(date >= today(), 'Not in the past'); const time = str(b.time, 'Time', 5); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Time like 10:00'); must(KINDS.includes(b.kind), 'What kind of visit?'); must(!get('SELECT 1 FROM visits v JOIN families x ON x.id=v.family WHERE x.midwife=? AND v.date=? AND v.time=? AND v.done=0', f.midwife, date, time), 'That time is taken', 409); run('INSERT INTO visits(id,family,date,time,kind) VALUES(?,?,?,?,?)', id(), f.id, date, time, b.kind); notify(f.email, b.kind, `${date} at ${time}, at home.`) }
      else if (b.what === 'done') { const v = get('SELECT * FROM visits WHERE id=? AND family=? AND done=0', String(b.visit), f.id); must(v && v.date <= today(), 'Nothing to complete', 409); run('UPDATE visits SET done=1, notes=?, advice=? WHERE id=?', str(b.notes, 'Clinical notes', 3000), text(b.advice, 1000), v.id) }
      else { must(b.what === 'born' && f.state === 'care', 'Unknown action'); const born = day(b.date); must(born <= today(), 'Not in the future'); run("UPDATE families SET state='born', born=? WHERE id=?", born, f.id) }
    }
    audit(user.name, `${b.what} ${f.id.slice(0, 6)}`)
  })
  const own = (token) => { const f = get('SELECT * FROM families WHERE token=?', token); must(f, 'Not found', 404); return f }
  const theirs = (f) => ({ practice: setting('practice'), phone: setting('phone'), oncall: setting('oncall'), urgent: URGENT, advice: URGENT_ADVICE, today: today(), name: f.name, due: f.due, week: f.born ? null : weeks(f.due, today()), state: f.state, chat: f.chat, born: f.born, plan: f.plan, midwife: f.midwife ? get('SELECT name FROM users WHERE id=?', f.midwife).name : null, visits: visits(f).map(({ notes, ...v }) => v) })

  route('GET', '/api/public/practice', 'anyone', () => ({ practice: setting('practice'), phone: setting('phone'), today: today(), advice: URGENT_ADVICE }))
  route('POST', '/api/public/families', 'anyone', ({ body, req }) => { limit('f:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const f = own(params.token); return tx(() => { must(['care', 'born'].includes(f.state), 'Once you have a midwife', 409); if (body.what === 'plan') run('UPDATE families SET plan=? WHERE id=?', str(body.plan, 'Your wishes', 4000), f.id); else { must(body.what === 'worry', 'Unknown action'); const signs = (Array.isArray(body.signs) ? body.signs : []).filter((s) => URGENT.includes(s)); const note = text(body.note, 600); must(signs.length || note, 'Tell us what is happening'); const mw = get('SELECT email FROM users WHERE id=?', f.midwife); notify(mw.email, `${signs.length ? 'URGENT: ' : ''}${f.name}`, `${signs.join(', ')} ${note} Ring ${f.phone}`); emit('family.worry', { urgent: signs.length > 0 }); return { ...theirs(own(params.token)), answer: signs.length ? URGENT_ADVICE : 'Sent to your midwife. If it gets worse, ring the on call phone.' } } return theirs(own(params.token)) }) })
  route('GET', '/api/caseload', 'staff', ({ user }) => ({ today: today(), kinds: KINDS, families: all("SELECT f.*, u.name midwife_name FROM families f LEFT JOIN users u ON u.id=f.midwife WHERE f.state<>'closed' ORDER BY f.state='born', f.due").map(({ token, ...f }) => { const can = user.role === 'owner' || f.midwife === user.id || f.state === 'chat'; const week = f.born ? null : weeks(f.due, today()); return can ? { ...f, week, mine: f.midwife === user.id || user.role === 'owner', visits: visits(f) } : { id: f.id, name: f.name, midwife_name: f.midwife_name, due: f.due, week, state: f.state, hidden: true } }) }))
  route('POST', '/api/families/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'due_months', description: 'Number of births due by month. No family details.', inputSchema: object({}), run: () => Object.fromEntries(all("SELECT substr(due,1,7) m, COUNT(*) n FROM families WHERE state='care' GROUP BY m ORDER BY m").map((r) => [r.m, r.n])) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Meadowsweet Midwives is running: http://localhost:${await build().listen()}`)
