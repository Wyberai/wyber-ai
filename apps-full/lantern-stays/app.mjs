// Lantern Stays: rooms with a host who answers. Guests enquire for dates, the
// host has a set time to reply with a price, a confirmed stay blocks the
// nights, and reply speed is shown to the next guest.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, sleeps INTEGER NOT NULL, rate INTEGER NOT NULL, weekend INTEGER NOT NULL, cleaning INTEGER NOT NULL, min_nights INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, room TEXT NOT NULL REFERENCES rooms(id), arrive TEXT NOT NULL, leave TEXT NOT NULL, guests INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL, price INTEGER NOT NULL, asked_at TEXT NOT NULL, answered_at TEXT, cleaned TEXT);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, stay TEXT NOT NULL, who TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL);
`
const nights = (a, b) => { const out = []; for (let d = a; d < b; d = addDays(d, 1)) out.push(d); return out }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lantern-stays', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3124), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { house: 'Lantern Stays', currency: 'USD', replyHours: '24', holdHours: '48' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM rooms').length) for (const [n, a, s, r, w, c, m] of [['Loft', 'Under the eaves, skylight over the bed', 2, 9500, 11500, 2500, 1], ['Garden room', 'Opens on to the herb beds', 2, 11000, 13000, 2500, 2], ['Barn', 'Whole barn, wood stove', 4, 18000, 21000, 4500, 2], ['Snug', 'A single with a very good chair', 1, 6500, 7500, 1500, 1]]) run('INSERT INTO rooms(id,name,about,sleeps,rate,weekend,cleaning,min_nights) VALUES(?,?,?,?,?,?,?,?)', id(), n, a, s, r, w, c, m)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['house', 'currency', 'replyHours', 'holdHours'] })
  const today = () => isoDay(now())
  const stamp = () => now().toISOString()
  const hoursSince = (t) => (now() - new Date(t)) / 36e5
  // An offer the guest never confirmed stops holding the dates.
  const lapse = () => { for (const s of all("SELECT id, answered_at FROM stays WHERE state='offered'")) if (hoursSince(s.answered_at) > Number(setting('holdHours'))) run("UPDATE stays SET state='lapsed' WHERE id=?", s.id) }

  const room = (r) => { const x = get('SELECT * FROM rooms WHERE id=?', String(r)); must(x, 'Room not found', 404); return x }
  const busy = (rid, except = '') => { lapse(); return new Set(all("SELECT arrive, leave FROM stays WHERE room=? AND state IN ('offered','booked','blocked') AND id<>? AND leave>?", rid, except, today()).flatMap((s) => nights(s.arrive, s.leave))) }
  const clear = (rid, a, b, except) => { const taken = busy(rid, except); must(!nights(a, b).some((n) => taken.has(n)), 'Some of those nights are taken', 409) }
  // Friday and Saturday nights are weekend nights.
  const priceFor = (r, a, b) => r.cleaning + nights(a, b).reduce((s, n) => s + ([5, 6].includes(new Date(n + 'T12:00:00Z').getUTCDay()) ? r.weekend : r.rate), 0)
  const dates = (r, b) => { const arrive = day(b.arrive, 'Arrival'), leave = day(b.leave, 'Departure'); must(arrive >= today(), 'Arrival is in the past'); must(leave > arrive, 'Leave after you arrive'); const n = nights(arrive, leave).length; must(n >= r.min_nights, `${r.min_nights} nights at least`); must(n <= 28, '28 nights at most'); must(arrive <= addDays(today(), 365), 'Too far ahead'); return { arrive, leave } }
  const replyTime = () => { const t = all('SELECT asked_at, answered_at FROM stays WHERE answered_at IS NOT NULL ORDER BY answered_at DESC LIMIT 20').map((s) => (new Date(s.answered_at) - new Date(s.asked_at)) / 36e5); if (!t.length) return null; t.sort((a, b) => a - b); return Math.max(1, Math.ceil(t[Math.floor(t.length / 2)])) }
  const say = (sid, who, body) => run('INSERT INTO messages VALUES(?,?,?,?,?)', id(), sid, who, str(body, 'Message', 800), stamp())
  const thread = (sid) => all('SELECT who, body, at FROM messages WHERE stay=? ORDER BY rowid', sid)

  const enquire = (b) => tx(() => { const r = room(b.room); must(r.live, 'Not taking enquiries', 409); const d = dates(r, b); clear(r.id, d.arrive, d.leave, ''); const guests = int(b.guests, 'Guests', 1, 20); must(guests <= r.sleeps, `${r.name} sleeps ${r.sleeps}`); const to = email(b.email); must(get("SELECT COUNT(*) n FROM stays WHERE email=? AND state='enquired'", to).n < 3, 'You already have three enquiries waiting', 409); const sid = id(), token = id() + id(); run("INSERT INTO stays(id,token,room,arrive,leave,guests,name,email,state,price,asked_at) VALUES(?,?,?,?,?,?,?,?,'enquired',?,?)", sid, token, r.id, d.arrive, d.leave, guests, str(b.name, 'Name', 60), to, priceFor(r, d.arrive, d.leave), stamp()); if (b.message) say(sid, 'guest', b.message); notify(to, `Your enquiry about the ${r.name}`, `/?stay=${token}`); emit('stay.enquired', { room: r.name, arrive: d.arrive }); return { token } })
  const stayRow = (sid) => { lapse(); const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Stay not found', 404); return s }
  const offer = (sid, b, user) => tx(() => { const s = stayRow(sid); must(s.state === 'enquired', `This is ${s.state}`, 409); if (b.decline) run("UPDATE stays SET state='declined', answered_at=? WHERE id=?", stamp(), s.id); else { clear(s.room, s.arrive, s.leave, s.id); const price = b.price === undefined || b.price === '' ? s.price : int(b.price, 'Price', 0, 1e8); run("UPDATE stays SET state='offered', price=?, answered_at=? WHERE id=?", price, stamp(), s.id) } if (b.message) say(s.id, 'host', b.message); notify(s.email, b.decline ? 'Sorry, not this time' : 'Your host has answered', `/?stay=${s.token}`); audit(user.name, b.decline ? 'declined an enquiry' : 'sent an offer') })
  const cancel = (s) => { must(['enquired', 'offered', 'booked'].includes(s.state), 'Nothing to cancel', 409); must(s.arrive > today(), 'Too late to cancel here', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id); emit('stay.cancelled', { arrive: s.arrive }) }
  const stays = () => { lapse(); const limitH = Number(setting('replyHours')); return all("SELECT s.*, r.name room_name FROM stays s JOIN rooms r ON r.id=s.room WHERE s.state IN ('enquired','offered','booked','blocked') AND s.leave>=? ORDER BY s.state<>'enquired', s.arrive", addDays(today(), -2)).map(({ token, ...s }) => ({ ...s, late: s.state === 'enquired' && hoursSince(s.asked_at) > limitH, messages: thread(s.id) })) }

  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), rooms: all('SELECT * FROM rooms ORDER BY rate'), stays: stays(), reply: replyTime() }))
  route('POST', '/api/stays/:id', 'staff', ({ params, body, user }) => offer(params.id, body, user))
  route('POST', '/api/stays/:id/message', 'staff', ({ params, body }) => { const s = stayRow(params.id); say(s.id, 'host', body.message); notify(s.email, 'A message from your host', `/?stay=${s.token}`) })
  route('POST', '/api/stays/:id/cleaned', 'staff', ({ params, user }) => { const r = run("UPDATE stays SET cleaned=? WHERE id=? AND state='booked' AND leave<=? AND cleaned IS NULL", today(), params.id, today()); must(r.changes, 'Not due for cleaning', 409); audit(user.name, 'room cleaned') })
  route('POST', '/api/block', 'staff', ({ body, user }) => tx(() => { const r = room(body.room); const arrive = day(body.arrive), leave = day(body.leave); must(leave > arrive, 'Check the dates'); clear(r.id, arrive, leave, ''); run("INSERT INTO stays(id,token,room,arrive,leave,guests,name,email,state,price,asked_at) VALUES(?,?,?,?,?,0,?,'','blocked',0,?)", id(), id() + id(), r.id, arrive, leave, str(body.why, 'Why', 60), stamp()); audit(user.name, `blocked ${r.name}`) }))
  route('POST', '/api/stays/:id/unblock', 'staff', ({ params }) => { const r = run("DELETE FROM stays WHERE id=? AND state='blocked'", params.id); must(r.changes, 'Not a block', 409) })
  route('POST', '/api/rooms', 'owner', ({ body }) => run('INSERT INTO rooms(id,name,about,sleeps,rate,weekend,cleaning,min_nights) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, sleeps=excluded.sleeps, rate=excluded.rate, weekend=excluded.weekend, cleaning=excluded.cleaning, min_nights=excluded.min_nights', id(), str(body.name, 'Room', 60), str(body.about, 'Description', 160), int(body.sleeps, 'Sleeps', 1, 20), int(body.rate, 'Nightly', 0, 1e7), int(body.weekend, 'Weekend', 0, 1e7), int(body.cleaning, 'Cleaning', 0, 1e6), int(body.min_nights, 'Minimum nights', 1, 14)))

  route('GET', '/api/public/rooms', 'anyone', () => ({ house: setting('house'), currency: setting('currency'), today: today(), reply: replyTime(), rooms: all('SELECT * FROM rooms WHERE live=1 ORDER BY rate').map(({ live, ...r }) => { const taken = busy(r.id); return { ...r, next: Array.from({ length: 14 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, free: !taken.has(d) })) } }) }))
  route('POST', '/api/public/enquire', 'anyone', ({ body, req }) => { limit('stay:' + req.socket.remoteAddress, 8); return enquire(body) })
  const byToken = (t) => { lapse(); const s = get('SELECT * FROM stays WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const view = (s) => ({ house: setting('house'), currency: setting('currency'), room: room(s.room).name, arrive: s.arrive, leave: s.leave, guests: s.guests, price: s.price, state: s.state, canCancel: ['enquired', 'offered', 'booked'].includes(s.state) && s.arrive > today(), messages: thread(s.id) })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/stay/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 30); const s = byToken(params.token); tx(() => { if (body.action === 'confirm') { must(s.state === 'offered', 'There is no offer to confirm', 409); run("UPDATE stays SET state='booked' WHERE id=?", s.id); notify(s.email, `Booked: ${s.arrive}`, `/?stay=${s.token}`); emit('stay.booked', { arrive: s.arrive }) } else if (body.action === 'cancel') cancel(s); else { must(body.action === 'message', 'Unknown action'); say(s.id, 'guest', body.message); emit('stay.message', {}) } }); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'waiting_enquiries', description: 'Enquiries not yet answered, oldest dates first', inputSchema: object({}), run: () => stays().filter((s) => s.state === 'enquired').map((s) => ({ room: s.room_name, arrive: s.arrive, leave: s.leave, guests: s.guests, late: s.late })) },
    { name: 'free_nights', description: 'Free nights per room in the next N days', inputSchema: object({ days: { type: 'integer' } }), run: (a) => { const n = a.days ? int(a.days, 'Days', 1, 90) : 30; return all('SELECT * FROM rooms').map((r) => { const taken = busy(r.id); return { room: r.name, free: Array.from({ length: n }, (_, i) => addDays(today(), i)).filter((d) => !taken.has(d)) } }) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lantern Stays is running: http://localhost:${await build().listen()}`)
