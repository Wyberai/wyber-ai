// Wingspan Flights: log the hours you fly. A pilot's logbook with block times
// worked out from off and on blocks, landings, running totals, recent-experience
// warnings, instructor signatures and a printable export.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS flights(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, reg TEXT NOT NULL, type TEXT NOT NULL, dep TEXT NOT NULL, arr TEXT NOT NULL, off TEXT NOT NULL, on_ TEXT NOT NULL, minutes INTEGER NOT NULL, night INTEGER NOT NULL, pic INTEGER NOT NULL, day_ldg INTEGER NOT NULL, night_ldg INTEGER NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'flown', by_ TEXT NOT NULL DEFAULT '');
`
const hm = (v) => { const s = String(v ?? ''); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(s), 'Time as HH:MM'); return Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) }
// Block time may run past midnight.
export const block = (off, on) => (hm(on) - hm(off) + 1440) % 1440
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'wingspan-flights', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3282), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Wingspan Flights', window: '90', needed: '3' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['club', 'window', 'needed'] })
  const today = () => isoDay(now())
  const view = (f) => ({ ...f, stage: f.state })
  const flights = (pid) => all('SELECT * FROM flights WHERE person=? ORDER BY date DESC, off DESC', pid).map(view)
  const totals = (list) => list.reduce((t, f) => ({ flights: t.flights + 1, minutes: t.minutes + f.minutes, pic: t.pic + (f.pic ? f.minutes : 0), night: t.night + f.night, landings: t.landings + f.day_ldg + f.night_ldg }), { flights: 0, minutes: 0, pic: 0, night: 0, landings: 0 })
  // Landings inside the window, and the day the oldest of the needed ones drops
  // out. The rule that applies to a pilot is theirs to confirm.
  const recency = (pid, key) => { const days = Number(setting('window')), need = Number(setting('needed')); const list = all(`SELECT date, ${key === 'night' ? 'night_ldg' : 'day_ldg + night_ldg'} n FROM flights WHERE person=? AND date>? ORDER BY date DESC`, pid, addDays(today(), -days)); let got = 0, until = null; for (const f of list) { got += f.n; if (got >= need && !until) until = addDays(f.date, days - 1) } return { have: got, need, days, until } }
  const log = (pid) => { const list = flights(pid); return { flights: list, totals: totals(list), last28: totals(list.filter((f) => f.date > addDays(today(), -28))), recency: { day: recency(pid, 'day'), night: recency(pid, 'night') } } }
  const mine = (fid, pid) => { const f = get('SELECT * FROM flights WHERE id=? AND person=?', String(fid), pid); must(f, 'Flight not found', 404); return f }
  const add = (b, pid) => tx(() => { const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not come'); const minutes = block(b.off, b.on); must(minutes >= 1 && minutes <= 1200, 'Check the off and on block times'); const night = int(b.night || 0, 'Night minutes', 0, minutes); const dayL = int(b.day_ldg || 0, 'Day landings', 0, 99), nightL = int(b.night_ldg || 0, 'Night landings', 0, 99); const code = (v, label) => { const c = str(v, label, 4).toUpperCase(); must(/^[A-Z0-9]{3,4}$/.test(c), `${label}: 3 or 4 letter code`); return c }; must(!get('SELECT 1 FROM flights WHERE person=? AND date=? AND off=?', pid, date, b.off), 'Already logged that departure', 409); run('INSERT INTO flights(id,person,date,reg,type,dep,arr,off,on_,minutes,night,pic,day_ldg,night_ldg,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), pid, date, str(b.reg, 'Registration', 10).toUpperCase(), text(b.type, 12).toUpperCase(), code(b.dep, 'From'), code(b.arr, 'To'), b.off, b.on, minutes, night, b.pic === false ? 0 : 1, dayL, nightL, text(b.note, 200)) })
  // Instructors (the owner) sign; a signed entry can no longer be removed.
  const sign = (fid, user) => { const f = get('SELECT * FROM flights WHERE id=?', String(fid)); must(f, 'Flight not found', 404); must(f.person !== user.id, 'Someone else has to sign your flight', 409); must(f.state !== 'signed', 'Already signed', 409); run("UPDATE flights SET state='signed', by_=? WHERE id=?", user.name, f.id); audit(user.name, 'signed a logbook entry') }

  route('GET', '/api/logbook', 'staff', ({ user }) => ({ today: today(), ...log(user.id) }))
  route('POST', '/api/flights', 'staff', ({ body, user }) => add(body, user.id))
  route('POST', '/api/flights/:id/review', 'staff', ({ params, user }) => { const f = mine(params.id, user.id); must(f.state === 'flown', 'Already past that', 409); run("UPDATE flights SET state='reviewed' WHERE id=?", f.id) })
  route('POST', '/api/flights/:id/sign', 'owner', ({ params, user }) => sign(params.id, user))
  route('DELETE', '/api/flights/:id', 'staff', ({ params, user }) => { const f = mine(params.id, user.id); must(f.state !== 'signed', 'Signed entries stay', 409); run('DELETE FROM flights WHERE id=?', f.id) })
  route('GET', '/api/pilots', 'owner', ({ user }) => ({ pilots: all('SELECT id, name FROM users WHERE id<>?', user.id).map((u) => ({ name: u.name, recency: recency(u.id, 'day'), waiting: all("SELECT * FROM flights WHERE person=? AND state='reviewed' ORDER BY date", u.id).map(view) })) }))
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'reg', 'type', 'from', 'to', 'off', 'on', 'minutes', 'PIC', 'night', 'day ldg', 'night ldg', 'note', 'signed by'], ...flights(user.id).reverse().map((f) => [f.date, f.reg, f.type, f.dep, f.arr, f.off, f.on_, f.minutes, f.pic ? f.minutes : 0, f.night, f.day_ldg, f.night_ldg, f.note, f.by_])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'logbook_summary', description: 'The owner’s total and 28-day hours and recent landings. Not a statement of currency.', inputSchema: object({}), run: () => { const l = log(owner()); return { total_hours: Math.round(l.totals.minutes / 6) / 10, pic_hours: Math.round(l.totals.pic / 6) / 10, last_28_days_hours: Math.round(l.last28.minutes / 6) / 10, day_landings_in_window: l.recency.day.have, night_landings_in_window: l.recency.night.have } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Wingspan Flights is running: http://localhost:${await build().listen()}`)
