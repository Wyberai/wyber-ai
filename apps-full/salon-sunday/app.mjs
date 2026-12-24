// Salon Sunday: appointments that run on time. A treatment can have a
// processing gap (colour developing) in which the stylist takes someone else;
// late running is pushed down the day; patch tests gate colour; a waitlist is
// offered the slot that frees up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stylists(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, days TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS treatments(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, first INTEGER NOT NULL, gap INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL, patch INTEGER NOT NULL DEFAULT 0, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS clients(email TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, patch_tested TEXT, notes TEXT NOT NULL DEFAULT '', no_shows INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, stylist TEXT NOT NULL, treatment TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, first INTEGER NOT NULL, gap INTEGER NOT NULL, last INTEGER NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', delay INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS waiting(id TEXT PRIMARY KEY, treatment TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, told TEXT, UNIQUE(treatment, email, date));
`
export const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
// The stylist's hands are busy for the first and last parts, free in the gap.
export const busy = (b) => [[b.start, b.start + b.first], ...(b.last ? [[b.start + b.first + b.gap, b.start + b.first + b.gap + b.last]] : [])]
export const clashes = (a, b) => busy(a).some(([s, e]) => busy(b).some(([x, y]) => s < y && x < e))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'salon-sunday', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3153), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { salon: 'Salon Sunday', currency: 'USD', patchHours: '48', notice: '24' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM treatments').length) {
        for (const [n, f, g, l, p, patch] of [['Cut and finish', 45, 0, 0, 4800, 0], ['Full colour', 30, 45, 30, 9500, 1], ['Root touch-up', 30, 30, 30, 6500, 1], ['Blow-dry', 30, 0, 0, 2800, 0]]) run('INSERT INTO treatments(id,name,first,gap,last,price,patch) VALUES(?,?,?,?,?,?,?)', id(), n, f, g, l, p, patch)
        for (const n of ['Noor', 'Theo']) run('INSERT INTO stylists(id,name,days,starts,ends) VALUES(?,?,?,?,?)', id(), n, '0,2,3,4,5,6', '09:00', '17:00')
      }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['salon', 'currency', 'patchHours', 'notice'] })
  const today = () => isoDay(now())
  const nowMins = () => now().getHours() * 60 + now().getMinutes()
  const weekday = (d) => String(new Date(d + 'T12:00:00Z').getUTCDay())
  const stylists = () => all('SELECT * FROM stylists WHERE off=0 ORDER BY name')
  const treatment = (tid) => { const t = get('SELECT * FROM treatments WHERE id=? AND off=0', String(tid)); must(t, 'Treatment not found', 404); return t }
  const on = (sid, date) => all("SELECT * FROM bookings WHERE stylist=? AND date=? AND state<>'cancelled'", sid, date)
  const free = (t, s, date, start) => s.days.split(',').includes(weekday(date)) && start >= mins(s.starts) && start + t.first + t.gap + t.last <= mins(s.ends) && (date > today() || start > nowMins()) && !on(s.id, date).some((b) => clashes({ ...t, start }, b))
  const times = (t, date) => { const out = new Map(); for (const s of stylists()) for (let m = mins(s.starts); m < mins(s.ends); m += 15) if (free(t, s, date, m)) out.set(m, [...(out.get(m) ?? []), { id: s.id, name: s.name }]); return [...out].sort((a, b) => a[0] - b[0]).map(([m, who]) => ({ time: hhmm(m), who })) }
  const testedOk = (mail, date, start) => { const c = get('SELECT patch_tested FROM clients WHERE email=?', mail); if (!c?.patch_tested) return false; const hours = (new Date(`${date}T${hhmm(start)}:00`) - new Date(c.patch_tested)) / 36e5; return hours >= Number(setting('patchHours')) && hours <= 24 * 183 }

  const book = (b, byStaff = false) => tx(() => { const t = treatment(b.treatment), date = day(b.date); must(date >= today() && date <= addDays(today(), 90), 'Choose a date in the next 90 days'); const start = mins(str(b.time, 'Time', 5)); const slot = times(t, date).find((s) => s.time === hhmm(start)); must(slot, 'That time has gone', 409); const who = b.stylist ? slot.who.find((w) => w.id === b.stylist) : slot.who[0]; must(who, 'That stylist is not free then', 409); const to = email(b.email); run('INSERT INTO clients(email,name,phone) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name, phone=excluded.phone', to, str(b.name, 'Name', 60), str(b.phone, 'Phone', 30)); must(byStaff || get('SELECT no_shows FROM clients WHERE email=?', to).no_shows < 2, 'Please ring us to book', 409); if (t.patch) must(testedOk(to, date, start), `Colour needs a patch test at least ${setting('patchHours')} hours before (and within six months). Ring us or pop in.`, 409); const token = id() + id(); run('INSERT INTO bookings(id,token,stylist,treatment,email,date,start,first,gap,last,price) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, who.id, t.id, to, date, start, t.first, t.gap, t.last, t.price); run('DELETE FROM waiting WHERE email=? AND date=? AND treatment=?', to, date, t.id); notify(to, `${t.name} with ${who.name}, ${date} ${hhmm(start)}`, `/?booking=${token}`); emit('booking.made', { date }); return { token } })
  const booking = (bid) => { const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b, 'Booking not found', 404); return b }
  // Anyone waiting for that day whose treatment now fits is told, first come first.
  const offer = (date) => { for (const w of all('SELECT * FROM waiting WHERE date=? AND told IS NULL ORDER BY rowid', date)) { const t = get('SELECT * FROM treatments WHERE id=?', w.treatment); if (times(t, date).length) { run('UPDATE waiting SET told=? WHERE id=?', now().toISOString(), w.id); notify(w.email, `A time has opened on ${date} for ${t.name}`, `/?book`); return w.email } } return null }
  const cancel = (b) => tx(() => { must(b.state === 'booked', 'It cannot be cancelled now', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); emit('booking.cancelled', { date: b.date }); return { offered: offer(b.date) !== null } })
  const mark = (bid, b, user) => tx(() => { const x = booking(bid); must(x.date === today(), 'Only on the day', 409); const to = b.state; must({ booked: ['arrived', 'no show'], arrived: ['done'] }[x.state]?.includes(to), `It is ${x.state}`, 409); if (to === 'no show') { must(nowMins() >= x.start + 15, 'Give them 15 minutes', 409); run('UPDATE clients SET no_shows=no_shows+1 WHERE email=?', x.email) } run('UPDATE bookings SET state=? WHERE id=?', to, x.id); audit(user.name, `booking ${to}`) })
  // Running late moves the expected time of this and everything after it that the delay reaches.
  const late = (bid, b) => tx(() => { const first = booking(bid); must(first.date === today() && ['booked', 'arrived'].includes(first.state), 'Not today’s', 409); const by = int(b.minutes, 'Minutes late', 5, 180); let push = null, told = 0; for (const x of all("SELECT * FROM bookings WHERE stylist=? AND date=? AND state IN ('booked','arrived') AND start>=? ORDER BY start", first.stylist, first.date, first.start)) { const begins = push === null ? x.start + by : Math.max(x.start, push); const delay = begins - x.start; if (delay <= 0) break; run('UPDATE bookings SET delay=? WHERE id=?', delay, x.id); notify(x.email, `We are running about ${delay} minutes late`, `Please come for ${hhmm(begins)}. /?booking=${x.token}`); told++; push = begins + x.first + x.gap + x.last } return { told } })

  const dayView = (date) => all("SELECT b.id, b.stylist, b.start, b.first, b.gap, b.last, b.price, b.state, b.delay, b.email, t.name treatment, c.name, c.phone, c.notes, c.no_shows, c.patch_tested FROM bookings b JOIN treatments t ON t.id=b.treatment JOIN clients c ON c.email=b.email WHERE b.date=? AND b.state<>'cancelled' ORDER BY b.start", date)
  route('GET', '/api/day', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), stylists: stylists(), bookings: dayView(date), waiting: all('SELECT w.*, t.name treatment_name FROM waiting w JOIN treatments t ON t.id=w.treatment WHERE w.date>=? ORDER BY w.date, w.rowid', today()), treatments: all('SELECT * FROM treatments ORDER BY name'), clients: all('SELECT * FROM clients ORDER BY name LIMIT 500') } })
  route('POST', '/api/bookings', 'staff', ({ body }) => book(body, true))
  route('POST', '/api/bookings/:id/state', 'staff', ({ params, body, user }) => mark(params.id, body, user))
  route('POST', '/api/bookings/:id/late', 'staff', ({ params, body }) => late(params.id, body))
  route('POST', '/api/bookings/:id/cancel', 'staff', ({ params }) => cancel(booking(params.id)))
  route('POST', '/api/clients', 'staff', ({ body, user }) => { const mail = email(body.email); run('INSERT INTO clients(email,name,phone,notes,patch_tested) VALUES(?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name, phone=excluded.phone, notes=excluded.notes, patch_tested=COALESCE(excluded.patch_tested, patch_tested)', mail, str(body.name, 'Name', 60), str(body.phone, 'Phone', 30), text(body.notes, 500), body.patch ? now().toISOString() : null); if (body.patch) audit(user.name, 'patch test recorded') })
  route('POST', '/api/treatments', 'owner', ({ body }) => { run('INSERT INTO treatments(id,name,first,gap,last,price,patch,off) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET first=excluded.first, gap=excluded.gap, last=excluded.last, price=excluded.price, patch=excluded.patch, off=excluded.off', id(), str(body.name, 'Treatment', 60), int(body.first, 'Minutes', 10, 480), int(body.gap ?? 0, 'Gap', 0, 240), int(body.last ?? 0, 'Finish', 0, 240), int(body.price, 'Price', 0, 1e7), body.patch ? 1 : 0, body.off ? 1 : 0) })
  route('POST', '/api/stylists', 'owner', ({ body }) => { const starts = str(body.starts, 'Starts', 5), ends = str(body.ends, 'Ends', 5); must(/^\d\d:\d\d$/.test(starts) && /^\d\d:\d\d$/.test(ends) && starts < ends, 'Start before finish'); const days = String(body.days).split(',').map((s) => s.trim()).filter((s) => /^[0-6]$/.test(s)); must(days.length, 'Days as numbers, 1 is Monday, 0 Sunday'); run('INSERT INTO stylists(id,name,days,starts,ends,off) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET days=excluded.days, starts=excluded.starts, ends=excluded.ends, off=excluded.off', id(), str(body.name, 'Name', 40), days.join(','), starts, ends, body.off ? 1 : 0) })

  route('GET', '/api/public/menu', 'anyone', () => ({ salon: setting('salon'), currency: setting('currency'), today: today(), treatments: all('SELECT id, name, price, first+gap+last minutes, patch FROM treatments WHERE off=0 ORDER BY name'), stylists: stylists().map((s) => s.name) }))
  route('GET', '/api/public/times', 'anyone', ({ query }) => { const date = day(query.date); must(date >= today(), 'That day has passed'); return { times: times(treatment(query.treatment), date) } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('salon:' + req.socket.remoteAddress, 10); return book(body) })
  route('POST', '/api/public/wait', 'anyone', ({ body, req }) => { limit('wait:' + req.socket.remoteAddress, 10); const t = treatment(body.treatment), date = day(body.date); must(date >= today(), 'That day has passed'); must(!times(t, date).length, 'There is still time that day: book it', 409); run('INSERT OR IGNORE INTO waiting(id,treatment,email,name,date) VALUES(?,?,?,?,?)', id(), t.id, email(body.email), str(body.name, 'Name', 60), date) })
  const byToken = (tk) => { const b = get('SELECT * FROM bookings WHERE token=?', tk); must(b, 'Booking not found', 404); return b }
  const view = (b) => ({ salon: setting('salon'), currency: setting('currency'), treatment: get('SELECT name FROM treatments WHERE id=?', b.treatment).name, stylist: get('SELECT name FROM stylists WHERE id=?', b.stylist).name, date: b.date, time: hhmm(b.start), expected: hhmm(b.start + b.delay), delay: b.delay, price: b.price, state: b.state, canCancel: b.state === 'booked' && (new Date(`${b.date}T${hhmm(b.start)}:00`) - now()) / 36e5 >= Number(setting('notice')), notice: Number(setting('notice')) })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token/cancel', 'anyone', ({ params }) => { const b = byToken(params.token); must(view(b).canCancel, `Under ${setting('notice')} hours away: please ring`, 409); cancel(b); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_times', description: 'Free start times for a treatment on a date', inputSchema: object({ treatment: { type: 'string', description: 'Treatment name' }, date: { type: 'string' } }, ['treatment', 'date']), run: (a) => { const t = get('SELECT * FROM treatments WHERE name=? AND off=0', String(a.treatment)); must(t, 'Unknown treatment', 404); return times(t, day(a.date)).map((s) => s.time) } },
    { name: 'day_load', description: 'Appointments and takings booked per stylist on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => stylists().map((s) => { const b = on(s.id, day(a.date)); return { stylist: s.name, appointments: b.length, value: b.reduce((n, x) => n + x.price, 0) } }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Salon Sunday is running: http://localhost:${await build().listen()}`)
