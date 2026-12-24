// Rosterly: shift rota. Weekly drafts are published, open shifts can be claimed,
// swaps need the manager, and nobody is double booked or worked past their limits.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stations(id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS profiles(user_id TEXT PRIMARY KEY, rate INTEGER NOT NULL DEFAULT 1200, max_hours INTEGER NOT NULL DEFAULT 40);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, date TEXT NOT NULL, start INTEGER NOT NULL, finish INTEGER NOT NULL, unpaid INTEGER NOT NULL DEFAULT 0, station_id TEXT NOT NULL REFERENCES stations(id), user_id TEXT, published INTEGER NOT NULL DEFAULT 0, offered INTEGER NOT NULL DEFAULT 0, wanted_by TEXT, clock_in INTEGER, clock_out INTEGER);
CREATE TABLE IF NOT EXISTS leave(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, first TEXT NOT NULL, last TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'asked');
`
const REST = 10 * 60 // minimum minutes between two working days
export const monday = (date) => addDays(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7))
const stamp = (s, at) => Date.parse(s.date + 'T00:00:00Z') / 6e4 + at
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'rosterly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3008), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { business: 'Corner Table', currency: 'USD' })
      for (const s of [['kitchen', 'Kitchen', '#e8590c'], ['floor', 'Floor', '#1c7ed6'], ['bar', 'Bar', '#7048e8']]) run('INSERT OR IGNORE INTO stations VALUES(?,?,?)', ...s)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['business', 'currency'], onRemove: (uid) => run('UPDATE shifts SET user_id=NULL, offered=0, wanted_by=NULL WHERE user_id=? AND date>=?', uid, isoDay(now())) })

  const SHIFT = 'SELECT s.id, s.date, s.start, s.finish, s.unpaid, s.station_id stationId, t.name station, t.color, s.user_id userId, u.name, s.published, s.offered, s.wanted_by wantedBy, w.name wantedName, s.clock_in clockIn, s.clock_out clockOut FROM shifts s JOIN stations t ON t.id=s.station_id LEFT JOIN users u ON u.id=s.user_id LEFT JOIN users w ON w.id=s.wanted_by'
  const shift = (sid) => { const s = get(`${SHIFT} WHERE s.id=?`, String(sid)); must(s, 'Shift not found', 404); return s }
  const minutes = (s) => s.finish - s.start - s.unpaid
  const person = (uid) => { const u = get('SELECT u.id, u.name, u.email, COALESCE(p.rate,1200) rate, COALESCE(p.max_hours,40) maxHours FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=? AND u.active=1', String(uid)); must(u, 'That person is not on the team'); return u }

  // The one gate every assignment passes through.
  function canWork(uid, s) {
    const u = person(uid)
    must(!get("SELECT 1 FROM leave WHERE user_id=? AND status='approved' AND ? BETWEEN first AND last", u.id, s.date), `${u.name} is on leave that day`, 409)
    const near = all('SELECT date, start, finish FROM shifts WHERE user_id=? AND id<>? AND date BETWEEN ? AND ?', u.id, s.id ?? '', addDays(s.date, -1), addDays(s.date, 1))
    for (const o of near) {
      const gap = Math.max(stamp(s, s.start) - stamp(o, o.finish), stamp(o, o.start) - stamp(s, s.finish))
      must(gap >= 0, `${u.name} already works then`, 409)
      must(o.date === s.date || gap >= REST, `${u.name} would get under ${REST / 60} hours rest`, 409)
    }
    const week = monday(s.date)
    const booked = all('SELECT start, finish, unpaid FROM shifts WHERE user_id=? AND id<>? AND date BETWEEN ? AND ?', u.id, s.id ?? '', week, addDays(week, 6)).reduce((n, o) => n + minutes(o), 0)
    must(booked + minutes(s) <= u.maxHours * 60, `${u.name} would be over ${u.maxHours} hours that week`, 409)
  }

  function save(sid, body) {
    const old = sid ? shift(sid) : null
    const s = { id: sid, date: day(body.date), start: int(body.start, 'Start', 0, 1439), finish: int(body.finish, 'Finish', 1, 2160), unpaid: int(body.unpaid ?? 0, 'Break', 0, 180), stationId: String(body.stationId), userId: body.userId || null }
    must(s.finish - s.start > s.unpaid, 'The shift must end after it starts')
    must(get('SELECT 1 FROM stations WHERE id=?', s.stationId), 'Choose a station')
    return tx(() => {
      if (s.userId) canWork(s.userId, s)
      if (old) run('UPDATE shifts SET date=?,start=?,finish=?,unpaid=?,station_id=?,user_id=?,offered=0,wanted_by=NULL WHERE id=?', s.date, s.start, s.finish, s.unpaid, s.stationId, s.userId, sid)
      else { s.id = id(); run('INSERT INTO shifts(id,date,start,finish,unpaid,station_id,user_id) VALUES(?,?,?,?,?,?,?)', s.id, s.date, s.start, s.finish, s.unpaid, s.stationId, s.userId) }
      return { id: s.id }
    })
  }

  const publish = (week, user) => tx(() => {
    const list = all(`${SHIFT} WHERE s.published=0 AND s.date BETWEEN ? AND ?`, week, addDays(week, 6))
    must(list.length, 'Nothing new to publish', 409)
    run('UPDATE shifts SET published=1 WHERE date BETWEEN ? AND ?', week, addDays(week, 6))
    for (const uid of new Set(list.map((s) => s.userId).filter(Boolean))) notify(person(uid).email, `Your shifts, week of ${week}`, list.filter((s) => s.userId === uid).map((s) => `${s.date} ${clock(s.start)}-${clock(s.finish)} ${s.station}`).join('; '))
    audit(user.name, `published the week of ${week}`)
    emit('rota.published', { week, shifts: list.length })
    return { published: list.length }
  })

  const copyWeek = (from, to) => tx(() => {
    must(!get('SELECT 1 FROM shifts WHERE date BETWEEN ? AND ?', to, addDays(to, 6)), 'That week already has shifts', 409)
    let count = 0, open = 0
    for (const s of all(`${SHIFT} WHERE s.date BETWEEN ? AND ? ORDER BY s.date, s.start`, from, addDays(from, 6))) {
      const copy = { ...s, id: id(), date: addDays(to, Math.round((Date.parse(s.date) - Date.parse(from)) / 864e5)) }
      // Someone who can no longer work it leaves the shift open instead.
      if (copy.userId) try { canWork(copy.userId, copy) } catch { copy.userId = null; open++ }
      run('INSERT INTO shifts(id,date,start,finish,unpaid,station_id,user_id) VALUES(?,?,?,?,?,?,?)', copy.id, copy.date, copy.start, copy.finish, copy.unpaid, copy.stationId, copy.userId)
      count++
    }
    must(count, 'That week has no shifts to copy')
    return { count, open }
  })

  function week(date, user) {
    const from = monday(date)
    const boss = user.role === 'owner'
    const shifts = all(`${SHIFT} WHERE s.date BETWEEN ? AND ? ${boss ? '' : 'AND s.published=1'} ORDER BY s.date, s.start`, from, addDays(from, 6))
    const people = all('SELECT u.id, u.name, COALESCE(p.rate,1200) rate, COALESCE(p.max_hours,40) maxHours FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.active=1 ORDER BY u.name')
    const totals = people.map((p) => { const m = shifts.filter((s) => s.userId === p.id).reduce((n, s) => n + minutes(s), 0); return { id: p.id, name: p.name, maxHours: p.maxHours, hours: m / 60, cost: Math.round(m / 60 * p.rate) } })
    return { from, shifts, totals: boss ? totals : totals.filter((t) => t.id === user.id), cost: boss ? totals.reduce((n, t) => n + t.cost, 0) : null }
  }

  // Claiming an open or offered shift asks the manager; it does not move until approved.
  function want(sid, user) {
    const s = shift(sid)
    must(s.published && (!s.userId || s.offered) && s.userId !== user.id && !s.wantedBy && s.date >= isoDay(now()), 'This shift is not available', 409)
    canWork(user.id, s)
    run('UPDATE shifts SET wanted_by=? WHERE id=?', user.id, s.id)
    emit('shift.requested', { id: s.id })
  }
  const settle = (sid, approve, user) => tx(() => {
    const s = shift(sid)
    must(s.wantedBy, 'Nobody has asked for this shift', 409)
    if (approve) { canWork(s.wantedBy, s); run('UPDATE shifts SET user_id=?, offered=0, wanted_by=NULL WHERE id=?', s.wantedBy, s.id) }
    else run('UPDATE shifts SET wanted_by=NULL WHERE id=?', s.id)
    notify(person(s.wantedBy).email, `Shift on ${s.date} ${approve ? 'is yours' : 'was not given to you'}`, `${clock(s.start)}-${clock(s.finish)} ${s.station}`)
    audit(user.name, `${approve ? 'approved' : 'declined'} a shift request`)
  })
  function punch(sid, user) {
    const s = shift(sid)
    must(s.userId === user.id && s.published, 'This is not your shift', 403)
    must(s.date === isoDay(now()), 'You can only clock in on the day', 409)
    must(!s.clockOut, 'Already clocked out', 409)
    run(`UPDATE shifts SET ${s.clockIn ? 'clock_out' : 'clock_in'}=? WHERE id=?`, now().getTime(), s.id)
  }

  route('GET', '/api/week', 'staff', ({ user, query }) => week(/^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : isoDay(now()), user))
  route('POST', '/api/shifts', 'owner', ({ body }) => save(null, body))
  route('PATCH', '/api/shifts/:id', 'owner', ({ params, body }) => save(params.id, body))
  route('DELETE', '/api/shifts/:id', 'owner', ({ params }) => { run('DELETE FROM shifts WHERE id=?', shift(params.id).id) })
  route('POST', '/api/publish', 'owner', ({ body, user }) => publish(monday(day(body.date)), user))
  route('POST', '/api/copy', 'owner', ({ body }) => copyWeek(monday(day(body.from)), monday(day(body.to))))
  route('POST', '/api/shifts/:id/offer', 'staff', ({ params, user }) => { const s = shift(params.id); must(s.userId === user.id && s.date >= isoDay(now()), 'You can only offer your own coming shifts', 403); run('UPDATE shifts SET offered=1-offered, wanted_by=NULL WHERE id=?', s.id) })
  route('POST', '/api/shifts/:id/want', 'staff', ({ params, user }) => want(params.id, user))
  route('POST', '/api/shifts/:id/settle', 'owner', ({ params, body, user }) => settle(params.id, !!body.approve, user))
  route('POST', '/api/shifts/:id/punch', 'staff', ({ params, user }) => punch(params.id, user))
  route('GET', '/api/leave', 'staff', ({ user }) => all(`SELECT l.id, l.first, l.last, l.note, l.status, u.name FROM leave l JOIN users u ON u.id=l.user_id ${user.role === 'owner' ? '' : 'WHERE l.user_id=?'} ORDER BY l.first DESC`, ...(user.role === 'owner' ? [] : [user.id])))
  route('POST', '/api/leave', 'staff', ({ body, user }) => { const first = day(body.first), last = day(body.last); must(last >= first, 'The last day is before the first'); run('INSERT INTO leave(id,user_id,first,last,note) VALUES(?,?,?,?,?)', id(), user.id, first, last, text(body.note, 200)) })
  route('PATCH', '/api/leave/:id', 'owner', ({ params, body }) => tx(() => {
    const l = get('SELECT * FROM leave WHERE id=?', params.id)
    must(l, 'Request not found', 404)
    must(['approved', 'declined'].includes(body.status), 'Approve or decline')
    run('UPDATE leave SET status=? WHERE id=?', body.status, l.id)
    // Approved leave opens that person's shifts for someone else.
    if (body.status === 'approved') run('UPDATE shifts SET user_id=NULL, offered=0, wanted_by=NULL WHERE user_id=? AND date BETWEEN ? AND ?', l.user_id, l.first, l.last)
  }))
  route('GET', '/api/stations', 'staff', () => all('SELECT * FROM stations ORDER BY name'))
  route('POST', '/api/stations', 'owner', ({ body }) => { must(/^#[0-9a-f]{6}$/i.test(body.color), 'Choose a colour'); run('INSERT INTO stations VALUES(?,?,?)', id(), str(body.name, 'Name', 40), body.color) })
  route('PATCH', '/api/profiles/:id', 'owner', ({ params, body }) => { person(params.id); run('INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET rate=excluded.rate, max_hours=excluded.max_hours', params.id, int(body.rate, 'Hourly rate', 0, 1e7), int(body.maxHours, 'Most hours', 1, 80)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'week_rota', description: 'The rota for the week containing a date (YYYY-MM-DD), with hours and cost', inputSchema: object({ date: s }, ['date']), run: (a) => week(day(a.date), { role: 'owner' }) },
    { name: 'add_shift', description: 'Add a draft shift. start and finish are minutes after midnight', inputSchema: object({ date: s, start: { type: 'integer' }, finish: { type: 'integer' }, stationId: s, userId: s }, ['date', 'start', 'finish', 'stationId']), run: (a) => save(null, a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Rosterly is running: http://localhost:${await build().listen()}`)
