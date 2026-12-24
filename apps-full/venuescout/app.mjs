// Venuescout: find the room for the night. Rooms with standing and seated
// numbers, step-free and licence facts; one booking a night; enquiries hold a
// date for a few days, then lapse; deposits confirm.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, area TEXT NOT NULL, seated INTEGER NOT NULL, standing INTEGER NOT NULL, weekday INTEGER NOT NULL, weekend INTEGER NOT NULL, step_free INTEGER NOT NULL, ends TEXT NOT NULL, about TEXT NOT NULL, host_email TEXT NOT NULL, listed INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS blocks(room TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(room, date));
CREATE TABLE IF NOT EXISTS enquiries(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, room TEXT NOT NULL REFERENCES rooms(id), date TEXT NOT NULL, guests INTEGER NOT NULL, layout TEXT NOT NULL, occasion TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held', hold_until TEXT, fee INTEGER NOT NULL, deposit INTEGER NOT NULL, deposit_in TEXT, balance_in TEXT, reply TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_night ON enquiries(room, date) WHERE state IN ('held','offered','confirmed');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'venuescout', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3177), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { site: 'Venuescout', currency: 'USD', holdDays: '3', depositPercent: '30' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM rooms').length) for (const [n, a, se, st, wd, we, sf, e, about] of [['The Loft at Barley Yard', 'Old town', 50, 90, 25000, 55000, 0, '00:00', 'Brick loft with its own bar.'], ['Canalside Studio', 'Wharf', 30, 45, 15000, 30000, 1, '23:00', 'Bright studio, bring your own food.'], ['Guildhall Long Room', 'Centre', 120, 180, 60000, 110000, 1, '23:30', 'Panelled room with a stage.'], ['The Snug', 'Northside', 18, 25, 5000, 12000, 1, '23:00', 'Back room of a neighbourhood pub.']]) run('INSERT INTO rooms(id,token,name,area,seated,standing,weekday,weekend,step_free,ends,about,host_email) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), n, a, se, st, wd, we, sf, e, about, 'host@example.test')
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['site', 'currency', 'holdDays', 'depositPercent'] })
  const today = () => isoDay(now())
  // Holds that have run out give the night back.
  const lapse = () => { for (const e of all("SELECT * FROM enquiries WHERE state IN ('held','offered') AND hold_until<?", today())) { run("UPDATE enquiries SET state='lapsed' WHERE id=?", e.id); notify(e.email, `${e.ref}: the hold has ended`, 'Ask again if the date is still free.') } }
  const weekendNight = (d) => [5, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())
  const fee = (r, date) => (weekendNight(date) ? r.weekend : r.weekday)
  const taken = (rid, date) => !!(get('SELECT 1 FROM blocks WHERE room=? AND date=?', rid, date) || get("SELECT 1 FROM enquiries WHERE room=? AND date=? AND state IN ('held','offered','confirmed')", rid, date))
  const stage = (rid) => { const n = Array.from({ length: 30 }, (_, i) => addDays(today(), i + 1)).filter((d) => !taken(rid, d)).length; return n === 0 ? 'booked' : n <= 8 ? 'few dates' : 'open dates' }
  const capacity = (r, layout) => (layout === 'seated' ? r.seated : r.standing)
  const card = (r, date) => ({ id: r.id, name: r.name, area: r.area, about: r.about, seated: r.seated, standing: r.standing, step_free: !!r.step_free, ends: r.ends, weekday: r.weekday, weekend: r.weekend, fee: date ? fee(r, date) : null, stage: stage(r.id) })
  const search = (q) => { lapse(); const date = q.date ? day(q.date) : null; const guests = q.guests ? int(q.guests, 'Guests', 1, 5000) : 0; const layout = q.layout === 'seated' ? 'seated' : 'standing'; return all('SELECT * FROM rooms WHERE listed=1 ORDER BY weekend').filter((r) => (!guests || capacity(r, layout) >= guests) && (!date || (date > today() && !taken(r.id, date))) && (!q.step_free || r.step_free) && (!q.budget || (date ? fee(r, date) : r.weekday) <= Number(q.budget))).map((r) => card(r, date)) }

  const room = (rid) => { const r = get('SELECT * FROM rooms WHERE id=?', String(rid)); must(r, 'Room not found', 404); return r }
  const enquire = (b) => tx(() => { lapse(); const r = room(b.room); must(r.listed, 'That room is not listed', 409); const date = day(b.date); must(date > today() && date <= addDays(today(), 365), 'A night in the coming year'); must(['seated', 'standing'].includes(b.layout), 'Seated or standing'); const guests = int(b.guests, 'Guests', 1, 5000); must(guests <= capacity(r, b.layout), `It takes ${capacity(r, b.layout)} ${b.layout}`, 409); must(!taken(r.id, date), 'That night has just gone', 409); const price = fee(r, date), token = id() + id(), ref = 'VS' + String(get('SELECT COUNT(*) n FROM enquiries').n + 101), to = email(b.email), hold = addDays(today(), Number(setting('holdDays'))); run('INSERT INTO enquiries(id,token,ref,room,date,guests,layout,occasion,name,email,hold_until,fee,deposit,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, r.id, date, guests, b.layout, str(b.occasion, 'Occasion', 100), str(b.name, 'Name', 60), to, hold, price, Math.round((price * Number(setting('depositPercent'))) / 100), today()); notify(to, `${ref}: ${r.name} held until ${hold}`, `/?enquiry=${token}`); notify(r.host_email, `New enquiry for ${date}`, `${guests} ${b.layout}: /?host=${r.token}`); emit('enquiry.made', { ref, date }); return { token, ref, fee: price } })
  const one = (eid) => { const e = get('SELECT * FROM enquiries WHERE id=?', String(eid)); must(e, 'Enquiry not found', 404); return e }
  const hostAct = (r, b) => tx(() => { lapse(); if (b.action === 'block' || b.action === 'free') { const date = day(b.date); must(date >= today(), 'That day has passed'); if (b.action === 'block') { must(!taken(r.id, date), 'That night is already taken', 409); run('INSERT INTO blocks VALUES(?,?)', r.id, date) } else run('DELETE FROM blocks WHERE room=? AND date=?', r.id, date); return } const e = one(b.enquiry); must(e.room === r.id && e.state === 'held', 'Nothing to answer', 404); if (b.action === 'offer') { run("UPDATE enquiries SET state='offered', reply=?, hold_until=? WHERE id=?", text(b.reply, 300), addDays(today(), Number(setting('holdDays'))), e.id); notify(e.email, `${e.ref}: ${r.name} says yes`, `Pay the deposit to confirm: /?enquiry=${e.token}`) } else { must(b.action === 'decline', 'Unknown action'); run("UPDATE enquiries SET state='declined', reply=? WHERE id=?", str(b.reply, 'A short reason', 300), e.id); notify(e.email, `${e.ref}: ${r.name} cannot take it`, `/?enquiry=${e.token}`) } })
  const money_ = (eid, what, user) => tx(() => { lapse(); const e = one(eid); if (what === 'deposit') { must(e.state === 'offered' && !e.deposit_in, 'Not waiting for a deposit', 409); run("UPDATE enquiries SET state='confirmed', deposit_in=?, hold_until=NULL WHERE id=?", today(), e.id); notify(e.email, `${e.ref} is confirmed`, `/?enquiry=${e.token}`); emit('booking.confirmed', { ref: e.ref }) } else { must(e.state === 'confirmed' && !e.balance_in, 'No balance due', 409); run('UPDATE enquiries SET balance_in=? WHERE id=?', today(), e.id) } audit(user.name, `${e.ref} ${what} received`) })
  const withdraw = (e) => { must(['held', 'offered'].includes(e.state), 'Ring us to change a confirmed booking', 409); run("UPDATE enquiries SET state='withdrawn' WHERE id=?", e.id) }

  const listFor = (where, ...args) => all(`SELECT e.*, r.name room_name FROM enquiries e JOIN rooms r ON r.id=e.room ${where} ORDER BY e.date`, ...args).map(({ token, ...e }) => e)
  route('GET', '/api/desk', 'staff', () => { lapse(); return { today: today(), currency: setting('currency'), enquiries: listFor("WHERE e.date>=? OR e.state='confirmed' AND e.balance_in IS NULL", today()), rooms: all('SELECT * FROM rooms ORDER BY name').map((r) => ({ ...r, stage: stage(r.id) })) } })
  route('POST', '/api/enquiries/:id/deposit', 'staff', ({ params, user }) => money_(params.id, 'deposit', user))
  route('POST', '/api/enquiries/:id/balance', 'staff', ({ params, user }) => money_(params.id, 'balance', user))
  route('POST', '/api/enquiries/:id/cancel', 'staff', ({ params, user }) => { const e = one(params.id); must(['held', 'offered', 'confirmed'].includes(e.state), 'Nothing to cancel', 409); run("UPDATE enquiries SET state='cancelled' WHERE id=?", e.id); notify(e.email, `${e.ref} cancelled`, 'We will be in touch about any money paid.'); audit(user.name, `${e.ref} cancelled`) })
  route('POST', '/api/rooms', 'owner', ({ body }) => tx(() => { const name = str(body.name, 'Room', 80), to = email(body.host_email); const old = get('SELECT * FROM rooms WHERE name=?', name); const token = old?.token ?? id() + id(); const ends = str(body.ends, 'Ends by', 5); must(/^\d\d:\d\d$/.test(ends), 'A time like 23:00'); run('INSERT INTO rooms(id,token,name,area,seated,standing,weekday,weekend,step_free,ends,about,host_email,listed) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET area=excluded.area, seated=excluded.seated, standing=excluded.standing, weekday=excluded.weekday, weekend=excluded.weekend, step_free=excluded.step_free, ends=excluded.ends, about=excluded.about, host_email=excluded.host_email, listed=excluded.listed', id(), token, name, str(body.area, 'Area', 40), int(body.seated, 'Seated', 0, 5000), int(body.standing, 'Standing', 1, 5000), int(body.weekday, 'Weekday fee', 0, 1e8), int(body.weekend, 'Weekend fee', 0, 1e8), body.step_free ? 1 : 0, ends, str(body.about, 'About', 200), to, body.hidden ? 0 : 1); if (!old) notify(to, `${name} is on ${setting('site')}`, `/?host=${token}`); return { token } }))

  route('GET', '/api/public/rooms', 'anyone', ({ query }) => ({ site: setting('site'), currency: setting('currency'), holdDays: Number(setting('holdDays')), today: today(), rooms: search(query) }))
  route('POST', '/api/public/enquire', 'anyone', ({ body, req }) => { limit('venue:' + req.socket.remoteAddress, 10); return enquire(body) })
  const byToken = (t) => { lapse(); const e = get('SELECT * FROM enquiries WHERE token=?', t); must(e, 'Enquiry not found', 404); return e }
  const view = (e) => ({ site: setting('site'), currency: setting('currency'), ref: e.ref, state: e.state, room: room(e.room).name, date: e.date, guests: e.guests, layout: e.layout, fee: e.fee, deposit: e.deposit, deposit_in: !!e.deposit_in, balance_in: !!e.balance_in, hold_until: e.hold_until, reply: e.reply, ends: room(e.room).ends, canWithdraw: ['held', 'offered'].includes(e.state) })
  route('GET', '/api/public/enquiry/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/enquiry/:token/withdraw', 'anyone', ({ params }) => { withdraw(byToken(params.token)); return view(byToken(params.token)) })
  const host = (t) => { const r = get('SELECT * FROM rooms WHERE token=?', t); must(r, 'That link does not work', 404); return r }
  const hostView = (r) => { lapse(); return { site: setting('site'), currency: setting('currency'), today: today(), name: r.name, blocked: all('SELECT date FROM blocks WHERE room=? AND date>=? ORDER BY date', r.id, today()).map((b) => b.date), enquiries: all('SELECT id, ref, date, guests, layout, occasion, state, fee, hold_until, name FROM enquiries WHERE room=? AND date>=? ORDER BY date', r.id, today()) } }
  route('GET', '/api/public/host/:token', 'anyone', ({ params }) => hostView(host(params.token)))
  route('POST', '/api/public/host/:token', 'anyone', ({ params, body, req }) => { limit('host:' + req.socket.remoteAddress, 60); hostAct(host(params.token), body); return hostView(host(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'find_rooms', description: 'Rooms free on a night for a number of guests; budget in cents', inputSchema: object({ date: { type: 'string' }, guests: { type: 'number' }, layout: { type: 'string' }, step_free: { type: 'boolean' }, budget: { type: 'number' } }, ['date', 'guests']), run: (a) => search(a).map(({ id: _, ...r }) => r) },
    { name: 'holds_ending', description: 'Held or offered enquiries and when the hold ends', inputSchema: object({}), run: () => { lapse(); return all("SELECT e.ref, r.name room, e.date, e.state, e.hold_until FROM enquiries e JOIN rooms r ON r.id=e.room WHERE e.state IN ('held','offered') ORDER BY e.hold_until") } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Venuescout is running: http://localhost:${await build().listen()}`)
