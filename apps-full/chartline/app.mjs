// Chartline: the clinic day. Providers, appointment types of different lengths,
// arrivals and rooms, waiting times, no-shows, and a waiting-room display.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS types(id TEXT PRIMARY KEY, name TEXT NOT NULL, minutes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS patients(id TEXT PRIMARY KEY, name TEXT NOT NULL, dob TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', UNIQUE(name, dob));
CREATE TABLE IF NOT EXISTS appts(id TEXT PRIMARY KEY, code TEXT NOT NULL, patient_id TEXT NOT NULL REFERENCES patients(id), provider_id TEXT NOT NULL, type_id TEXT NOT NULL REFERENCES types(id), date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', room_id TEXT, arrived INTEGER, called INTEGER, done INTEGER, reason TEXT NOT NULL DEFAULT '');
`
const hm = (v) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(v), 'A time looks like 09:30'); return Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) }
export const clockOf = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'chartline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3027), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { clinic: 'Alder Street Clinic', open: '08:00', close: '18:00' })
      if (process.env.SAMPLE === 'off') return
      for (const t of [['t1', 'Consultation', 20], ['t2', 'Long consultation', 40], ['t3', 'Blood test', 10]]) run('INSERT OR IGNORE INTO types VALUES(?,?,?)', ...t)
      for (const r of [['r1', 'Room 1'], ['r2', 'Room 2'], ['r3', 'Phlebotomy']]) run('INSERT OR IGNORE INTO rooms VALUES(?,?)', ...r)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['clinic', 'open', 'close'] })
  const today = () => isoDay(now())

  const APPT = 'SELECT a.*, p.name patient, p.dob, p.phone, t.name type, u.name provider, r.name room FROM appts a JOIN patients p ON p.id=a.patient_id JOIN types t ON t.id=a.type_id LEFT JOIN users u ON u.id=a.provider_id LEFT JOIN rooms r ON r.id=a.room_id'
  const appt = (aid) => { const a = get(`${APPT} WHERE a.id=?`, String(aid)); must(a, 'Appointment not found', 404); return a }
  const shape = (a) => {
    const t = now().getTime()
    const waiting = a.state === 'arrived' ? Math.round((t - a.arrived) / 60000) : a.called && a.arrived ? Math.round((a.called - a.arrived) / 60000) : null
    return { ...a, time: clockOf(a.start), waiting }
  }
  const dayList = (date, provider) => all(`${APPT} WHERE a.date=? AND a.state<>'cancelled' ${provider ? 'AND a.provider_id=?' : ''} ORDER BY a.start`, ...[date, provider].filter(Boolean)).map(shape)

  function book(b) {
    return tx(() => {
      const t = get('SELECT * FROM types WHERE id=?', String(b.typeId))
      must(t, 'Choose an appointment type')
      must(get('SELECT 1 FROM users WHERE id=? AND active=1', String(b.providerId)), 'Choose who they will see')
      const date = day(b.date), start = hm(b.time)
      must(date >= today(), 'Choose today or later')
      must(start >= hm(setting('open')) && start + t.minutes <= hm(setting('close')), `The clinic is open ${setting('open')} to ${setting('close')}`)
      const clash = get("SELECT start FROM appts WHERE provider_id=? AND date=? AND state<>'cancelled' AND start<? AND start+minutes>?", b.providerId, date, start + t.minutes, start)
      must(!clash, `That provider already has ${clockOf(clash?.start ?? 0)}`, 409)
      const name = str(b.patient, 'Patient name', 120), dob = day(b.dob)
      must(dob <= today(), 'Check the date of birth')
      let p = get('SELECT * FROM patients WHERE name=? AND dob=?', name, dob)
      if (!p) { p = { id: id() }; run('INSERT INTO patients VALUES(?,?,?,?)', p.id, name, dob, text(b.phone, 40)) }
      else must(!get("SELECT 1 FROM appts WHERE patient_id=? AND date=? AND state<>'cancelled' AND start<? AND start+minutes>?", p.id, date, start + t.minutes, start), 'This patient is already booked then', 409)
      const aid = id()
      run('INSERT INTO appts(id,code,patient_id,provider_id,type_id,date,start,minutes,reason) VALUES(?,?,?,?,?,?,?,?,?)', aid, id().slice(0, 4).toUpperCase(), p.id, b.providerId, t.id, date, start, t.minutes, text(b.reason, 200))
      emit('appointment.booked', { date, time: b.time })
      return { id: aid }
    })
  }
  const move = (aid, b, user) => tx(() => {
    const a = appt(aid), t = now().getTime()
    if (b.action === 'arrive') { must(a.state === 'booked' && a.date === today(), 'Only today’s bookings can arrive', 409); run("UPDATE appts SET state='arrived', arrived=? WHERE id=?", t, a.id) }
    else if (b.action === 'room') {
      must(a.state === 'arrived', 'Not waiting', 409)
      const r = get('SELECT * FROM rooms WHERE id=?', String(b.roomId))
      must(r, 'Choose a room')
      must(!get("SELECT 1 FROM appts WHERE room_id=? AND state='in room'", r.id), `${r.name} is occupied`, 409)
      run("UPDATE appts SET state='in room', room_id=?, called=? WHERE id=?", r.id, t, a.id)
    } else if (b.action === 'done') { must(a.state === 'in room', 'Not in a room', 409); run("UPDATE appts SET state='done', done=? WHERE id=?", t, a.id) }
    else if (b.action === 'noshow') { must(a.state === 'booked' && (a.date < today() || (a.date === today() && now().getHours() * 60 + now().getMinutes() > a.start + 10)), 'It is too early to call this a no-show', 409); run("UPDATE appts SET state='no-show' WHERE id=?", a.id) }
    else if (b.action === 'cancel') { must(a.state === 'booked', 'Only a booking can be cancelled', 409); run("UPDATE appts SET state='cancelled' WHERE id=?", a.id) }
    else must(false, 'Unknown action')
    audit(user.name, `${b.action} ${a.time ?? clockOf(a.start)}`)
  })
  const stats = () => {
    const past = all("SELECT state, arrived, called, done, minutes FROM appts WHERE state<>'cancelled' AND date<=?", today())
    const seen = past.filter((a) => a.called)
    const closed = past.filter((a) => ['done', 'no-show'].includes(a.state))
    return { seen: past.filter((a) => a.state === 'done').length, noShow: closed.length ? Math.round(closed.filter((a) => a.state === 'no-show').length / closed.length * 100) : 0, wait: seen.length ? Math.round(seen.reduce((n, a) => n + (a.called - a.arrived), 0) / seen.length / 60000) : 0 }
  }

  route('GET', '/api/day', 'staff', ({ query }) => ({ appts: dayList(query.date ? day(query.date) : today(), query.provider || null), rooms: all('SELECT r.*, (SELECT p.name FROM appts a JOIN patients p ON p.id=a.patient_id WHERE a.room_id=r.id AND a.state=\'in room\') occupant FROM rooms r ORDER BY r.name') }))
  route('POST', '/api/appts', 'staff', ({ body }) => book(body))
  route('POST', '/api/appts/:id/move', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('GET', '/api/types', 'staff', () => all('SELECT * FROM types ORDER BY minutes'))
  route('POST', '/api/types', 'owner', ({ body }) => { run('INSERT INTO types VALUES(?,?,?)', id(), str(body.name, 'Name', 80), int(body.minutes, 'Minutes', 5, 240)) })
  route('POST', '/api/rooms', 'owner', ({ body }) => { run('INSERT INTO rooms VALUES(?,?)', id(), str(body.name, 'Name', 60)) })
  route('GET', '/api/stats', 'owner', stats)
  // The wall screen shows ticket codes and rooms only: never names or reasons.
  route('GET', '/api/public/display', 'anyone', () => {
    const list = all("SELECT a.code, a.state, a.arrived, r.name room FROM appts a LEFT JOIN rooms r ON r.id=a.room_id WHERE a.date=? AND a.state IN ('arrived','in room') ORDER BY a.arrived", today())
    return { clinic: setting('clinic'), called: list.filter((a) => a.state === 'in room').map(({ code, room }) => ({ code, room })), waiting: list.filter((a) => a.state === 'arrived').map((a) => a.code) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'clinic_day', description: 'Appointments for a date with state and waiting minutes', inputSchema: object({ date: s }), run: (a) => dayList(a.date || today()).map(({ dob, phone, reason, ...x }) => x) },
    { name: 'clinic_stats', description: 'Patients seen, no-show rate and average wait', inputSchema: object({}), run: () => stats() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Chartline is running: http://localhost:${await build().listen()}`)
