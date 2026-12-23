// Barberline: chairs, barbers' hours and service lengths decide the free
// times. Customers manage their own visit, a waitlist hears about cancellations,
// and each barber has a day view and takings.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS barbers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, opens INTEGER NOT NULL, closes INTEGER NOT NULL, days TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, minutes INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, barber TEXT NOT NULL REFERENCES barbers(id), service TEXT NOT NULL REFERENCES services(id), date TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, price INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked');
CREATE TABLE IF NOT EXISTS waits(date TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(date, email));
`
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const minutes = (s) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s)), 'Times look like 09:00'); const [h, m] = s.split(':').map(Number); return h * 60 + m }
export const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'barberline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3108), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Barberline', currency: 'USD', ahead: '14' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM barbers').length) return
      for (const [n, o, c, d] of [['Theo', 540, 1080, '23456'], ['Ines', 600, 1140, '12456'], ['Malik', 540, 1020, '123456']]) run('INSERT INTO barbers(id,name,opens,closes,days) VALUES(?,?,?,?,?)', id(), n, o, c, d)
      for (const [n, m, p] of [['Cut', 30, 2600], ['Cut and beard', 45, 3600], ['Beard trim', 20, 1500], ['Hot towel shave', 40, 3000]]) run('INSERT INTO services VALUES(?,?,?,?)', id(), n, m, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'ahead'] })
  const today = () => isoDay(now())
  const clockNow = () => now().getHours() * 60 + now().getMinutes()

  const barber = (b) => { const x = get('SELECT * FROM barbers WHERE id=? AND active=1', String(b)); must(x, 'Barber not found', 404); return x }
  const service = (s) => { const x = get('SELECT * FROM services WHERE id=?', String(s)); must(x, 'Service not found', 404); return x }
  // Free starts every 15 minutes where the whole service fits.
  const free = (b, s, date, ignore = '', desk = false) => { if (!b.days.includes(String(weekday(date))) || date < today() || date > addDays(today(), Number(setting('ahead')))) return []; const busy = all("SELECT start, minutes FROM visits WHERE barber=? AND date=? AND state IN ('booked','done') AND id<>?", b.id, date, ignore); const out = []; for (let t = b.opens; t + s.minutes <= b.closes; t += 15) if ((desk || date > today() || t > clockNow()) && busy.every((v) => t + s.minutes <= v.start || t >= v.start + v.minutes)) out.push(t); return out }

  const book = (b) => tx(() => { const who = barber(b.barber), what = service(b.service), date = day(b.date), start = int(b.start, 'Time', 0, 1439); must(free(who, what, date).includes(start), 'That time has just gone', 409); const to = email(b.email); must(get("SELECT COUNT(*) n FROM visits WHERE email=? AND state='booked' AND date>=?", to, today()).n < 3, 'You already have three visits booked', 409); const vid = id(), token = id() + id(); run('INSERT INTO visits(id,token,barber,service,date,start,minutes,price,name,email) VALUES(?,?,?,?,?,?,?,?,?,?)', vid, token, who.id, what.id, date, start, what.minutes, what.price, str(b.name, 'Name', 60), to); run('DELETE FROM waits WHERE date=? AND email=?', date, to); notify(to, `${what.name} with ${who.name}, ${date} ${clock(start)}`, `/?visit=${token}`); emit('visit.booked', { barber: who.name, date, time: clock(start) }); return { token } })
  // A walk-in is written in by the desk, even for a time already started.
  const walkIn = (b, user) => tx(() => { const who = barber(b.barber), what = service(b.service), start = minutes(b.time); must(free(who, what, today(), '', true).includes(start), 'The chair is not free then (times go in quarter hours)', 409); run('INSERT INTO visits(id,token,barber,service,date,start,minutes,price,name,email) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), who.id, what.id, today(), start, what.minutes, what.price, str(b.name, 'Name', 60), ''); audit(user.name, 'added a walk-in') })
  const release = (v, state) => { run('UPDATE visits SET state=? WHERE id=?', state, v.id); if (state === 'cancelled') { for (const w of all('SELECT * FROM waits WHERE date=?', v.date)) notify(w.email, `A time has opened on ${v.date}`, `/?book`) } }
  const move = (v, b) => tx(() => { must(v.state === 'booked', 'That visit is closed', 409); const date = day(b.date), start = int(b.start, 'Time', 0, 1439); must(free(barber(v.barber), service(v.service), date, v.id).includes(start), 'That time is not free', 409); run('UPDATE visits SET date=?, start=? WHERE id=?', date, start, v.id); notify(v.email, `Moved to ${date} ${clock(start)}`, `/?visit=${v.token}`) })
  const finish = (vid, state, user) => { const v = get('SELECT * FROM visits WHERE id=?', String(vid)); must(v, 'Visit not found', 404); must(v.state === 'booked', 'Already closed', 409); must(['done', 'no show', 'cancelled'].includes(state), 'Done, no show or cancelled'); must(state === 'cancelled' || v.date <= today(), 'That is still to come', 409); release(v, state); audit(user.name, `${state}: ${v.name} ${v.date}`) }
  const full = (v) => ({ ...v, token: undefined, time: clock(v.start), end: clock(v.start + v.minutes), barberName: get('SELECT name FROM barbers WHERE id=?', v.barber).name, serviceName: get('SELECT name FROM services WHERE id=?', v.service).name, missed: v.email && get("SELECT COUNT(*) n FROM visits WHERE email=? AND state='no show'", v.email).n })
  const diary = (date) => all("SELECT * FROM visits WHERE date=? AND state<>'cancelled' ORDER BY start", date).map(full)
  const takings = () => all("SELECT b.name, COUNT(*) visits, SUM(v.price) total, SUM(v.state='no show') missed FROM visits v JOIN barbers b ON b.id=v.barber WHERE v.date>=? AND v.state IN ('done','no show') GROUP BY b.name ORDER BY total DESC", addDays(today(), -30))

  route('GET', '/api/diary', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), barbers: all('SELECT * FROM barbers WHERE active=1 ORDER BY name').map((b) => ({ ...b, opensAt: clock(b.opens), closesAt: clock(b.closes) })), services: all('SELECT * FROM services ORDER BY price'), visits: diary(date), waiting: all('SELECT name, email FROM waits WHERE date=?', date) } })
  route('GET', '/api/takings', 'owner', () => takings())
  route('POST', '/api/walkins', 'staff', ({ body, user }) => walkIn(body, user))
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => finish(params.id, body.state, user))
  route('POST', '/api/barbers', 'owner', ({ body }) => { const opens = minutes(body.opens), closes = minutes(body.closes); must(closes > opens, 'Closing is before opening'); const days = [...new Set(String(body.days ?? '').replace(/[^0-6]/g, ''))].sort().join(''); run('INSERT INTO barbers(id,name,opens,closes,days,active) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET opens=excluded.opens, closes=excluded.closes, days=excluded.days, active=excluded.active', id(), str(body.name, 'Name', 40), opens, closes, days, days ? 1 : 0) })
  route('POST', '/api/services', 'owner', ({ body }) => run('INSERT INTO services VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET minutes=excluded.minutes, price=excluded.price', id(), str(body.name, 'Service', 60), int(body.minutes, 'Minutes', 5, 240), int(body.price, 'Price', 0, 1e7)))

  route('GET', '/api/public/menu', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), today: today(), last: addDays(today(), Number(setting('ahead'))), barbers: all('SELECT id, name FROM barbers WHERE active=1 ORDER BY name'), services: all('SELECT * FROM services ORDER BY price') }))
  route('GET', '/api/public/times', 'anyone', ({ query }) => free(barber(query.barber), service(query.service), day(query.date)).map((t) => ({ start: t, time: clock(t) })))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('book:' + req.socket.remoteAddress, 15); return book(body) })
  route('POST', '/api/public/wait', 'anyone', ({ body, req }) => { limit('wait:' + req.socket.remoteAddress, 8); const date = day(body.date); must(date >= today(), 'That day has gone'); run('INSERT OR IGNORE INTO waits VALUES(?,?,?)', date, email(body.email), str(body.name, 'Name', 60)); return { ok: true } })
  const byToken = (t) => { const v = get('SELECT * FROM visits WHERE token=?', t); must(v, 'Visit not found', 404); return v }
  const view = (v) => ({ shop: setting('shop'), currency: setting('currency'), today: today(), date: v.date, time: clock(v.start), barber: v.barber, service: v.service, barberName: full(v).barberName, serviceName: full(v).serviceName, price: v.price, state: v.state, canChange: v.state === 'booked' && v.date > today() })
  route('GET', '/api/public/visit/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/visit/:token', 'anyone', ({ params, body, req }) => { limit('visit:' + req.socket.remoteAddress, 20); const v = byToken(params.token); must(view(v).canChange, 'On the day, ring the shop', 409); if (body.action === 'cancel') release(v, 'cancelled'); else move(v, body); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'diary', description: 'Visits on a day (YYYY-MM-DD, default today)', inputSchema: object({ date: { type: 'string' } }), run: (a) => diary(a.date ? day(a.date) : today()).map((v) => ({ time: v.time, barber: v.barberName, service: v.serviceName, name: v.name, state: v.state })) },
    { name: 'takings_30_days', description: 'Visits, takings in cents and no shows per barber', inputSchema: object({}), run: () => takings() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Barberline is running: http://localhost:${await build().listen()}`)
