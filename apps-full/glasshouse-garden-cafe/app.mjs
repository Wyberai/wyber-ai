// Glasshouse Garden Cafe: lunch among the tomato vines. Sittings with real
// tables, the smallest table that fits, what was picked this morning, allergies
// on the ticket, a no-show record and the private glasshouse as one booking.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tables_(name TEXT PRIMARY KEY, seats INTEGER NOT NULL, spot TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, date TEXT NOT NULL, sitting TEXT NOT NULL, tbl TEXT NOT NULL REFERENCES tables_(name), covers INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, allergies TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS picks(date TEXT NOT NULL, what TEXT NOT NULL, PRIMARY KEY(date, what));
CREATE TABLE IF NOT EXISTS closed(date TEXT PRIMARY KEY, why TEXT NOT NULL);
`
// Days of the week are 0 for Sunday. The cafe shuts Mondays.
export const SITTINGS = { 'Brunch': { time: '10:00', days: [2, 3, 4, 5, 6] }, 'Lunch': { time: '12:30', days: [2, 3, 4, 5, 6] }, 'Sunday roast': { time: '13:00', days: [0] }, 'Cream tea': { time: '15:00', days: [0, 2, 3, 4, 5, 6] }, 'Summer supper': { time: '18:30', days: [5, 6], months: [6, 7, 8] } }
export const MENU = [['Garden brunch', 1400], ['Soup lunch', 950], ['Ploughman board', 1250], ['Cream tea', 850], ['Sunday roast', 1850], ['Supper in summer', 2800], ['Kids plate', 600], ['Private glasshouse', 3800]]
const TABLES = [['Vine 1', 2, 'among the tomatoes'], ['Vine 2', 2, 'among the tomatoes'], ['Vine 3', 4, 'among the tomatoes'], ['Citrus 1', 4, 'by the lemon trees'], ['Citrus 2', 6, 'by the lemon trees'], ['Terrace 1', 4, 'on the terrace'], ['Private glasshouse', 16, 'on your own']]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'glasshouse-garden-cafe', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3390), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { cafe: 'Glasshouse Garden Cafe', phone: '01234 000000', currency: 'GBP' }); if (!get('SELECT 1 FROM tables_ LIMIT 1')) for (const t of TABLES) run('INSERT INTO tables_ VALUES(?,?,?)', ...t) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['cafe', 'phone', 'currency'] })
  const today = () => isoDay(now())
  const runs = (name, date) => { const s = SITTINGS[name], d = new Date(date + 'T12:00:00'); return !!s && s.days.includes(d.getDay()) && (!s.months || s.months.includes(d.getMonth() + 1)) }
  const free = (date, sitting) => all("SELECT * FROM tables_ t WHERE NOT EXISTS(SELECT 1 FROM reservations r WHERE r.tbl=t.name AND r.date=? AND r.sitting=? AND r.state<>'cancelled') ORDER BY seats, name", date, sitting)
  const fits = (date, sitting, covers, priv) => free(date, sitting).find((t) => priv ? t.name === 'Private glasshouse' : t.name !== 'Private glasshouse' && t.seats >= covers && t.seats <= covers + 3)
  const sittings = (q) => {
    const date = day(q.date); must(date >= today() && date <= addDays(today(), 90), 'A date in the next three months'); const covers = int(q.covers, 'How many', 1, 16), priv = q.private === 'yes'
    must(priv ? covers >= 8 : covers <= 6, priv ? 'The private glasshouse is for eight or more' : 'More than six: book the private glasshouse or ring us', 409)
    const shut = get('SELECT why FROM closed WHERE date=?', date)
    return { date, closed: shut?.why ?? '', sittings: shut ? [] : Object.keys(SITTINGS).filter((s) => runs(s, date) && (date > today() || SITTINGS[s].time > now().toTimeString().slice(0, 5))).map((s) => { const t = fits(date, s, covers, priv); return { sitting: s, time: SITTINGS[s].time, spot: t?.spot ?? null, open: !!t } }) }
  }
  const book = (b) => tx(() => {
    const priv = b.private === 'yes', q = sittings(b); must(q.sittings.some((s) => s.sitting === b.sitting && s.open), 'No table free then', 409)
    const covers = Number(b.covers), mail = email(b.email)
    must(get("SELECT COUNT(*) n FROM reservations WHERE email=? AND state='no-show'", mail).n < 2, `Please ring us on ${setting('phone')} to book`, 409)
    must(!get("SELECT 1 FROM reservations WHERE email=? AND date=? AND sitting=? AND state='booked'", mail, q.date, b.sitting), 'You already have a table then', 409)
    const t = fits(q.date, b.sitting, covers, priv), token = id() + id()
    run('INSERT INTO reservations(id,token,date,sitting,tbl,covers,name,email,phone,allergies,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, q.date, b.sitting, t.name, covers, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), text(b.allergies, 300), now().getTime())
    notify(mail, `${b.sitting} on ${q.date}`, `Your table: /?table=${token}`); emit('table.booked', { date: q.date, sitting: b.sitting, covers }); return { token }
  })
  const own = (token) => { const r = get('SELECT * FROM reservations WHERE token=?', token); must(r, 'Not found', 404); return r }
  const picks = () => all('SELECT what FROM picks WHERE date=? ORDER BY rowid', today()).map((p) => p.what)
  const theirs = (r) => ({ cafe: setting('cafe'), phone: setting('phone'), name: r.name, date: r.date, sitting: r.sitting, time: SITTINGS[r.sitting].time, covers: r.covers, spot: get('SELECT spot FROM tables_ WHERE name=?', r.tbl).spot, allergies: r.allergies, state: r.state, picks: r.date === today() ? picks() : [], canCancel: r.state === 'booked' && r.date >= today() })

  route('GET', '/api/public/cafe', 'anyone', () => ({ cafe: setting('cafe'), phone: setting('phone'), currency: setting('currency'), today: today(), menu: MENU, picks: picks() }))
  route('GET', '/api/public/sittings', 'anyone', ({ query, req }) => { limit('s:' + req.socket.remoteAddress, 60); return sittings(query) })
  route('POST', '/api/public/tables', 'anyone', ({ body, req }) => { limit('b:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/table/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/table/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const r = own(params.token); must(theirs(r).canCancel, 'Nothing to cancel', 409); run("UPDATE reservations SET state='cancelled' WHERE id=?", r.id) }); return theirs(own(params.token)) })
  route('GET', '/api/floor', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { date, today: today(), picks: picks(), closed: all('SELECT * FROM closed WHERE date>=? ORDER BY date', today()), sittings: Object.keys(SITTINGS).filter((s) => runs(s, date)).map((s) => { const list = all("SELECT r.id,r.name,r.phone,r.covers,r.allergies,r.state,r.tbl FROM reservations r WHERE date=? AND sitting=? AND state<>'cancelled' ORDER BY tbl", date, s); return { sitting: s, time: SITTINGS[s].time, list, covers: list.reduce((n, r) => n + r.covers, 0), allergies: list.filter((r) => r.allergies).length } }) } })
  route('POST', '/api/reservations/:id', 'staff', ({ params, body }) => tx(() => { const r = get('SELECT * FROM reservations WHERE id=?', params.id); must(r, 'Not found', 404); if (body.state === 'seated') must(r.state === 'booked' && r.date === today(), 'Not today', 409); else if (body.state === 'no-show') must(r.state === 'booked' && r.date <= today(), 'Not yet', 409); else must(body.state === 'cancelled' && r.state === 'booked', 'Unknown action', 409); run('UPDATE reservations SET state=? WHERE id=?', body.state, r.id) }))
  route('POST', '/api/picks', 'staff', ({ body }) => tx(() => { run('DELETE FROM picks WHERE date=?', today()); for (const w of [...new Set(String(body.picks ?? '').split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 12)) run('INSERT INTO picks VALUES(?,?)', today(), w.slice(0, 60)) }))
  route('POST', '/api/closed', 'owner', ({ body, user }) => tx(() => { const date = day(body.date); must(date >= today(), 'Not in the past'); const why = str(body.why, 'Why', 120); run('INSERT INTO closed VALUES(?,?) ON CONFLICT(date) DO UPDATE SET why=excluded.why', date, why); for (const r of all("SELECT * FROM reservations WHERE date=? AND state='booked'", date)) { run("UPDATE reservations SET state='cancelled' WHERE id=?", r.id); notify(r.email, `We are closed on ${date}`, why) } audit(user.name, `closed ${date}`) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'tables_free', description: 'Sittings with a table free on a date', inputSchema: object({ date: { type: 'string' }, covers: { type: 'integer' } }, ['date', 'covers']), run: (a) => sittings(a).sittings.filter((s) => s.open).map((s) => ({ sitting: s.sitting, time: s.time })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Glasshouse Garden Cafe is running: http://localhost:${await build().listen()}`)
