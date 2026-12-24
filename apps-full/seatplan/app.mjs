// Seatplan: desk booking. A floor laid out as a grid, team neighbourhoods, one
// desk a day per person, check-in by a time or the desk frees up, usage report.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS desks(id TEXT PRIMARY KEY, label TEXT UNIQUE NOT NULL, col INTEGER NOT NULL, row INTEGER NOT NULL, team TEXT NOT NULL DEFAULT '', kit TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, UNIQUE(col, row));
CREATE TABLE IF NOT EXISTS members(user_id TEXT PRIMARY KEY, team TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, desk_id TEXT NOT NULL REFERENCES desks(id), user_id TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, checked INTEGER, state TEXT NOT NULL DEFAULT 'booked', at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_desk ON bookings(desk_id, date) WHERE state='booked';
CREATE UNIQUE INDEX IF NOT EXISTS one_each ON bookings(user_id, date) WHERE state='booked';
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'seatplan', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3057), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { office: 'Foundry Floor', checkInBy: '10:00', ahead: '14' })
      if (process.env.SAMPLE === 'off') return
      for (const [label, col, row, team, kit] of [['A1', 1, 1, 'Design', 'two screens'], ['A2', 2, 1, 'Design', ''], ['A3', 3, 1, 'Design', 'standing'], ['B1', 1, 3, 'Engineering', 'two screens'], ['B2', 2, 3, 'Engineering', ''], ['B3', 3, 3, 'Engineering', ''], ['C1', 5, 1, '', 'standing'], ['C2', 5, 2, '', ''], ['C3', 5, 3, '', 'quiet']]) run('INSERT OR IGNORE INTO desks(id,label,col,row,team,kit) VALUES(?,?,?,?,?,?)', label, label, col, row, team, kit)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['office', 'checkInBy', 'ahead'] })
  const today = () => isoDay(now())
  const hhmm = () => now().toTimeString().slice(0, 5)

  // Desks not checked into by the cut-off are released for someone else.
  const release = () => {
    if (hhmm() <= setting('checkInBy')) return run("UPDATE bookings SET state='no show' WHERE state='booked' AND date<? AND checked IS NULL", today()).changes
    return run("UPDATE bookings SET state='no show' WHERE state='booked' AND date<=? AND checked IS NULL", today()).changes
  }
  const floor = (date, user) => {
    release()
    const taken = new Map(all("SELECT * FROM bookings WHERE date=? AND state='booked'", date).map((b) => [b.desk_id, b]))
    return { date, today: today(), myTeam: get('SELECT team FROM members WHERE user_id=?', user.id)?.team ?? '', desks: all('SELECT * FROM desks WHERE active=1 ORDER BY row, col').map((d) => { const b = taken.get(d.id); return { ...d, by: b?.name ?? null, mine: b?.user_id === user.id, checked: !!b?.checked, booking: b?.id ?? null } }) }
  }
  const book = (deskId, date, user) => tx(() => {
    must(!user.viaKey, 'Sign in to book a desk', 403)
    release()
    const d = day(date)
    must(d >= today(), 'That day has passed')
    must(d <= addDays(today(), Number(setting('ahead'))), `Book up to ${setting('ahead')} days ahead`, 409)
    const desk = get('SELECT * FROM desks WHERE id=? AND active=1', String(deskId))
    must(desk, 'Desk not found', 404)
    must(!get("SELECT 1 FROM bookings WHERE desk_id=? AND date=? AND state='booked'", desk.id, d), 'Someone has that desk', 409)
    must(!get("SELECT 1 FROM bookings WHERE user_id=? AND date=? AND state='booked'", user.id, d), 'You already have a desk that day', 409)
    // Booking after the cut-off means you are there now.
    run('INSERT INTO bookings(id,desk_id,user_id,name,date,checked,at) VALUES(?,?,?,?,?,?,?)', id(), desk.id, user.id, user.name, d, d === today() && hhmm() > setting('checkInBy') ? now().getTime() : null, now().getTime())
    emit('desk.booked', { desk: desk.label, date: d })
  })
  const mine = (bid, user) => { const b = get("SELECT * FROM bookings WHERE id=? AND state='booked'", String(bid)); must(b, 'Booking not found', 404); must(b.user_id === user.id || user.role === 'owner', 'That is someone else’s booking', 403); return b }
  const checkIn = (bid, user) => { release(); const b = mine(bid, user); must(b.date === today(), 'Check in on the day', 409); run('UPDATE bookings SET checked=? WHERE id=?', now().getTime(), b.id) }
  const usage = () => {
    release()
    const from = addDays(today(), -28)
    const desks = get('SELECT COUNT(*) n FROM desks WHERE active=1').n
    const days = all("SELECT date, SUM(state='booked' AND checked IS NOT NULL) used, SUM(state='no show') missed FROM bookings WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date DESC", from, today()).map((d) => ({ ...d, percent: desks ? Math.round(d.used / desks * 100) : 0 }))
    const noShows = all("SELECT name, COUNT(*) n FROM bookings WHERE state='no show' AND date>=? GROUP BY user_id ORDER BY n DESC LIMIT 10", from)
    return { desks, days, noShows }
  }

  route('GET', '/api/floor', 'staff', ({ query, user }) => floor(day(query.date || today()), user))
  route('POST', '/api/bookings', 'staff', ({ body, user }) => book(body.deskId, body.date, user))
  route('POST', '/api/bookings/:id/checkin', 'staff', ({ params, user }) => checkIn(params.id, user))
  route('DELETE', '/api/bookings/:id', 'staff', ({ params, user }) => { const b = mine(params.id, user); must(b.date >= today(), 'That day has passed', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id) })
  route('POST', '/api/me/team', 'staff', ({ body, user }) => { run('INSERT INTO members VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET team=excluded.team', user.id, text(body.team, 40)) })
  route('GET', '/api/usage', 'owner', usage)
  route('POST', '/api/desks', 'owner', ({ body }) => { const col = int(body.col, 'Column', 1, 12), row = int(body.row, 'Row', 1, 20), label = str(body.label, 'Label', 8).toUpperCase(); must(!get('SELECT 1 FROM desks WHERE label=? OR (col=? AND row=?)', label, col, row), 'That label or spot is taken', 409); run('INSERT INTO desks(id,label,col,row,team,kit) VALUES(?,?,?,?,?,?)', id(), label, col, row, text(body.team, 40), text(body.kit, 60)) })
  route('POST', '/api/desks/:id/remove', 'owner', ({ params, user }) => tx(() => { const r = run('UPDATE desks SET active=0, col=-rowid WHERE id=? AND active=1', params.id); must(r.changes, 'Desk not found', 404); run("UPDATE bookings SET state='cancelled' WHERE desk_id=? AND date>=? AND state='booked'", params.id, today()); audit(user.name, 'removed a desk') }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'floor', description: 'Desks and who has them on a date (YYYY-MM-DD)', inputSchema: object({ date: s }, ['date']), run: (a, _c, user) => floor(day(a.date), user) },
    { name: 'usage', description: 'Desk use and no-shows over four weeks', inputSchema: object({}), run: () => usage() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Seatplan is running: http://localhost:${await build().listen()}`)
