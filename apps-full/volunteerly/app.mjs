// Volunteerly: volunteer rotas. Events with shifts that need people and skills,
// private sign-up pages, no double-booking, reminders, attendance and hours.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS volunteers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, skills TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, event TEXT NOT NULL, role TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, needed INTEGER NOT NULL, skill TEXT NOT NULL DEFAULT '', reminded INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS signups(slot_id TEXT NOT NULL REFERENCES slots(id), volunteer_id TEXT NOT NULL REFERENCES volunteers(id), state TEXT NOT NULL DEFAULT 'booked', at INTEGER NOT NULL, PRIMARY KEY(slot_id, volunteer_id));
`
const time = (t) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(t ?? ''), 'Time as HH:MM'); return t }
const hours = (a, b) => (Number(b.slice(0, 2)) * 60 + Number(b.slice(3)) - Number(a.slice(0, 2)) * 60 - Number(a.slice(3))) / 60
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'volunteerly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3050), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { charity: 'Riverside Community Trust' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['charity'] })
  const today = () => isoDay(now())

  const volunteer = (v) => { const x = get('SELECT * FROM volunteers WHERE id=?', String(v)); must(x, 'Volunteer not found', 404); return x }
  const slot = (s) => { const x = get('SELECT * FROM slots WHERE id=?', String(s)); must(x, 'Shift not found', 404); return x }
  const skills = (s) => String(s ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
  const people = (sid) => all("SELECT v.id, v.name, s.state FROM signups s JOIN volunteers v ON v.id=s.volunteer_id WHERE slot_id=? AND s.state<>'cancelled' ORDER BY s.at, s.rowid", sid)
  const shape = (s) => { const p = people(s.id); return { ...s, people: p, filled: p.length, gap: Math.max(0, s.needed - p.length), hours: hours(s.start, s.end) } }
  const upcoming = (from = today()) => all('SELECT * FROM slots WHERE date>=? ORDER BY date, start, role', from).map(shape)
  const book = (sid, vid) => tx(() => {
    const s = slot(sid), v = volunteer(vid)
    must(v.active, 'They are marked inactive', 409)
    must(s.date >= today(), 'That shift has passed', 409)
    must(!s.skill || skills(v.skills).includes(s.skill.toLowerCase()), `This shift needs: ${s.skill}`, 409)
    must(people(s.id).length < s.needed, 'That shift is full', 409)
    const clash = get("SELECT x.role, x.start FROM signups u JOIN slots x ON x.id=u.slot_id WHERE u.volunteer_id=? AND u.state<>'cancelled' AND x.date=? AND x.id<>? AND x.start<? AND x.end>?", v.id, s.date, s.id, s.end, s.start)
    must(!clash, `Clashes with ${clash?.role} at ${clash?.start}`, 409)
    run("INSERT INTO signups VALUES(?,?,'booked',?) ON CONFLICT(slot_id,volunteer_id) DO UPDATE SET state='booked', at=excluded.at", s.id, v.id, now().getTime())
    emit('shift.booked', { role: s.role, date: s.date })
  })
  const cancel = (sid, vid, byVolunteer) => tx(() => {
    const s = slot(sid)
    must(s.date >= today(), 'That shift has passed', 409)
    const r = run("UPDATE signups SET state='cancelled' WHERE slot_id=? AND volunteer_id=? AND state='booked'", s.id, String(vid))
    must(r.changes, 'Not booked on that shift', 404)
    if (byVolunteer) emit('shift.cancelled', { role: s.role, date: s.date })
  })
  const mark = (sid, vid, state, user) => tx(() => {
    const s = slot(sid)
    must(s.date <= today(), 'It has not happened yet', 409)
    must(['attended', 'missed'].includes(state), 'Attended or missed')
    const r = run("UPDATE signups SET state=? WHERE slot_id=? AND volunteer_id=? AND state<>'cancelled'", state, s.id, String(vid))
    must(r.changes, 'They were not on that shift', 404)
    audit(user.name, `marked ${state}`)
  })
  // One message per person per shift, for tomorrow.
  const remind = () => tx(() => {
    const t = addDays(today(), 1)
    let sent = 0
    for (const s of all('SELECT * FROM slots WHERE date=? AND reminded=0', t)) {
      for (const p of people(s.id)) { const v = volunteer(p.id); notify(v.email, `Tomorrow: ${s.role} at ${s.start}`, `${s.event}. Can't make it? /?me=${v.token}`); sent++ }
      if (people(s.id).length) run('UPDATE slots SET reminded=1 WHERE id=?', s.id)
    }
    return { sent }
  })
  const roster = () => all('SELECT * FROM volunteers ORDER BY name').map(({ token, ...v }) => {
    const done = all("SELECT s.state, x.start, x.end FROM signups s JOIN slots x ON x.id=s.slot_id WHERE volunteer_id=? AND s.state IN ('attended','missed')", v.id)
    return { ...v, token, hours: done.filter((d) => d.state === 'attended').reduce((n, d) => n + hours(d.start, d.end), 0), shifts: done.filter((d) => d.state === 'attended').length, missed: done.filter((d) => d.state === 'missed').length }
  })

  route('GET', '/api/slots', 'staff', ({ query }) => upcoming(query.from ? day(query.from) : addDays(today(), -14)))
  route('POST', '/api/slots', 'staff', ({ body }) => tx(() => {
    const start = time(body.start), end = time(body.end)
    must(end > start, 'It must end after it starts')
    const repeat = int(body.weeks ?? 1, 'Weeks', 1, 26), date = day(body.date)
    for (let w = 0; w < repeat; w++) run('INSERT INTO slots(id,event,role,date,start,end,needed,skill) VALUES(?,?,?,?,?,?,?,?)', id(), str(body.event, 'Event', 120), str(body.role, 'Role', 80), addDays(date, w * 7), start, end, int(body.needed, 'People needed', 1, 200), text(body.skill, 40))
  }))
  route('POST', '/api/slots/:id/book', 'staff', ({ params, body }) => book(params.id, body.volunteerId))
  route('POST', '/api/slots/:id/cancel', 'staff', ({ params, body }) => cancel(params.id, body.volunteerId))
  route('POST', '/api/slots/:id/mark', 'staff', ({ params, body, user }) => mark(params.id, body.volunteerId, body.state, user))
  route('POST', '/api/remind', 'staff', remind)
  route('GET', '/api/volunteers', 'staff', roster)
  const join_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM volunteers WHERE email=?', to), 'That email is already registered', 409); const vid = id(), token = id() + id(); run('INSERT INTO volunteers(id,token,name,email,skills) VALUES(?,?,?,?,?)', vid, token, str(b.name, 'Name', 120), to, skills(b.skills).join(', ')); return { id: vid, token, email: to } }
  route('POST', '/api/volunteers', 'staff', ({ body }) => { const v = join_(body); notify(v.email, `Your ${setting('charity')} shifts`, `Choose shifts: /?me=${v.token}`); return { id: v.id } })
  route('PATCH', '/api/volunteers/:id', 'staff', ({ params, body }) => { const v = volunteer(params.id); run('UPDATE volunteers SET skills=?, active=? WHERE id=?', body.skills != null ? skills(body.skills).join(', ') : v.skills, body.active != null ? (body.active ? 1 : 0) : v.active, v.id) })

  // Public joining sends the link by email only, so nobody can claim someone else's address.
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => tx(() => { limit('join:' + req.socket.remoteAddress, 5); const to = email(body.email); const old = get('SELECT token FROM volunteers WHERE email=?', to); const token = old?.token ?? join_({ ...body, skills: '' }).token; notify(to, `Your ${setting('charity')} shifts`, `Choose shifts: /?me=${token}`); return { ok: true } }))
  const byToken = (t) => { const v = get('SELECT * FROM volunteers WHERE token=?', t); must(v, 'That link does not work', 404); return v }
  const mine = (v) => ({ charity: setting('charity'), name: v.name, shifts: upcoming().map((s) => { const booked = s.people.some((p) => p.id === v.id); return { id: s.id, event: s.event, role: s.role, date: s.date, start: s.start, end: s.end, gap: s.gap, skill: s.skill, booked, can: !booked && s.gap > 0 && (!s.skill || skills(v.skills).includes(s.skill.toLowerCase())) } }).filter((s) => s.booked || s.gap > 0), hours: roster().find((r) => r.id === v.id).hours })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 60); const v = byToken(params.token); if (body.cancel) cancel(body.slot, v.id, true); else book(body.slot, v.id); return mine(v) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'shifts', description: 'Upcoming shifts with who is booked and the gaps', inputSchema: object({}), run: () => upcoming() },
    { name: 'volunteers', description: 'Volunteers with skills, hours and missed shifts', inputSchema: object({}), run: () => roster().map(({ token, email: e, ...v }) => v) },
    { name: 'book_shift', description: 'Book a volunteer onto a shift', inputSchema: object({ shiftId: s, volunteerId: s }, ['shiftId', 'volunteerId']), run: (a) => { book(a.shiftId, a.volunteerId); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Volunteerly is running: http://localhost:${await build().listen()}`)
