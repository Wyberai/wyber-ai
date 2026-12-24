// Stonebridge Tutoring: confidence first, marks follow. An assessment, a tutor
// matched by subject, stage and free time (up to three in a group), a note after
// every session, and a plain monthly report the parent sees only once it is sent.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS teachers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, subjects TEXT NOT NULL, stages TEXT NOT NULL, slots TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pupils(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, child TEXT NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, subject TEXT NOT NULL, stage TEXT NOT NULL, worry TEXT NOT NULL, assess TEXT NOT NULL, finding TEXT NOT NULL DEFAULT '', goal TEXT NOT NULL DEFAULT '', teacher TEXT REFERENCES teachers(id), slot TEXT, fee INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'assessment');
CREATE TABLE IF NOT EXISTS sessions_(pupil TEXT NOT NULL REFERENCES pupils(id) ON DELETE CASCADE, date TEXT NOT NULL, covered TEXT NOT NULL, confidence INTEGER NOT NULL, attended INTEGER NOT NULL, fee INTEGER NOT NULL, PRIMARY KEY(pupil, date));
CREATE TABLE IF NOT EXISTS reports(pupil TEXT NOT NULL REFERENCES pupils(id) ON DELETE CASCADE, month TEXT NOT NULL, words TEXT NOT NULL, sent TEXT, PRIMARY KEY(pupil, month));
`
export const SUBJECTS = ['Maths', 'Reading', 'Science', 'English', 'Numeracy']
export const STAGES = ['Primary', 'Secondary', 'Exam', 'Adult']
const GROUP = 3
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stonebridge-tutoring', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3326), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { agency: 'Stonebridge Tutoring', currency: 'GBP', phone: '01234 000000', one: '3400', group: '2000' }); if (!get('SELECT 1 FROM teachers LIMIT 1')) for (const [n, su, st, sl] of [['Teacher A', 'Maths,Science,Numeracy', 'Primary,Secondary,Exam,Adult', 'Mon 16:00,Mon 17:00,Wed 17:00,Sat 10:00'], ['Teacher B', 'Reading,English', 'Primary,Secondary,Exam', 'Tue 16:00,Thu 17:00,Sat 11:00']]) run('INSERT INTO teachers VALUES(?,?,?,?,?)', id(), n, su, st, sl) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['agency', 'currency', 'phone', 'one', 'group'] })
  const today = () => isoDay(now())
  const assessments = () => { const out = []; for (let i = 2; out.length < 10 && i < 40; i++) { const d = addDays(today(), i); if (new Date(d + 'T12:00:00').getDay() === 0) continue; if (get('SELECT COUNT(*) n FROM pupils WHERE assess=?', d).n < 3) out.push(d) } return out }
  const pupil = (pid) => { const p = get('SELECT * FROM pupils WHERE id=?', String(pid)); must(p, 'Pupil not found', 404); return p }
  // Teachers who cover the subject and stage, with the slots that still have room.
  const matches = (p, alone) => all('SELECT * FROM teachers ORDER BY name').filter((t) => t.subjects.split(',').includes(p.subject) && t.stages.split(',').includes(p.stage)).flatMap((t) => t.slots.split(',').filter(Boolean).map((slot) => {
    const there = all("SELECT subject, stage, fee FROM pupils WHERE teacher=? AND slot=? AND state='learning' AND id<>?", t.id, slot, p.id)
    // A shared slot is same subject, same stage and was opened as a group.
    const open = !there.length || (!alone && there.length < GROUP && there.every((o) => o.subject === p.subject && o.stage === p.stage && o.fee === Number(setting('group'))))
    return open ? { teacher: t.id, name: t.name, slot, with: there.length } : null
  })).filter(Boolean)
  const enquire = (b) => tx(() => { must(SUBJECTS.includes(b.subject) && STAGES.includes(b.stage), 'Choose a subject and stage'); must(assessments().includes(b.assess), 'That day has filled', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO pupils(id,token,child,parent,email,phone,subject,stage,worry,assess) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.child, 'Learner’s first name', 40), str(b.parent, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.subject, b.stage, text(b.worry, 600), b.assess); notify(mail, `Assessment on ${b.assess}`, 'It is friendly and there is nothing to revise.'); emit('assessment.booked', { date: b.assess }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = pupil(pid)
    if (b.what === 'assessed') { must(p.state === 'assessment', 'Already assessed', 409); run("UPDATE pupils SET finding=?, goal=?, state='matching' WHERE id=?", str(b.finding, 'What you found', 1500), str(b.goal, 'The goal', 300), p.id) }
    else if (b.what === 'match') { must(['matching', 'learning'].includes(p.state), 'Assess first', 409); const alone = b.alone === true || b.alone === 'on'; const m = matches(p, alone).find((x) => x.teacher === b.teacher && x.slot === b.slot); must(m, 'That slot is not free for them', 409); run("UPDATE pupils SET teacher=?, slot=?, fee=?, state='learning' WHERE id=?", m.teacher, m.slot, Number(setting(alone ? 'one' : 'group')), p.id); notify(p.email, `${p.child} is matched`, `${m.name}, ${m.slot}.`) }
    else if (b.what === 'session') { must(p.state === 'learning', 'Not matched yet', 409); const date = day(b.date), attended = b.attended === true || b.attended === 'on'; must(date <= today(), 'That has not happened yet', 409); run('INSERT INTO sessions_ VALUES(?,?,?,?,?,?) ON CONFLICT(pupil,date) DO UPDATE SET covered=excluded.covered, confidence=excluded.confidence, attended=excluded.attended', p.id, date, str(b.covered, 'What you covered', 600), int(b.confidence, 'Confidence', 1, 5), attended ? 1 : 0, p.fee) }
    else if (b.what === 'report') { must(/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month), 'Month as 2027-03'); must(get('SELECT 1 FROM sessions_ WHERE pupil=? AND substr(date,1,7)=?', p.id, b.month), 'No sessions that month', 409); must(!get('SELECT 1 FROM reports WHERE pupil=? AND month=? AND sent IS NOT NULL', p.id, b.month), 'Already sent', 409); run('INSERT INTO reports VALUES(?,?,?,NULL) ON CONFLICT(pupil,month) DO UPDATE SET words=excluded.words', p.id, b.month, str(b.words, 'The note', 2000)) }
    else if (b.what === 'send') { must(run('UPDATE reports SET sent=? WHERE pupil=? AND month=? AND sent IS NULL', today(), p.id, String(b.month)).changes, 'Nothing to send', 404); notify(p.email, `${p.child}’s ${b.month} note`, 'It is on your page.') }
    else { must(b.what === 'stop', 'Unknown action'); run("UPDATE pupils SET state='stopped', teacher=NULL, slot=NULL WHERE id=?", p.id) }
    audit(user.name, `${b.what} ${p.child}`)
  })
  const month = (p, m) => get('SELECT COUNT(*) n, COALESCE(SUM(fee),0) total FROM sessions_ WHERE pupil=? AND substr(date,1,7)=?', p.id, m)
  const view = (p) => ({ ...p, token: undefined, teacherName: get('SELECT name FROM teachers WHERE id=?', p.teacher)?.name ?? '', sessions: all('SELECT date, covered, confidence, attended FROM sessions_ WHERE pupil=? ORDER BY date DESC LIMIT 12', p.id), reports: all('SELECT month, words, sent FROM reports WHERE pupil=? ORDER BY month DESC', p.id), due: month(p, today().slice(0, 7)) })
  const own = (token) => { const p = get('SELECT * FROM pupils WHERE token=?', token); must(p, 'Not found', 404); return p }
  // Parents see sent notes and attendance, not the tutor's working notes.
  const theirs = (p) => { const v = view(p); return { agency: setting('agency'), phone: setting('phone'), currency: setting('currency'), child: p.child, subject: p.subject, stage: p.stage, state: p.state, assess: p.assess, goal: p.goal, slot: p.slot, teacher: v.teacherName, sessions: v.sessions.map((s) => ({ date: s.date, attended: s.attended })), reports: v.reports.filter((r) => r.sent).map((r) => ({ month: r.month, words: r.words, confidence: get('SELECT ROUND(AVG(confidence),1) c FROM sessions_ WHERE pupil=? AND substr(date,1,7)=? AND attended=1', p.id, r.month).c, ...month(p, r.month) })) } }

  route('GET', '/api/public/agency', 'anyone', () => ({ agency: setting('agency'), phone: setting('phone'), currency: setting('currency'), subjects: SUBJECTS, stages: STAGES, one: Number(setting('one')), group: Number(setting('group')), days: assessments() }))
  route('POST', '/api/public/pupils', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/pupil/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/centre', 'staff', () => ({ today: today(), currency: setting('currency'), teachers: all('SELECT * FROM teachers ORDER BY name'), pupils: all("SELECT * FROM pupils WHERE state<>'stopped' ORDER BY rowid").map((p) => ({ ...view(p), options: ['matching', 'learning'].includes(p.state) ? matches(p, false) : [] })) }))
  route('POST', '/api/pupils/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/teachers', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM teachers WHERE name=?', name), 'Already added', 409); run('INSERT INTO teachers VALUES(?,?,?,?,?)', id(), name, str(body.subjects, 'Subjects', 100), str(body.stages, 'Stages', 100), str(body.slots, 'Slots', 300)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'open_slots', description: 'Teaching slots with room for a subject and stage. No learner details.', inputSchema: object({ subject: { type: 'string', enum: SUBJECTS }, stage: { type: 'string', enum: STAGES } }, ['subject', 'stage']), run: (a) => matches({ id: '', subject: a.subject, stage: a.stage }, false).map((m) => ({ teacher: m.name, slot: m.slot, learners: m.with })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stonebridge Tutoring is running: http://localhost:${await build().listen()}`)
