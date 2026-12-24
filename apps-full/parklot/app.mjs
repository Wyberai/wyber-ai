// Parklot: rent out numbered bays by the hour. A live bay map, holds that
// expire if the car does not arrive, gate check-in by plate, and pay on leaving.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS bays(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, bay TEXT NOT NULL REFERENCES bays(id), plate TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL, held_at INTEGER NOT NULL, arrives_by INTEGER NOT NULL, in_at INTEGER, out_at INTEGER, fee INTEGER, paid TEXT);
CREATE TABLE IF NOT EXISTS passes(plate TEXT PRIMARY KEY, name TEXT NOT NULL, until TEXT NOT NULL);
`
export const KINDS = ['car', 'electric', 'accessible', 'van']
export const plate = (s) => { const p = String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); must(p.length >= 3 && p.length <= 10, 'Check the number plate'); return p }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'parklot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3111), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { lot: 'Station Yard Parking', currency: 'USD', hourly: '250', dayMax: '1500', grace: '10', holdMinutes: '30' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM bays').length) for (const [prefix, kind, n] of [['A', 'car', 12], ['B', 'car', 12], ['E', 'electric', 4], ['P', 'accessible', 3], ['V', 'van', 3]]) for (let i = 1; i <= n; i++) run('INSERT INTO bays(id,code,kind) VALUES(?,?,?)', id(), prefix + i, kind)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['lot', 'currency', 'hourly', 'dayMax', 'grace', 'holdMinutes'] })
  const today = () => isoDay(now())

  // A hold that nobody arrives for goes back on the map.
  const lapse = () => run("UPDATE stays SET state='lapsed' WHERE state='held' AND arrives_by<?", now().getTime())
  const active = (bid) => get("SELECT * FROM stays WHERE bay=? AND state IN ('held','in')", bid)
  const map = () => { lapse(); return all('SELECT * FROM bays ORDER BY code').map((b) => { const s = active(b.id); return { ...b, order: undefined, stage: b.closed ? 'closed' : s ? (s.state === 'held' ? 'held' : 'taken') : 'free', stay: s } }).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })) }
  // Free within the grace time; then by the started hour, capped for each 24 hours.
  const fee = (from, to, p) => { if (get('SELECT 1 FROM passes WHERE plate=? AND until>=?', p, isoDay(new Date(to)))) return 0; const mins = Math.ceil((to - from) / 60_000); if (mins <= Number(setting('grace'))) return 0; const days = Math.floor(mins / 1440), rest = mins - days * 1440, max = Number(setting('dayMax')); return days * max + Math.min(max, Math.ceil(rest / 60) * Number(setting('hourly'))) }

  const hold = (b) => tx(() => { lapse(); const p = plate(b.plate), to = email(b.email); must(!get("SELECT 1 FROM stays WHERE plate=? AND state IN ('held','in')", p), 'That car already has a bay', 409); const bay = get('SELECT * FROM bays WHERE id=? AND closed=0', String(b.bay)); must(bay, 'Bay not found', 404); must(!active(bay.id), 'Someone just took that bay', 409); const token = id() + id(), t = now().getTime(), by = t + Number(setting('holdMinutes')) * 60_000; run("INSERT INTO stays(id,token,bay,plate,email,state,held_at,arrives_by) VALUES(?,?,?,?,?,'held',?,?)", id(), token, bay.id, p, to, t, by); notify(to, `Bay ${bay.code} is held for you`, `/?stay=${token}`); emit('bay.held', { bay: bay.code }); return { token } })
  // The gate: a held car takes its bay; an unbooked one takes the first free car bay.
  const enter = (raw, user) => tx(() => { lapse(); const p = plate(raw); let s = get("SELECT * FROM stays WHERE plate=? AND state IN ('held','in')", p); must(!s || s.state === 'held', 'That car is already in', 409); if (s) run("UPDATE stays SET state='in', in_at=? WHERE id=?", now().getTime(), s.id); else { const bay = map().find((b) => b.kind === 'car' && b.stage === 'free'); must(bay, 'The car bays are full', 409); run("INSERT INTO stays(id,token,bay,plate,email,state,held_at,arrives_by,in_at) VALUES(?,?,?,?,'','in',?,?,?)", id(), id() + id(), bay.id, p, now().getTime(), now().getTime(), now().getTime()) } audit(user.name, `${p} in`); s = get("SELECT * FROM stays WHERE plate=? AND state='in'", p); return { bay: get('SELECT code FROM bays WHERE id=?', s.bay).code, booked: !!s.email } })
  const leave = (raw, user) => tx(() => { const p = plate(raw); const s = get("SELECT * FROM stays WHERE plate=? AND state='in'", p); must(s, 'That car is not in', 404); const due = fee(s.in_at, now().getTime(), p); run("UPDATE stays SET state='out', out_at=?, fee=? WHERE id=?", now().getTime(), due, s.id); audit(user.name, `${p} out`); return { id: s.id, fee: due, minutes: Math.ceil((now().getTime() - s.in_at) / 60_000) } })
  const takings = () => { const from = new Date(today() + 'T00:00:00').getTime() - 29 * 864e5; const rows = all("SELECT out_at, fee, paid FROM stays WHERE state='out' AND out_at>=?", from); const days = new Map(); for (const r of rows) if (r.paid) { const d = isoDay(new Date(r.out_at)); days.set(d, (days.get(d) ?? 0) + r.fee) } return { days: [...days].sort().map(([name, value]) => ({ name, value })), unpaid: all("SELECT s.id, s.plate, s.fee, s.out_at, b.code FROM stays s JOIN bays b ON b.id=s.bay WHERE s.state='out' AND s.paid IS NULL AND s.fee>0 ORDER BY s.out_at DESC") } }

  route('GET', '/api/lot', 'staff', () => { const bays = map(); return { today: today(), currency: setting('currency'), bays: bays.map((b) => ({ id: b.id, code: b.code, kind: b.kind, stage: b.stage, plate: b.stay?.plate ?? null, since: b.stay?.in_at ?? null, arrivesBy: b.stage === 'held' ? b.stay.arrives_by : null })), passes: all('SELECT * FROM passes ORDER BY until DESC'), unpaid: takings().unpaid } })
  route('POST', '/api/gate/in', 'staff', ({ body, user }) => enter(body.plate, user))
  route('POST', '/api/gate/out', 'staff', ({ body, user }) => leave(body.plate, user))
  route('POST', '/api/stays/:id/paid', 'staff', ({ params, body, user }) => { const how = str(body.how, 'Cash or card', 10); const r = run("UPDATE stays SET paid=? WHERE id=? AND state='out' AND paid IS NULL", how, params.id); must(r.changes, 'Nothing to pay', 409); audit(user.name, `payment by ${how}`) })
  route('POST', '/api/bays/:id', 'staff', ({ params, body }) => { const b = get('SELECT * FROM bays WHERE id=?', params.id); must(b, 'Bay not found', 404); must(!body.closed || !active(b.id), 'There is a car or a hold on it', 409); run('UPDATE bays SET closed=? WHERE id=?', body.closed ? 1 : 0, b.id) })
  route('POST', '/api/bays', 'owner', ({ body }) => { must(KINDS.includes(body.kind), 'Kind of bay'); run('INSERT INTO bays(id,code,kind) VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET kind=excluded.kind', id(), str(body.code, 'Bay code', 6).toUpperCase(), body.kind) })
  route('POST', '/api/passes', 'owner', ({ body, user }) => { const p = plate(body.plate), months = int(body.months, 'Months', 1, 12); const cur = get('SELECT until FROM passes WHERE plate=?', p); const from = cur && cur.until >= today() ? cur.until : today(); run('INSERT INTO passes VALUES(?,?,?) ON CONFLICT(plate) DO UPDATE SET name=excluded.name, until=excluded.until', p, str(body.name, 'Name', 60), addDays(from, months * 30)); audit(user.name, `pass for ${p}`) })
  route('GET', '/api/takings', 'owner', () => takings())

  route('GET', '/api/public/lot', 'anyone', () => ({ lot: setting('lot'), currency: setting('currency'), hourly: Number(setting('hourly')), dayMax: Number(setting('dayMax')), grace: Number(setting('grace')), holdMinutes: Number(setting('holdMinutes')), bays: map().map(({ id: bid, code, kind, stage }) => ({ id: bid, code, kind, stage })) }))
  route('POST', '/api/public/hold', 'anyone', ({ body, req }) => { limit('hold:' + req.socket.remoteAddress, 12); return hold(body) })
  const byToken = (t) => { lapse(); const s = get('SELECT s.*, b.code FROM stays s JOIN bays b ON b.id=s.bay WHERE s.token=?', t); must(s, 'Not found', 404); return s }
  const view = (s) => ({ lot: setting('lot'), currency: setting('currency'), bay: s.code, plate: s.plate, state: s.state, arrivesBy: s.arrives_by, since: s.in_at, fee: s.state === 'in' ? fee(s.in_at, now().getTime(), s.plate) : s.fee, paid: !!s.paid })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/stay/:token/release', 'anyone', ({ params, req }) => { limit('rel:' + req.socket.remoteAddress, 12); const s = byToken(params.token); must(s.state === 'held', 'Only a hold can be released', 409); run("UPDATE stays SET state='released' WHERE id=?", s.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'spaces', description: 'Free, held and taken bays by kind', inputSchema: object({}), run: () => KINDS.map((k) => { const b = map().filter((x) => x.kind === k); return { kind: k, free: b.filter((x) => x.stage === 'free').length, held: b.filter((x) => x.stage === 'held').length, taken: b.filter((x) => x.stage === 'taken').length } }) },
    { name: 'takings_30_days', description: 'Paid takings by day in cents and stays still unpaid', inputSchema: object({}), run: () => ({ days: takings().days, unpaid: takings().unpaid.map((u) => ({ bay: u.code, fee: u.fee })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Parklot is running: http://localhost:${await build().listen()}`)
