// Larkspur Dental: calm care for nervous teeth. Real slots across two chairs
// with longer appointments, one held back each day for emergencies, a note of
// what frightens each patient, confirmation, and six-month recalls.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS treatments(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, area TEXT NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL, urgent INTEGER NOT NULL DEFAULT 0, recall INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, treatment TEXT NOT NULL REFERENCES treatments(id), date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, chair INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, worry TEXT NOT NULL, signals TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', created INTEGER NOT NULL);
`
const SIGNALS = ['Stop when I raise a hand', 'Explain each step first', 'No sounds without warning', 'Let me wear headphones', 'Do not tip me right back']
const STARTERS = [['Check-up and clean', 'General', 6500, 45, 0, 182], ['White fillings', 'General', 12000, 60, 0, 0], ['Gentle whitening', 'Cosmetic', 29000, 60, 0, 0], ['Children’s first visit', 'Children', 4000, 45, 0, 182], ['Clear aligners', 'Cosmetic', 90000, 45, 0, 0], ['Emergency slot', 'General', 8500, 45, 1, 0], ['Night guard', 'General', 22000, 30, 0, 0], ['Crown fitting', 'General', 56000, 75, 0, 0]]
const OPEN = 9 * 60, CLOSE = 17 * 60, LUNCH = [12 * 60 + 30, 13 * 60 + 30], HELD = 14 * 60
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'larkspur-dental', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3300), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { practice: 'Larkspur Dental', phone: '01234 000000', currency: 'GBP' }); if (!get('SELECT 1 FROM treatments LIMIT 1')) for (const t of STARTERS) run('INSERT INTO treatments(id,name,area,price,minutes,urgent,recall) VALUES(?,?,?,?,?,?,?)', id(), ...t) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'phone', 'currency'] })
  const today = () => isoDay(now())
  const minuteNow = () => now().getHours() * 60 + now().getMinutes()
  const treatments = () => all('SELECT * FROM treatments WHERE active=1 ORDER BY rowid')
  const treatment = (tid) => { const t = get('SELECT * FROM treatments WHERE id=? AND active=1', String(tid)); must(t, 'Treatment not found', 404); return t }
  const weekend = (date) => [0, 6].includes(new Date(date + 'T12:00:00').getDay())
  const taken = (date, chair, from, to) => !!get("SELECT 1 FROM visits WHERE date=? AND chair=? AND state<>'cancelled' AND start<? AND start+minutes>?", date, chair, to, from)
  // Chair two keeps 14:00 free for emergencies until the day itself.
  const chairFor = (t, date, start) => {
    const end = start + t.minutes
    for (const chair of [1, 2]) {
      if (!t.urgent && chair === 2 && date > today() && start < HELD + 45 && end > HELD) continue
      if (!taken(date, chair, start, end)) return chair
    }
    return null
  }
  const slots = (tid, date) => {
    const t = treatment(tid); day(date)
    if (date < today() || date > addDays(today(), 60) || weekend(date)) return []
    const out = []
    for (let m = OPEN; m + t.minutes <= CLOSE; m += 15) {
      if (m < LUNCH[1] && m + t.minutes > LUNCH[0]) continue
      if (date === today() && (!t.urgent || m < minuteNow() + 30)) continue
      if (chairFor(t, date, m)) out.push(clock(m))
    }
    return out
  }
  const book = (b) => tx(() => {
    const t = treatment(b.treatment)
    must(slots(t.id, b.date).includes(b.time), 'That time has just gone', 409)
    const [hh, mm] = b.time.split(':').map(Number)
    const signals = Array.isArray(b.signals) ? b.signals.filter((s) => SIGNALS.includes(s)) : []
    const token = id() + id()
    run('INSERT INTO visits(id,token,treatment,date,start,minutes,chair,name,email,worry,signals,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, t.id, b.date, hh * 60 + mm, t.minutes, chairFor(t, b.date, hh * 60 + mm), str(b.name, 'Your name', 80), email(b.email), text(b.worry, 500), JSON.stringify(signals), now().getTime())
    emit('visit.asked', { treatment: t.name, date: b.date, time: b.time })
    return { token }
  })
  const visits = (where, ...args) => all(`SELECT v.*, t.name treatment_name, t.price, t.recall FROM visits v JOIN treatments t ON t.id=v.treatment ${where} ORDER BY v.date, v.start, v.chair`, ...args).map(({ token, ...v }) => ({ ...v, time: clock(v.start), signals: JSON.parse(v.signals) }))
  const move = (vid, b, user) => tx(() => {
    const v = visits('WHERE v.id=?', String(vid))[0]
    must(v, 'Visit not found', 404)
    const next = { confirm: ['asked', 'confirmed'], seen: ['confirmed', 'seen'], cancel: [null, 'cancelled'], missed: ['confirmed', 'missed'] }[b.what]
    must(next, 'Unknown action')
    must(next[0] ? v.state === next[0] : ['asked', 'confirmed'].includes(v.state), `It is ${v.state} already`, 409)
    must(!['seen', 'missed'].includes(b.what) || v.date <= today(), 'That day has not come', 409)
    run('UPDATE visits SET state=? WHERE id=?', next[1], v.id)
    if (b.what === 'confirm') notify(v.email, `Confirmed: ${v.date} at ${v.time}`, `${v.treatment_name}. We will take it at your pace.`)
    if (b.what === 'cancel') notify(v.email, `Cancelled: ${v.date} at ${v.time}`, `Call ${setting('phone')} to find another time.`)
    audit(user.name, `${b.what} ${v.name} ${v.date}`)
  })
  // Recalls fall due from the last visit of that kind, unless one is booked.
  const recalls = () => { const last = {}; for (const v of visits("WHERE v.state='seen' AND t.recall>0")) last[v.email] = v; return Object.values(last).map((v) => ({ name: v.name, email: v.email, treatment: v.treatment_name, due: addDays(v.date, v.recall) })).filter((r) => r.due <= addDays(today(), 14) && !get("SELECT 1 FROM visits WHERE email=? AND date>=? AND state IN ('asked','confirmed')", r.email, today())).sort((a, b) => a.due.localeCompare(b.due)) }

  route('GET', '/api/public/practice', 'anyone', () => ({ practice: setting('practice'), phone: setting('phone'), currency: setting('currency'), signals: SIGNALS, today: today(), treatments: treatments().map(({ id: i, name, area, price, minutes, urgent }) => ({ id: i, name, area, price, minutes, urgent })) }))
  route('GET', '/api/public/slots', 'anyone', ({ query, req }) => { limit('slots:' + req.socket.remoteAddress, 120); return { slots: slots(query.treatment, query.date) } })
  route('POST', '/api/public/visits', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 6); return book(body) })
  const own = (token) => { const v = get('SELECT v.*, t.name treatment_name FROM visits v JOIN treatments t ON t.id=v.treatment WHERE v.token=?', token); must(v, 'Not found', 404); return v }
  const theirs = (v) => ({ practice: setting('practice'), phone: setting('phone'), treatment: v.treatment_name, date: v.date, time: clock(v.start), state: v.state, signals: JSON.parse(v.signals), canCancel: ['asked', 'confirmed'].includes(v.state) && v.date > addDays(today(), 1) })
  route('GET', '/api/public/visit/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/visit/:token/cancel', 'anyone', ({ params, req }) => { limit('vc:' + req.socket.remoteAddress, 10); const v = own(params.token); must(theirs(v).canCancel, `Too close to cancel online. Please call ${setting('phone')}`, 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id); return theirs(own(params.token)) })
  route('GET', '/api/diary', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, asked: visits("WHERE v.state='asked'"), day: visits("WHERE v.date=? AND v.state<>'cancelled'", date), recalls: recalls(), treatments: treatments(), currency: setting('currency') } })
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/treatments', 'owner', ({ body }) => { run('INSERT INTO treatments(id,name,area,price,minutes) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, minutes=excluded.minutes, area=excluded.area, active=1', id(), str(body.name, 'Name', 60), str(body.area, 'Area', 30), int(body.price, 'Price', 0, 1e8), int(body.minutes, 'Minutes', 15, 180)) })
  route('DELETE', '/api/treatments/:id', 'owner', ({ params }) => { run('UPDATE treatments SET active=0 WHERE id=?', treatment(params.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_slots', description: 'Free appointment times for a treatment on a date (YYYY-MM-DD)', inputSchema: object({ treatment: { type: 'string', description: 'Treatment name' }, date: { type: 'string' } }, ['treatment', 'date']), run: (a) => { const t = treatments().find((x) => x.name.toLowerCase() === String(a.treatment).toLowerCase()); must(t, 'No such treatment', 404); return { slots: slots(t.id, a.date) } } },
    { name: 'day_list', description: 'Visits on a date, without patient worries or contact details', inputSchema: object({ date: { type: 'string' } }), run: (a) => visits("WHERE v.date=? AND v.state<>'cancelled'", a.date ? day(a.date) : today()).map((v) => ({ time: v.time, chair: v.chair, patient: v.name, treatment: v.treatment_name, state: v.state })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Larkspur Dental is running: http://localhost:${await build().listen()}`)
