// Willowmere Spa: two hours with nothing to answer. Times offered only when a
// therapist and a room are both free, a health question that limits what can be
// booked, gift vouchers with a balance, and free cancellation up to 48 hours.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rituals(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, minutes INTEGER NOT NULL, price INTEGER NOT NULL, therapists INTEGER NOT NULL, pregnancy INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS therapists(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, days TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ritual TEXT NOT NULL REFERENCES rituals(id), date TEXT NOT NULL, start INTEGER NOT NULL, room INTEGER NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, health TEXT NOT NULL, pregnant INTEGER NOT NULL, due INTEGER NOT NULL, voucher TEXT, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS vouchers(code TEXT PRIMARY KEY, balance INTEGER NOT NULL, amount INTEGER NOT NULL, for_ TEXT NOT NULL, made TEXT NOT NULL);
`
const RITUALS = [['Back and neck', 30, 4500, 1, 0], ['Full body', 60, 7800, 1, 0], ['Facial', 60, 7200, 1, 1], ['Hot stone', 75, 9500, 1, 0], ['Couples room', 60, 16000, 2, 0], ['Half day', 240, 17500, 1, 0], ['Full day', 420, 26000, 1, 0], ['Pregnancy massage', 60, 8200, 1, 1]]
const OPEN = 10 * 60, CLOSE = 19 * 60, TURN = 15, ROOMS = 3
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'willowmere-spa', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3325), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { spa: 'Willowmere Spa', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM rituals LIMIT 1')) { for (const r of RITUALS) run('INSERT INTO rituals VALUES(?,?,?,?,?,?)', id(), ...r); for (const [n, d] of [['Therapist A', '2,3,4,5,6'], ['Therapist B', '3,4,5,6,0'], ['Therapist C', '5,6,0']]) run('INSERT INTO therapists VALUES(?,?,?)', id(), n, d) } } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['spa', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const ritual = (rid) => { const r = get('SELECT * FROM rituals WHERE id=?', String(rid)); must(r, 'Choose a ritual', 404); return r }
  // Who and which room would take this ritual at this time, or null.
  const place = (r, date, start) => {
    if (start < OPEN || start + r.minutes > CLOSE) return null
    const busy = all("SELECT v.who, v.room FROM visits v JOIN rituals x ON x.id=v.ritual WHERE v.date=? AND v.state<>'cancelled' AND v.start < ? AND v.start + x.minutes + ? > ?", date, start + r.minutes + TURN, TURN, start)
    const taken = new Set(busy.flatMap((b) => b.who.split(',')))
    const wd = String(new Date(date + 'T12:00:00').getDay())
    const who = all('SELECT * FROM therapists ORDER BY name').filter((t) => t.days.split(',').includes(wd) && !taken.has(t.id)).slice(0, r.therapists)
    const room = Array.from({ length: ROOMS }, (_, i) => i + 1).find((n) => !busy.some((b) => b.room === n))
    return who.length === r.therapists && room ? { who: who.map((t) => t.id).join(','), room } : null
  }
  const times = (r, date) => { const out = []; for (let m = OPEN; m + r.minutes <= CLOSE; m += 30) if (place(r, date, m)) out.push(m); return out }
  const within = (date) => { must(date > today() && date <= addDays(today(), 90), 'Pick a date in the next three months'); return date }
  const code = () => { const A = 'BCDFGHJKLMNPRSTVWXZ23456789'; return Array.from({ length: 8 }, () => A[Math.floor(Math.random() * A.length)]).join('') }
  const book = (b) => tx(() => {
    const r = ritual(b.ritual), date = within(day(b.date)), start = int(b.start, 'Time', OPEN, CLOSE)
    const pregnant = b.pregnant === true || b.pregnant === 'on'
    must(!pregnant || r.pregnancy, 'That one is not suitable in pregnancy. Choose the facial or pregnancy massage.', 409)
    const where = place(r, date, start); must(where, 'That time has just gone', 409)
    let due = r.price, used = null
    if (b.voucher) { const v = get('SELECT * FROM vouchers WHERE code=?', String(b.voucher).trim().toUpperCase()); must(v && v.balance > 0, 'That voucher code has nothing on it', 404); const spend = Math.min(v.balance, due); due -= spend; used = `${v.code}:${spend}`; run('UPDATE vouchers SET balance=balance-? WHERE code=?', spend, v.code) }
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO visits(id,token,ritual,date,start,room,who,name,email,health,pregnant,due,voucher) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, r.id, date, start, where.room, where.who, str(b.name, 'Your name', 80), mail, text(b.health, 600), pregnant ? 1 : 0, due, used)
    notify(mail, `${r.name}, ${date} at ${clock(start)}`, 'Come thirty minutes early for the pool.')
    emit('visit.booked', { date, ritual: r.name })
    return { token }
  })
  // Cancelling puts any voucher money back on the voucher.
  const cancel = (v) => tx(() => { must(v.state === 'booked', 'Already dealt with', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id); if (v.voucher) { const [c, n] = v.voucher.split(':'); run('UPDATE vouchers SET balance=balance+? WHERE code=?', Number(n), c) } })
  const own = (token) => { const v = get('SELECT * FROM visits WHERE token=?', token); must(v, 'Not found', 404); return v }
  const late = (v) => Date.parse(`${v.date}T${clock(v.start)}:00`) - now().getTime() < 48 * 3600000
  const theirs = (v) => { const r = ritual(v.ritual); return { spa: setting('spa'), phone: setting('phone'), currency: setting('currency'), ritual: r.name, minutes: r.minutes, date: v.date, time: clock(v.start), arrive: clock(v.start - 30), due: v.due, state: v.state, late: late(v) } }

  route('GET', '/api/public/spa', 'anyone', () => ({ spa: setting('spa'), phone: setting('phone'), currency: setting('currency'), rituals: all('SELECT * FROM rituals ORDER BY rowid'), from: addDays(today(), 1), to: addDays(today(), 90) }))
  route('GET', '/api/public/times', 'anyone', ({ query, req }) => { limit('a:' + req.socket.remoteAddress, 200); return { times: times(ritual(query.ritual), within(day(query.date))).map((m) => ({ start: m, label: clock(m) })) } })
  route('POST', '/api/public/visits', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/visit/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/visit/:token', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 10); const v = own(params.token); must(!late(v), 'Within 48 hours, please ring us', 409); cancel(v); return theirs(own(params.token)) })
  route('GET', '/api/day/:date', 'staff', ({ params }) => { const date = day(params.date), names = new Map(all('SELECT id, name FROM therapists').map((t) => [t.id, t.name])); return { date, today: today(), currency: setting('currency'), visits: all("SELECT v.id, v.start, v.room, v.who, v.name, v.email, v.health, v.pregnant, v.due, v.state, x.name ritual, x.minutes FROM visits v JOIN rituals x ON x.id=v.ritual WHERE v.date=? AND v.state<>'cancelled' ORDER BY v.start, v.room", date).map((v) => ({ ...v, time: clock(v.start), who: v.who.split(',').map((w) => names.get(w)).join(' and ') })) } })
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => { const v = get('SELECT * FROM visits WHERE id=?', params.id); must(v, 'Not found', 404); if (body.what === 'cancel') cancel(v); else { must(body.what === 'done' && v.state === 'booked' && v.date <= today(), 'Not yet', 409); run("UPDATE visits SET state='done' WHERE id=?", v.id) } audit(user.name, `${body.what} visit`) })
  route('GET', '/api/vouchers', 'staff', () => ({ currency: setting('currency'), vouchers: all('SELECT code, balance, amount, for_, made FROM vouchers ORDER BY rowid DESC'), therapists: all('SELECT * FROM therapists ORDER BY name') }))
  route('POST', '/api/vouchers', 'staff', ({ body, user }) => { const amount = int(body.amount, 'Amount', 500, 1e6), c = code(); run('INSERT INTO vouchers VALUES(?,?,?,?,?)', c, amount, amount, str(body.for, 'Who it is for', 80), today()); audit(user.name, `sold voucher ${c}`); return { code: c } })
  route('POST', '/api/therapists/:id', 'owner', ({ params, body }) => { must(/^([0-6](,[0-6]){0,6})?$/.test(body.days), 'Days as 0 to 6, Sunday first, with commas'); must(run('UPDATE therapists SET days=? WHERE id=?', body.days, params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_times', description: 'Free start times for a ritual on a date. No guest details.', inputSchema: object({ ritual: { type: 'string', description: 'Ritual name' }, date: { type: 'string' } }, ['ritual', 'date']), run: (a) => { const r = get('SELECT * FROM rituals WHERE name=? COLLATE NOCASE', String(a.ritual)); must(r, 'Unknown ritual', 404); return times(r, day(a.date)).map(clock) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Willowmere Spa is running: http://localhost:${await build().listen()}`)
