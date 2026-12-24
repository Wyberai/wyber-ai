// Commutly: leave at the right minute. Regular journeys with a time to arrive
// by, a leave-at worked out from your own recorded journey times rather than a
// guess, a countdown, and how often you made it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS routes_(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, by_ TEXT NOT NULL, days TEXT NOT NULL, guess INTEGER NOT NULL, ready INTEGER NOT NULL, buffer INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, route TEXT NOT NULL REFERENCES routes_(id), date TEXT NOT NULL, left_ INTEGER NOT NULL, arrived INTEGER, minutes INTEGER, late INTEGER);
`
const hm = (mins) => `${String(Math.floor(((mins + 1440) % 1440) / 60)).padStart(2, '0')}:${String((mins + 1440) % 1440 % 60).padStart(2, '0')}`
const mins = (t) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), 'A time like 08:45'); return Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) }
// The journey time that would have got you there on eight days out of ten.
export const typical = (list, guess) => (list.length < 3 ? guess : [...list].sort((a, b) => a - b)[Math.ceil(list.length * 0.8) - 1])

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'commutly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3225), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Commutly' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['home'], onRemove: (pid) => { run('DELETE FROM trips WHERE route IN (SELECT id FROM routes_ WHERE person=?)', pid); run('DELETE FROM routes_ WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const nowMins = () => now().getHours() * 60 + now().getMinutes()
  const view = (r) => { const days = JSON.parse(r.days); const times = all('SELECT minutes FROM trips WHERE route=? AND minutes IS NOT NULL ORDER BY rowid DESC LIMIT 20', r.id).map((t) => t.minutes); const travel = typical(times, r.guess); const leave = mins(r.by_) - travel - r.buffer; const todayTrip = get('SELECT * FROM trips WHERE route=? AND date=? ORDER BY rowid DESC', r.id, today()); let next = today(); for (let i = 0; i < 8; i++, next = addDays(next, 1)) if (days.includes(new Date(next + 'T12:00:00').getDay()) && !(i === 0 && (todayTrip || nowMins() > mins(r.by_)))) break; const done = get('SELECT COUNT(*) n, COALESCE(SUM(late>0),0) late FROM trips WHERE route=? AND minutes IS NOT NULL', r.id); const stage = todayTrip && todayTrip.arrived == null ? 'en route' : todayTrip ? 'arrived' : 'planned'; return { id: r.id, name: r.name, by: r.by_, days, buffer: r.buffer, note: r.note, travel, learned: times.length >= 3, leaveAt: hm(leave), readyAt: hm(leave - r.ready), next, inMinutes: next === today() ? leave - nowMins() : null, stage, trip: todayTrip ?? null, journeys: done.n, onTime: done.n ? Math.round(((done.n - done.late) / done.n) * 100) : null } }
  const mine = (pid) => all('SELECT * FROM routes_ WHERE person=?', pid).map(view).sort((a, b) => a.next.localeCompare(b.next) || a.leaveAt.localeCompare(b.leaveAt))
  const one = (pid, rid) => { const r = get('SELECT * FROM routes_ WHERE id=? AND person=?', String(rid), pid); must(r, 'Journey not found', 404); return r }
  const add = (pid, b) => { mins(b.by); const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number))].filter((d) => d >= 0 && d <= 6); must(days.length, 'Pick the days'); run('INSERT INTO routes_(id,person,name,by_,days,guess,ready,buffer,note) VALUES(?,?,?,?,?,?,?,?,?)', id(), pid, str(b.name, 'Journey', 60), b.by, JSON.stringify(days), int(b.guess, 'Usual minutes', 1, 600), int(b.ready ?? 20, 'Minutes to get ready', 0, 240), int(b.buffer ?? 5, 'Spare minutes', 0, 120), text(b.note, 120)) }
  const leave = (pid, rid) => tx(() => { const r = one(pid, rid); must(!get('SELECT 1 FROM trips WHERE route=? AND arrived IS NULL', r.id), 'Already on the way', 409); run('INSERT INTO trips(id,route,date,left_) VALUES(?,?,?,?)', id(), r.id, today(), now().getTime()) })
  const arrive = (pid, rid) => tx(() => { const r = one(pid, rid); const t = get('SELECT * FROM trips WHERE route=? AND arrived IS NULL', r.id); must(t, 'Not on the way', 409); const took = Math.max(1, Math.round((now().getTime() - t.left_) / 60000)); must(took <= 600, 'That is over ten hours, cancel it instead', 409); const late = Math.max(0, Math.round((now().getTime() - new Date(`${t.date}T${r.by_}:00`).getTime()) / 60000)); run('UPDATE trips SET arrived=?, minutes=?, late=? WHERE id=?', now().getTime(), took, late, t.id) })

  route('GET', '/api/journeys', 'staff', ({ user }) => ({ now: now().getTime(), today: today(), journeys: mine(user.id), recent: all('SELECT t.date, t.minutes, t.late, r.name FROM trips t JOIN routes_ r ON r.id=t.route WHERE r.person=? AND t.minutes IS NOT NULL ORDER BY t.rowid DESC LIMIT 15', user.id) }))
  route('POST', '/api/routes_', 'staff', ({ user, body }) => add(user.id, body))
  route('POST', '/api/routes_/:id/leave', 'staff', ({ user, params }) => leave(user.id, params.id))
  route('POST', '/api/routes_/:id/arrive', 'staff', ({ user, params }) => arrive(user.id, params.id))
  route('POST', '/api/routes_/:id/cancel', 'staff', ({ user, params }) => { run('DELETE FROM trips WHERE route=? AND arrived IS NULL', one(user.id, params.id).id) })
  route('DELETE', '/api/routes_/:id', 'staff', ({ user, params }) => tx(() => { const r = one(user.id, params.id); run('DELETE FROM trips WHERE route=?', r.id); run('DELETE FROM routes_ WHERE id=?', r.id) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'when_to_leave', description: 'When the account owner should leave for each regular journey', inputSchema: object({}), run: () => mine(owner()).map(({ name, next, leaveAt, by, travel, learned }) => ({ journey: name, date: next, leave_at: leaveAt, arrive_by: by, travel_minutes: travel, from_real_journeys: learned })) },
    { name: 'punctuality', description: 'How often each journey arrived on time', inputSchema: object({}), run: () => mine(owner()).map(({ name, journeys, onTime }) => ({ journey: name, journeys, on_time_percent: onTime })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Commutly is running: http://localhost:${await build().listen()}`)
