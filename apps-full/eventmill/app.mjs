// Eventmill: event bookings. Rooms that cannot be double-booked, priced
// proposals the client accepts, a deposit, and a timed run of show.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT NOT NULL, capacity INTEGER NOT NULL, hire INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, title TEXT NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, finish TEXT NOT NULL, room_id TEXT NOT NULL REFERENCES rooms(id), guests INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'enquiry', hold_until TEXT, total INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, accepted_by TEXT, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cues(id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), time TEXT NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
`
const clock = (v, n) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(v), `${n} must be a time like 18:30`); return v }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'eventmill', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3037), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { venue: 'The Granary', currency: 'USD', deposit: '30', hold: '14' })
      if (process.env.SAMPLE !== 'off') for (const r of [['r1', 'Main Hall', 180, 120000], ['r2', 'Loft', 60, 50000], ['r3', 'Courtyard', 120, 80000]]) run('INSERT OR IGNORE INTO rooms VALUES(?,?,?,?)', ...r)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['venue', 'currency', 'deposit', 'hold'] })
  const today = () => isoDay(now())

  const room = (rid) => { const r = get('SELECT * FROM rooms WHERE id=?', String(rid)); must(r, 'Choose a room'); return r }
  const event = (eid) => { const e = get('SELECT e.*, r.name room, r.capacity FROM events e JOIN rooms r ON r.id=e.room_id WHERE e.id=?', String(eid)); must(e, 'Booking not found', 404); return e }
  const holding = (e) => e.stage === 'confirmed' || e.stage === 'delivered' || (e.stage === 'proposal' && e.hold_until >= today())
  // Overlapping times in one room clash, with an hour between for turning it round.
  function clash(e) {
    const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
    return all('SELECT * FROM events WHERE room_id=? AND date=? AND id<>?', e.room_id, e.date, e.id ?? '').find((o) => holding(o) && mins(e.start) < mins(o.finish) + 60 && mins(o.start) < mins(e.finish) + 60)
  }
  function enquire(b) {
    const r = room(b.roomId), date = day(b.date), start = clock(b.start, 'Start'), finish = clock(b.finish, 'Finish')
    must(date > today(), 'Choose a future date')
    must(finish > start, 'It must finish after it starts')
    const guests = int(b.guests, 'Guests', 1, 5000)
    must(guests <= r.capacity, `${r.name} holds ${r.capacity}`, 409)
    const eid = id()
    run('INSERT INTO events(id,token,title,client,email,date,start,finish,room_id,guests,total,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', eid, id() + id(), str(b.title, 'Occasion', 160), str(b.client, 'Name', 120), email(b.email), date, start, finish, r.id, guests, r.hire, text(b.note, 1000))
    run('INSERT INTO items VALUES(?,?,?,?,?)', id(), eid, `${r.name} hire`, 1, r.hire)
    emit('enquiry.received', { date, guests })
    return { id: eid }
  }
  const total = (eid) => run('UPDATE events SET total=(SELECT COALESCE(SUM(qty*price),0) FROM items WHERE event_id=?) WHERE id=?', eid, eid)
  const editable = (e) => must(['enquiry', 'proposal'].includes(e.stage) && !e.accepted_by, 'The client has accepted; the price is fixed', 409)
  const addItem = (eid, b) => tx(() => { const e = event(eid); editable(e); run('INSERT INTO items VALUES(?,?,?,?,?)', id(), e.id, str(b.name, 'Item', 160), int(b.qty, 'Quantity', 1, 10000), int(b.price, 'Price', -1e8, 1e8)); total(e.id); must(event(eid).total >= 0, 'The total cannot go below zero') })
  // Sending the proposal holds the room for a while.
  const propose = (eid, user) => tx(() => {
    const e = event(eid)
    editable(e)
    const other = clash(e)
    must(!other, `${e.room} is held for ${other?.title} at ${other?.start}`, 409)
    const until = addDays(today(), Number(setting('hold')))
    run("UPDATE events SET stage='proposal', hold_until=? WHERE id=?", until, e.id)
    notify(e.email, `Your proposal from ${setting('venue')}`, `Held until ${until}: /?event=${e.token}`)
    audit(user.name, `proposal sent for ${e.title}`)
  })
  const deposit = (e) => Math.round(e.total * Number(setting('deposit')) / 100)
  const pay = (eid, amount, user) => tx(() => {
    const e = event(eid)
    const a = int(amount, 'Amount', -1e9, 1e9)
    must(a !== 0 && e.paid + a >= 0 && e.paid + a <= e.total, 'That does not match what is owed')
    must(a < 0 || e.accepted_by, 'The client has not accepted yet', 409)
    run('UPDATE events SET paid=paid+? WHERE id=?', a, e.id)
    // The deposit is what turns an accepted proposal into a confirmed date.
    if (e.stage === 'proposal' && e.paid + a >= deposit(e)) { const other = clash(e); must(!other, `The hold lapsed and ${other?.title} has the room`, 409); run("UPDATE events SET stage='confirmed' WHERE id=?", e.id); emit('booking.confirmed', { date: e.date }) }
    audit(user.name, a > 0 ? `payment for ${e.title}` : `refund for ${e.title}`)
  })
  const deliver = (eid, user) => tx(() => { const e = event(eid); must(e.stage === 'confirmed', 'Only confirmed bookings are delivered', 409); must(e.date <= today(), 'It has not happened yet', 409); must(e.paid >= e.total, 'There is still a balance to take', 409); run("UPDATE events SET stage='delivered' WHERE id=?", e.id); audit(user.name, `delivered ${e.title}`) })
  const cancel = (eid, user) => tx(() => { const e = event(eid); must(e.stage !== 'delivered' && e.stage !== 'cancelled', 'Too late to cancel', 409); run("UPDATE events SET stage='cancelled', hold_until=NULL WHERE id=?", e.id); audit(user.name, `cancelled ${e.title}`) })
  const full = (eid) => { const e = event(eid); const other = holding(e) ? null : clash(e); return { ...e, deposit: deposit(e), lapsed: e.stage === 'proposal' && e.hold_until < today(), clash: other ? `${other.title}, ${other.start}–${other.finish}` : null, items: all('SELECT * FROM items WHERE event_id=? ORDER BY rowid', e.id), cues: all('SELECT * FROM cues WHERE event_id=? ORDER BY time, rowid', e.id) } }
  const list = () => all('SELECT id FROM events ORDER BY date, start').map((x) => { const { token, clash: c, items, cues, ...e } = full(x.id); return { ...e, clash: c, cuesLeft: cues.filter((q) => !q.done).length } })

  route('GET', '/api/events', 'staff', list)
  route('GET', '/api/events/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/events', 'staff', ({ body }) => tx(() => enquire(body)))
  route('POST', '/api/events/:id/items', 'staff', ({ params, body }) => addItem(params.id, body))
  route('DELETE', '/api/items/:id', 'staff', ({ params }) => tx(() => { const i = get('SELECT * FROM items WHERE id=?', params.id); must(i, 'Item not found', 404); editable(event(i.event_id)); run('DELETE FROM items WHERE id=?', i.id); total(i.event_id) }))
  route('POST', '/api/events/:id/propose', 'owner', ({ params, user }) => propose(params.id, user))
  route('POST', '/api/events/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/events/:id/deliver', 'owner', ({ params, user }) => deliver(params.id, user))
  route('POST', '/api/events/:id/cancel', 'owner', ({ params, user }) => cancel(params.id, user))
  route('POST', '/api/events/:id/cues', 'staff', ({ params, body }) => { const e = event(params.id); run('INSERT INTO cues(id,event_id,time,what,who) VALUES(?,?,?,?,?)', id(), e.id, clock(body.time, 'Time'), str(body.what, 'What happens', 200), str(body.who, 'Who', 80)) })
  route('POST', '/api/cues/:id', 'staff', ({ params, body }) => { must(run('UPDATE cues SET done=? WHERE id=?', body.done ? 1 : 0, params.id).changes, 'Cue not found', 404) })
  route('GET', '/api/rooms', 'staff', () => all('SELECT * FROM rooms ORDER BY capacity DESC'))
  route('POST', '/api/rooms', 'owner', ({ body }) => { run('INSERT INTO rooms VALUES(?,?,?,?)', id(), str(body.name, 'Name', 80), int(body.capacity, 'Capacity', 1, 100000), int(body.hire, 'Hire fee', 0, 1e9)) })

  route('GET', '/api/public/rooms', 'anyone', () => ({ venue: setting('venue'), currency: setting('currency'), rooms: all('SELECT id, name, capacity, hire FROM rooms ORDER BY capacity DESC') }))
  route('POST', '/api/public/enquire', 'anyone', ({ body, req }) => { limit('enquire:' + req.socket.remoteAddress, 6); tx(() => enquire(body)); return { ok: true } })
  const byToken = (t) => { const e = get('SELECT id FROM events WHERE token=?', t); must(e, 'That link does not work', 404); return full(e.id) }
  const view = (e) => ({ venue: setting('venue'), currency: setting('currency'), title: e.title, client: e.client, date: e.date, start: e.start, finish: e.finish, room: e.room, guests: e.guests, stage: e.stage, total: e.total, paid: e.paid, deposit: e.deposit, holdUntil: e.hold_until, lapsed: e.lapsed, acceptedBy: e.accepted_by, items: e.items.map(({ name, qty, price }) => ({ name, qty, price })) })
  route('GET', '/api/public/event/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/event/:token', 'anyone', ({ params, body }) => tx(() => {
    const e = byToken(params.token)
    must(e.stage === 'proposal' && !e.accepted_by, 'There is nothing to accept', 409)
    must(!e.lapsed, 'The hold has lapsed; ask us to send it again', 409)
    must(body.total === e.total, 'The proposal has changed; reload', 409)
    run('UPDATE events SET accepted_by=? WHERE id=?', str(body.name, 'Your full name', 120), e.id)
    emit('proposal.accepted', { date: e.date })
    return view(byToken(params.token))
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'bookings', description: 'Events with stage, room, totals in cents and any room clash', inputSchema: object({}), run: () => list() },
    { name: 'run_of_show', description: 'Timed cues for one event', inputSchema: object({ eventId: s }, ['eventId']), run: (a) => full(a.eventId).cues },
    { name: 'add_cue', description: 'Add a cue (time HH:MM)', inputSchema: object({ eventId: s, time: s, what: s, who: s }, ['eventId', 'time', 'what', 'who']), run: (a) => { const e = event(a.eventId); run('INSERT INTO cues(id,event_id,time,what,who) VALUES(?,?,?,?,?)', id(), e.id, clock(a.time, 'Time'), str(a.what, 'What', 200), str(a.who, 'Who', 80)); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Eventmill is running: http://localhost:${await build().listen()}`)
