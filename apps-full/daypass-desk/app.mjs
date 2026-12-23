// Daypass Desk: a quiet desk for one day. Numbered desks and rooms with their
// features; one desk per person per day; ten-day bundles; a late release frees
// the desk, and no-shows are released automatically after the hold time.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS desks(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, zone TEXT NOT NULL, features TEXT NOT NULL, price INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, days INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS passes(id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id), desk TEXT NOT NULL REFERENCES desks(id), date TEXT NOT NULL, price INTEGER NOT NULL, bundle INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'held', arrived TEXT, paid TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_desk ON passes(desk, date) WHERE state IN ('held','in');
CREATE UNIQUE INDEX IF NOT EXISTS one_each ON passes(member, date) WHERE state IN ('held','in');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'daypass-desk', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3173), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { space: 'Daypass Desk', currency: 'USD', holdUntil: '11:00', bundleDays: '10', bundlePrice: '15000', daysAhead: '14', closed: '0,6' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM desks').length) for (const [c, z, f, p] of [['Q1', 'Quiet room', 'screen, window', 2200], ['Q2', 'Quiet room', 'screen', 2000], ['Q3', 'Quiet room', 'window', 1800], ['L1', 'Library', 'standing desk, screen', 2200], ['L2', 'Library', '', 1600], ['B1', 'Booth', 'calls allowed, screen', 2600]]) run('INSERT INTO desks(id,code,zone,features,price) VALUES(?,?,?,?,?)', id(), c, z, f, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['space', 'currency', 'holdUntil', 'bundleDays', 'bundlePrice', 'daysAhead', 'closed'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const shut = (d) => setting('closed').split(',').map((x) => x.trim()).includes(String(new Date(d + 'T12:00:00Z').getUTCDay()))
  // Past the hold time, a desk that is unpaid and empty goes back on sale.
  const release = () => { if (clock() < setting('holdUntil')) return 0; const late = all("SELECT p.id, m.email, d.code FROM passes p JOIN members m ON m.id=p.member JOIN desks d ON d.id=p.desk WHERE p.date=? AND p.state='held' AND p.paid IS NULL AND p.bundle=0", today()); for (const p of late) { run("UPDATE passes SET state='released' WHERE id=?", p.id); notify(p.email, `Desk ${p.code} has been released`, `We held it until ${setting('holdUntil')}.`) } return late.length }
  const freeOn = (date) => (shut(date) || date < today() ? [] : all("SELECT * FROM desks WHERE off=0 AND id NOT IN (SELECT desk FROM passes WHERE date=? AND state IN ('held','in')) ORDER BY code", date))
  const stage = (date) => { const n = freeOn(date).length, total = get('SELECT COUNT(*) n FROM desks WHERE off=0').n; return !n ? 'full' : n <= total / 3 ? 'limited' : 'open' }

  const member = (tk) => { const m = get('SELECT * FROM members WHERE token=?', tk); must(m, 'That link does not work', 404); return m }
  const join_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You have a link already: check your email', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email) VALUES(?,?,?,?)', id(), token, str(b.name, 'Name', 60), to); notify(to, `Your ${setting('space')} link`, `/?me=${token}`); return { token } }
  const take = (m, b) => tx(() => { release(); const date = day(b.date); must(date >= today() && date <= addDays(today(), Number(setting('daysAhead'))), `Book up to ${setting('daysAhead')} days ahead`); must(!shut(date), 'We are closed that day', 409); must(!get("SELECT 1 FROM passes WHERE member=? AND date=? AND state IN ('held','in')", m.id, date), 'You have a desk that day', 409); const d = freeOn(date).find((x) => x.id === b.desk); must(d, 'That desk has gone', 409); const bundle = !!b.useBundle && m.days > 0; if (bundle) run('UPDATE members SET days=days-1 WHERE id=?', m.id); run('INSERT INTO passes(id,member,desk,date,price,bundle) VALUES(?,?,?,?,?,?)', id(), m.id, d.id, date, bundle ? 0 : d.price, bundle ? 1 : 0); notify(m.email, `Desk ${d.code} is yours on ${date}`, `/?me=${m.token}`); emit('desk.booked', { date, desk: d.code }) })
  const give = (m, pid) => tx(() => { const p = get("SELECT * FROM passes WHERE id=? AND member=? AND state='held'", String(pid), m.id); must(p && p.date >= today() && !p.paid, 'Nothing to release', 404); run("UPDATE passes SET state='released' WHERE id=?", p.id); const inTime = p.date > today() || clock() < setting('holdUntil'); if (p.bundle && inTime) run('UPDATE members SET days=days+1 WHERE id=?', m.id) })
  const arrive = (pid, user) => tx(() => { const p = get('SELECT * FROM passes WHERE id=?', String(pid)); must(p && p.date === today() && p.state === 'held', 'Not expected', 409); run("UPDATE passes SET state='in', arrived=? WHERE id=?", clock(), p.id); audit(user.name, 'arrival') })

  route('GET', '/api/floor', 'staff', ({ query }) => { release(); const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), stage: stage(date), desks: all('SELECT * FROM desks ORDER BY code').map((d) => ({ ...d, pass: get("SELECT p.id, p.state, p.price, p.bundle, p.paid, p.arrived, m.name FROM passes p JOIN members m ON m.id=p.member WHERE p.desk=? AND p.date=? AND p.state IN ('held','in')", d.id, date) ?? null })), members: all('SELECT name, email, days FROM members ORDER BY name LIMIT 500'), takings: get('SELECT COALESCE(SUM(price),0) n FROM passes WHERE paid=?', today()).n } })
  route('POST', '/api/passes/:id/arrive', 'staff', ({ params, user }) => arrive(params.id, user))
  route('POST', '/api/passes/:id/paid', 'staff', ({ params, user }) => { const p = get('SELECT * FROM passes WHERE id=?', params.id); must(p && !p.paid && !p.bundle && ['held', 'in'].includes(p.state), 'Nothing to take', 409); run('UPDATE passes SET paid=? WHERE id=?', today(), p.id); audit(user.name, `day pass paid ${p.price}`) })
  route('POST', '/api/bundles', 'staff', ({ body, user }) => { const m = get('SELECT * FROM members WHERE email=?', email(body.email)); must(m, 'No member with that email', 404); run('UPDATE members SET days=days+? WHERE id=?', Number(setting('bundleDays')), m.id); audit(user.name, `bundle sold to ${m.name}`); return { days: m.days + Number(setting('bundleDays')) } })
  route('POST', '/api/desks', 'owner', ({ body }) => { run('INSERT INTO desks VALUES(?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET zone=excluded.zone, features=excluded.features, price=excluded.price, off=excluded.off', id(), str(body.code, 'Desk', 10).toUpperCase(), str(body.zone, 'Zone', 40), text(body.features, 100), int(body.price, 'Price', 0, 1e7), body.off ? 1 : 0) })

  const view = (date) => ({ space: setting('space'), currency: setting('currency'), today: today(), date, holdUntil: setting('holdUntil'), bundleDays: Number(setting('bundleDays')), bundlePrice: Number(setting('bundlePrice')), closed: shut(date), stage: stage(date), desks: freeOn(date).map(({ off, ...d }) => d) })
  route('GET', '/api/public/desks', 'anyone', ({ query }) => { release(); return view(query.date ? day(query.date) : today()) })
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('desk:' + req.socket.remoteAddress, 8); return join_(body) })
  const mine = (m) => ({ name: m.name, days: m.days, passes: all("SELECT p.id, p.date, p.state, p.price, p.bundle, p.paid, d.code, d.zone FROM passes p JOIN desks d ON d.id=p.desk WHERE p.member=? AND p.date>=? ORDER BY p.date", m.id, today()) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => { release(); return mine(member(params.token)) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('desk2:' + req.socket.remoteAddress, 40); const m = member(params.token); if (body.action === 'book') take(m, body); else { must(body.action === 'release', 'Unknown action'); give(m, body.pass) } return mine(member(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_desks', description: 'Desks free on a date with features and price', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => freeOn(day(a.date)).map((d) => ({ desk: d.code, zone: d.zone, features: d.features, price: d.price })) },
    { name: 'occupancy', description: 'Desks taken per day for the last fortnight', inputSchema: object({}), run: () => all("SELECT date, COUNT(*) desks FROM passes WHERE state IN ('held','in') AND date>=? GROUP BY date ORDER BY date", addDays(today(), -14)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Daypass Desk is running: http://localhost:${await build().listen()}`)
