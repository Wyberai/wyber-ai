// Laundry Turn: whose slot is the machine. Shared machines booked by the slot,
// a weekly limit per flat, start and finish, a nudge when a slot is left
// unused, and faults that take a machine out until fixed.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS machines(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, fault TEXT NOT NULL DEFAULT '', off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS flats(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, token TEXT UNIQUE NOT NULL, email TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, machine TEXT NOT NULL, flat TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', UNIQUE(machine, date, start));
`
// Two-hour slots from 07:00; the last starts at 21:00.
export const STARTS = [7, 9, 11, 13, 15, 17, 19, 21]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'laundry-turn', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3251), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { building: 'Laundry Turn', weeklyLimit: '4' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['building', 'weeklyLimit'] })
  const today = () => isoDay(now())
  const hour = () => now().getHours()
  const machines = () => all('SELECT id, name, fault FROM machines WHERE off=0 ORDER BY name')
  const flat = (fid) => { const f = get('SELECT * FROM flats WHERE id=? AND off=0', String(fid)); must(f, 'Flat not found', 404); return f }
  // A booked slot whose two hours have gone by without a start is shown missed.
  const stateOf = (s) => (s.state === 'booked' && (s.date < today() || (s.date === today() && hour() >= s.start + 2)) ? 'missed' : s.state)
  const slotsFrom = (date) => all('SELECT s.*, f.name flat_name, m.name machine_name FROM slots s JOIN flats f ON f.id=s.flat JOIN machines m ON m.id=s.machine WHERE s.date>=? ORDER BY s.date, s.start, m.name', date).map((s) => ({ ...s, state: stateOf(s) }))
  // Monday to Sunday around a date.
  const week = (date) => { const monday = addDays(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7)); return [monday, addDays(monday, 6)] }
  const grid = (date) => { const taken = slotsFrom(date).filter((s) => s.date === date); return machines().map((m) => ({ ...m, slots: STARTS.map((start) => { const s = taken.find((x) => x.machine === m.id && x.start === start); return { start, state: s ? s.state : 'free', flat: s?.flat ?? null, flat_name: s?.flat_name ?? '', id: s?.id ?? null, past: date === today() && hour() >= start + 2 } }) })) }
  const book = (flatId, b) => tx(() => { const f = flat(flatId); const m = get('SELECT * FROM machines WHERE id=? AND off=0', String(b.machine)); must(m, 'Machine not found', 404); must(!m.fault, `Out of order: ${m.fault}`, 409); const date = String(b.date); const start = int(b.start, 'Slot', 0, 23); must(STARTS.includes(start), 'Not a slot'); must(date >= today() && date <= addDays(today(), 13), 'Book up to two weeks ahead'); must(!(date === today() && hour() >= start + 2), 'That slot has gone'); const [from, to] = week(date); must(get('SELECT COUNT(*) n FROM slots WHERE flat=? AND date BETWEEN ? AND ?', f.id, from, to).n < Number(setting('weeklyLimit')), `Limit of ${setting('weeklyLimit')} slots a week`, 409); must(!get('SELECT 1 FROM slots WHERE machine=? AND date=? AND start=?', m.id, date, start), 'Just taken', 409); run('INSERT INTO slots(id,machine,flat,date,start) VALUES(?,?,?,?,?)', id(), m.id, f.id, date, start) })
  const slot = (sid) => { const s = get('SELECT * FROM slots WHERE id=?', String(sid)); must(s, 'Slot not found', 404); return s }
  const use = (s) => { must(s.date === today() && hour() >= s.start && hour() < s.start + 2, 'Start it during your slot', 409); must(s.state === 'booked', 'Already started', 409); run("UPDATE slots SET state='used' WHERE id=?", s.id) }
  const cancel = (s) => { must(s.state === 'booked' && stateOf(s) === 'booked', 'Too late to cancel', 409); run('DELETE FROM slots WHERE id=?', s.id) }
  // A fault cancels what is booked ahead on that machine and tells those flats.
  const report = (mid, words, who) => tx(() => { const m = get('SELECT * FROM machines WHERE id=? AND off=0', String(mid)); must(m, 'Machine not found', 404); const fault = str(words, 'What is wrong', 150); run('UPDATE machines SET fault=? WHERE id=?', fault, m.id); for (const s of slotsFrom(today()).filter((x) => x.machine === m.id && x.state === 'booked')) { const f = get('SELECT * FROM flats WHERE id=?', s.flat); if (f.email) notify(f.email, `${m.name} is out of order`, `Your ${s.date} ${s.start}:00 slot is cancelled.`); run('DELETE FROM slots WHERE id=?', s.id) } audit(who, `fault on ${m.name}`) })

  route('GET', '/api/days/:date', 'staff', ({ params }) => ({ today: today(), date: params.date, grid: grid(params.date), flats: all('SELECT * FROM flats WHERE off=0 ORDER BY name'), upcoming: slotsFrom(today()).slice(0, 30), limit: Number(setting('weeklyLimit')) }))
  route('POST', '/api/machines', 'owner', ({ body }) => { const name = str(body.name, 'Machine', 40); must(!get('SELECT 1 FROM machines WHERE name=?', name), 'Already there', 409); run('INSERT INTO machines(id,name) VALUES(?,?)', id(), name) })
  route('POST', '/api/machines/:id/fault', 'staff', ({ params, body, user }) => report(params.id, body.fault, user.name))
  route('POST', '/api/machines/:id/fixed', 'owner', ({ params, user }) => { run("UPDATE machines SET fault='' WHERE id=?", params.id); audit(user.name, 'marked a machine fixed') })
  route('POST', '/api/flats', 'owner', ({ body }) => { const name = str(body.name, 'Flat', 30); must(!get('SELECT 1 FROM flats WHERE name=?', name), 'Already there', 409); run('INSERT INTO flats(id,name,token,email) VALUES(?,?,?,?)', id(), name, id() + id(), text(body.email, 80)) })
  route('POST', '/api/slots', 'staff', ({ body }) => book(body.flat, body))
  route('DELETE', '/api/slots/:id', 'staff', ({ params }) => cancel(slot(params.id)))

  const flatBy = (token) => { const f = get('SELECT * FROM flats WHERE token=? AND off=0', token); must(f, 'Not found', 404); return f }
  const mine = (f, date) => ({ building: setting('building'), flat: f.name, today: today(), date, limit: Number(setting('weeklyLimit')), grid: grid(date).map((m) => ({ id: m.id, name: m.name, fault: m.fault, slots: m.slots.map((s) => ({ start: s.start, past: s.past, state: s.state, mine: s.flat === f.id, id: s.flat === f.id ? s.id : null })) })) })
  route('GET', '/api/public/flat/:token', 'anyone', ({ params, query, req }) => { limit('wash:' + req.socket.remoteAddress, 120); return mine(flatBy(params.token), query.date || today()) })
  route('POST', '/api/public/flat/:token', 'anyone', ({ params, body, req }) => { limit('washw:' + req.socket.remoteAddress, 40); const f = flatBy(params.token); if (body.what === 'book') book(f.id, body); else if (body.what === 'fault') report(body.machine, body.fault, f.name); else { const s = slot(body.slot); must(s.flat === f.id, 'Not your slot', 403); if (body.what === 'start') use(s); else { must(body.what === 'cancel', 'Unknown action'); cancel(s) } } return mine(f, body.date || today()) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_slots', description: 'Free machine slots on a date (YYYY-MM-DD, default today)', inputSchema: object({ date: { type: 'string' } }), run: (a) => grid(a.date || today()).filter((m) => !m.fault).map((m) => ({ machine: m.name, free: m.slots.filter((s) => s.state === 'free' && !s.past).map((s) => `${s.start}:00`) })) },
    { name: 'faults', description: 'Machines out of order', inputSchema: object({}), run: () => machines().filter((m) => m.fault).map(({ name, fault }) => ({ name, fault })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Laundry Turn is running: http://localhost:${await build().listen()}`)
