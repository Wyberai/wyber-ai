// Charge Spot: reserve a charger on your route. Hosts share chargers, drivers
// book a slot, plug in and out by code, pay for the energy taken, and a fault
// reported moves nobody silently: affected drivers are told.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS chargers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, road TEXT NOT NULL, km INTEGER NOT NULL, kw INTEGER NOT NULL, plug TEXT NOT NULL, per_kwh INTEGER NOT NULL, host TEXT NOT NULL, host_email TEXT NOT NULL, fault TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT NOT NULL, charger TEXT NOT NULL REFERENCES chargers(id), name TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, mins INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', kwh10 INTEGER, cost INTEGER NOT NULL DEFAULT 0, idle INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, plugged TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'charge-spot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3182), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { network: 'Charge Spot', currency: 'USD', share: '15', grace: '15', idleFee: '300' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM chargers').length) for (const [n, road, km, kw, plug, p, hn] of [['Mill Lane driveway', 'North road', 12, 7, 'Type 2', 38, 'Asha'], ['Station yard', 'North road', 34, 50, 'CCS', 55, 'Rail co-op'], ['Bakery car park', 'Coast road', 18, 22, 'Type 2', 42, 'Sol'], ['Farm gate', 'Coast road', 55, 50, 'CCS', 50, 'Nils']]) run('INSERT INTO chargers(id,token,name,road,km,kw,plug,per_kwh,host,host_email) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), n, road, km, kw, plug, p, hn, hn.split(' ')[0].toLowerCase() + '@example.test')
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['network', 'currency', 'share', 'grace', 'idleFee'] })
  const today = () => isoDay(now())
  const minute = () => now().getHours() * 60 + now().getMinutes()
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const minutes = (s) => { const m = /^(\d\d):(\d\d)$/.exec(str(s, 'Time', 5)); must(m && Number(m[1]) < 24 && Number(m[2]) < 60, 'A time like 14:30'); return Number(m[1]) * 60 + Number(m[2]) }
  // A booking nobody plugged into is dropped after the grace period.
  const sweep = () => { for (const b of all("SELECT * FROM bookings WHERE state='booked' AND (date<? OR (date=? AND start+?<?))", today(), today(), Number(setting('grace')), minute())) run("UPDATE bookings SET state='no show' WHERE id=?", b.id) }
  const charger = (cid) => { const c = get('SELECT * FROM chargers WHERE id=?', String(cid)); must(c, 'Charger not found', 404); return c }
  const clash = (cid, date, start, mins) => !!get("SELECT 1 FROM bookings WHERE charger=? AND date=? AND state IN ('booked','charging') AND start<? AND start+mins>?", cid, date, start + mins, start)
  const stage = (c) => (c.fault ? 'fault' : get("SELECT 1 FROM bookings WHERE charger=? AND (state='charging' OR (state='booked' AND date=? AND start<=? AND start+mins>?))", c.id, today(), minute(), minute()) ? 'in use' : 'free')
  const slots = (c, date) => all("SELECT start, mins FROM bookings WHERE charger=? AND date=? AND state IN ('booked','charging') ORDER BY start", c.id, date).map((b) => `${clock(b.start)}-${clock(b.start + b.mins)}`)
  const card = (c, date = today()) => ({ id: c.id, name: c.name, road: c.road, km: c.km, kw: c.kw, plug: c.plug, per_kwh: c.per_kwh, stage: stage(c), taken: slots(c, date) })
  const list = (q = {}) => { sweep(); const date = q.date ? day(q.date) : today(); return all('SELECT * FROM chargers ORDER BY road, km').filter((c) => (!q.road || c.road === q.road) && (!q.plug || c.plug === q.plug)).map((c) => card(c, date)) }

  const book = (b) => tx(() => { sweep(); const c = charger(b.charger); must(!c.fault, 'That charger is out of order', 409); const date = day(b.date), start = minutes(b.start), mins = int(b.mins, 'Minutes', 15, 240); must(date > today() || (date === today() && start >= minute() - 5), 'That time has passed'); must(start + mins <= 1440, 'It must end the same day'); const to = email(b.email); must(!get("SELECT 1 FROM bookings WHERE email=? AND date=? AND state IN ('booked','charging') AND start<? AND start+mins>?", to, date, start + mins, start), 'You already have a charger then', 409); must(!clash(c.id, date, start, mins), 'Someone has that slot', 409); const bid = id(), token = id() + id(), code = String((parseInt(Buffer.from(bid).toString('hex').slice(0, 8), 16) % 9000) + 1000); run('INSERT INTO bookings(id,token,code,charger,name,email,date,start,mins) VALUES(?,?,?,?,?,?,?,?,?)', bid, token, code, c.id, str(b.name, 'Name', 60), to, date, start, mins); notify(to, `${c.name} at ${clock(start)} on ${date}: code ${code}`, `/?booking=${token}`); notify(c.host_email, `Booked: ${date} ${clock(start)}`, c.name); emit('charge.booked', { charger: c.name, date }); return { token, code } })
  const byToken = (t) => { sweep(); const b = get('SELECT * FROM bookings WHERE token=?', t); must(b, 'Booking not found', 404); return b }
  const act = (b, body) => tx(() => {
    const c = charger(b.charger)
    if (body.action === 'cancel') { must(b.state === 'booked', 'Nothing to cancel', 409); run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id) }
    else if (body.action === 'start') { must(b.state === 'booked' && b.date === today() && minute() >= b.start - 10, 'Not yet your slot', 409); must(!get("SELECT 1 FROM bookings WHERE charger=? AND state='charging'", c.id), 'The last driver is still plugged in', 409); must(String(body.code) === b.code, 'Wrong code', 403); run("UPDATE bookings SET state='charging', plugged=? WHERE id=?", now().toISOString(), b.id) }
    else {
      must(body.action === 'stop' && b.state === 'charging', 'Not charging', 409)
      // Energy cannot exceed what the charger can deliver in the time plugged in.
      const on = Math.max(1, Math.round((now().getTime() - Date.parse(b.plugged)) / 60000))
      const kwh = Number(body.kwh); must(Number.isFinite(kwh) && kwh >= 0 && kwh <= (c.kw * on) / 60 + 0.5, `This charger cannot give that much in ${on} minutes`)
      const over = b.date === today() ? Math.max(0, minute() - (b.start + b.mins) - Number(setting('grace'))) : 0
      const idle = over > 0 ? Number(setting('idleFee')) : 0
      const cost = Math.round(kwh * c.per_kwh)
      run("UPDATE bookings SET state='done', kwh10=?, cost=?, idle=? WHERE id=?", Math.round(kwh * 10), cost, idle, b.id)
      emit('charge.finished', { charger: c.name, kwh })
    }
  })
  const view = (b) => { const c = charger(b.charger); return { network: setting('network'), currency: setting('currency'), charger: c.name, road: c.road, km: c.km, kw: c.kw, plug: c.plug, per_kwh: c.per_kwh, fault: c.fault, date: b.date, start: clock(b.start), mins: b.mins, code: b.code, state: b.state, kwh: b.kwh10 == null ? null : b.kwh10 / 10, cost: b.cost, idle: b.idle, paid: !!b.paid } }
  const report = (c, what, who) => tx(() => { run('UPDATE chargers SET fault=? WHERE id=?', what, c.id); if (what) { for (const b of all("SELECT * FROM bookings WHERE charger=? AND state='booked' AND date>=?", c.id, today())) { run("UPDATE bookings SET state='cancelled' WHERE id=?", b.id); notify(b.email, `${c.name} is out of order`, `Your ${b.date} ${clock(b.start)} booking is cancelled. Please pick another.`) } emit('charger.fault', { charger: c.name }) } audit(who, `${c.name}: ${what || 'fixed'}`) })
  const earnings = (cid) => { const r = get("SELECT COALESCE(SUM(cost+idle),0) gross, COALESCE(SUM(kwh10),0) kwh10, COUNT(*) n FROM bookings WHERE charger=? AND state='done'", cid); const fee = Math.round((r.gross * Number(setting('share'))) / 100); return { sessions: r.n, kwh: r.kwh10 / 10, gross: r.gross, fee, due: r.gross - fee } }
  const hosted = (t) => { const c = get('SELECT * FROM chargers WHERE token=?', t); must(c, 'That link does not work', 404); return c }
  const hostView = (c) => { sweep(); return { network: setting('network'), currency: setting('currency'), name: c.name, fault: c.fault, per_kwh: c.per_kwh, stage: stage(c), earnings: earnings(c.id), upcoming: all("SELECT date, start, mins, name FROM bookings WHERE charger=? AND state IN ('booked','charging') ORDER BY date, start", c.id).map((b) => ({ ...b, start: clock(b.start) })) } }

  route('GET', '/api/network', 'staff', () => { sweep(); return { currency: setting('currency'), chargers: all('SELECT * FROM chargers ORDER BY road, km').map((c) => ({ ...c, stage: stage(c), ...earnings(c.id) })), bookings: all('SELECT b.id, b.name, b.email, b.date, b.start, b.mins, b.state, b.kwh10, b.cost, b.idle, b.paid, c.name charger FROM bookings b JOIN chargers c ON c.id=b.charger ORDER BY b.date DESC, b.start DESC LIMIT 200').map((b) => ({ ...b, start: clock(b.start) })) } })
  route('POST', '/api/bookings/:id/paid', 'staff', ({ params, user }) => { must(run("UPDATE bookings SET paid=1 WHERE id=? AND state='done' AND paid=0", params.id).changes, 'Nothing to take', 409); audit(user.name, 'session paid') })
  route('POST', '/api/chargers/:id/fault', 'staff', ({ params, body, user }) => report(charger(params.id), text(body.fault, 200), user.name))
  route('POST', '/api/chargers', 'owner', ({ body }) => { run('INSERT INTO chargers(id,token,name,road,km,kw,plug,per_kwh,host,host_email) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET road=excluded.road, km=excluded.km, kw=excluded.kw, plug=excluded.plug, per_kwh=excluded.per_kwh, host=excluded.host, host_email=excluded.host_email', id(), id() + id(), str(body.name, 'Charger', 80), str(body.road, 'Road', 60), int(body.km, 'Distance', 0, 2000), int(body.kw, 'Power kW', 2, 400), str(body.plug, 'Plug', 20), int(body.per_kwh, 'Price per kWh', 0, 1000), str(body.host, 'Host', 60), email(body.host_email)) })

  route('GET', '/api/public/chargers', 'anyone', ({ query }) => ({ network: setting('network'), currency: setting('currency'), today: today(), grace: Number(setting('grace')), idleFee: Number(setting('idleFee')), roads: all('SELECT DISTINCT road FROM chargers ORDER BY road').map((r) => r.road), chargers: list(query) }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('volt:' + req.socket.remoteAddress, 12); return book(body) })
  route('GET', '/api/public/booking/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/booking/:token', 'anyone', ({ params, body, req }) => { limit('volt2:' + req.socket.remoteAddress, 30); act(byToken(params.token), body); return view(byToken(params.token)) })
  route('GET', '/api/public/host/:token', 'anyone', ({ params }) => hostView(hosted(params.token)))
  route('POST', '/api/public/host/:token', 'anyone', ({ params, body, req }) => { limit('host:' + req.socket.remoteAddress, 20); const c = hosted(params.token); report(c, text(body.fault, 200), c.host); return hostView(hosted(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'chargers_on_route', description: 'Chargers on a road with status and booked slots', inputSchema: object({ road: { type: 'string' }, plug: { type: 'string' }, date: { type: 'string' } }), run: (a) => list(a).map(({ id: _, ...c }) => c) },
    { name: 'faults_and_unpaid', description: 'Out of order chargers and finished sessions not paid', inputSchema: object({}), run: () => ({ faults: all("SELECT name, fault FROM chargers WHERE fault<>''"), unpaid: get("SELECT COUNT(*) n, COALESCE(SUM(cost+idle),0) total FROM bookings WHERE state='done' AND paid=0") }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Charge Spot is running: http://localhost:${await build().listen()}`)
