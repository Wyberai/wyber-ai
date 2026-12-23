// Seatmate Carpool: share the drive to work. Colleagues offer a regular run on
// set weekdays, others ask for days, the driver accepts, seats are counted per
// day, days off are marked, and fuel shares add up each month.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS people_(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, area TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs_(id TEXT PRIMARY KEY, driver TEXT NOT NULL REFERENCES people_(id), area TEXT NOT NULL, leaves TEXT NOT NULL, returns TEXT NOT NULL, days TEXT NOT NULL, seats INTEGER NOT NULL, share INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS riders_(id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs_(id), person TEXT NOT NULL, days TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', since TEXT);
CREATE TABLE IF NOT EXISTS skips(run TEXT NOT NULL, person TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(run, person, date));
`
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const weekday = (date) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'seatmate-carpool', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3195), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { workplace: 'Seatmate Carpool', currency: 'USD', domain: '' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM runs_').length) for (const [n, area, l, r, d, s, share] of [['Priti Shah', 'Northfield', '08:00', '17:30', '0,1,2,3', 3, 300], ['Gareth Moss', 'Harbour side', '07:30', '16:30', '0,2,4', 2, 450], ['Lena Ortiz', 'Ash Grove', '09:00', '18:00', '1,3', 3, 250]]) { const pid = id(); run('INSERT INTO people_ VALUES(?,?,?,?,?)', pid, id() + id(), n, n.split(' ')[0].toLowerCase() + '@example.test', area); run('INSERT INTO runs_(id,driver,area,leaves,returns,days,seats,share) VALUES(?,?,?,?,?,?,?,?)', id(), pid, area, l, r, d, s, share) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['workplace', 'currency', 'domain'] })
  const today = () => isoDay(now())
  const person = (pid) => get('SELECT * FROM people_ WHERE id=?', pid)
  const nums = (s) => s.split(',').filter(Boolean).map(Number)
  const pick = (list) => { must(Array.isArray(list) && list.length, 'Pick at least one day'); const d = [...new Set(list.map((x) => int(x, 'Day', 0, 4)))].sort(); return d }
  const onDay = (rid, d) => all("SELECT * FROM riders_ WHERE run=? AND state='riding'", rid).filter((r) => nums(r.days).includes(d)).length
  const freeOn = (r, d) => r.seats - onDay(r.id, d)
  const stage = (r) => { const free = nums(r.days).map((d) => freeOn(r, d)); return Math.max(...free) <= 0 ? 'full' : Math.min(...free) <= 0 || Math.max(...free) === 1 ? 'almost full' : 'offering' }
  const card = (r) => ({ id: r.id, driver: person(r.driver).name, area: r.area, leaves: r.leaves, returns: r.returns, days: nums(r.days).map((d) => ({ day: d, name: DAYS[d], free: Math.max(0, freeOn(r, d)) })), share: r.share, note: r.note, stage: stage(r) })
  const runs = (area) => all('SELECT * FROM runs_ WHERE off=0 ORDER BY area, leaves').filter((r) => !area || r.area.toLowerCase().includes(String(area).toLowerCase())).map(card)
  const tell = (pid, subject) => { const p = person(pid); notify(p.email, subject, `/?me=${p.token}`) }

  const joinUp = (b) => { const to = email(b.email), domain = setting('domain').trim().toLowerCase(); must(!domain || to.endsWith('@' + domain), `Use your @${domain} address`, 403); must(!get('SELECT 1 FROM people_ WHERE email=?', to), 'You are signed up: use your email link', 409); const token = id() + id(); run('INSERT INTO people_ VALUES(?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.area, 'Where you set off from', 60)); notify(to, `Your ${setting('workplace')} link`, `/?me=${token}`); return { emailed: true, ...(domain ? {} : { token }) } }
  const me = (t) => { const p = get('SELECT * FROM people_ WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const act = (p, b) => tx(() => {
    if (b.action === 'offer') { const days = pick(b.days), leaves = str(b.leaves, 'Leaving', 5), returns = str(b.returns, 'Coming back', 5); must(/^\d\d:\d\d$/.test(leaves) && /^\d\d:\d\d$/.test(returns) && returns > leaves, 'Check the times'); const seats = int(b.seats, 'Seats', 1, 6), share = int(b.share, 'Fuel share a day', 0, 5000); const mine = get('SELECT * FROM runs_ WHERE driver=? AND off=0', p.id); if (mine) { must(days.every((d) => onDay(mine.id, d) <= seats), 'More people ride than that', 409); must(all("SELECT days FROM riders_ WHERE run=? AND state='riding'", mine.id).every((r) => nums(r.days).every((d) => days.includes(d))), 'Someone rides on a day you removed', 409); run('UPDATE runs_ SET leaves=?, returns=?, days=?, seats=?, share=?, note=? WHERE id=?', leaves, returns, days.join(','), seats, share, text(b.note, 160), mine.id) } else run('INSERT INTO runs_(id,driver,area,leaves,returns,days,seats,share,note) VALUES(?,?,?,?,?,?,?,?,?)', id(), p.id, p.area, leaves, returns, days.join(','), seats, share, text(b.note, 160)); return }
    if (b.action === 'stop') { const mine = get('SELECT * FROM runs_ WHERE driver=? AND off=0', p.id); must(mine, 'You are not offering', 404); run('UPDATE runs_ SET off=1 WHERE id=?', mine.id); for (const r of all("SELECT * FROM riders_ WHERE run=? AND state IN ('asked','riding')", mine.id)) { run("UPDATE riders_ SET state='ended' WHERE id=?", r.id); tell(r.person, `${p.name} has stopped the run`) } return }
    if (b.action === 'ask') { const r = get('SELECT * FROM runs_ WHERE id=? AND off=0', String(b.run)); must(r && r.driver !== p.id, 'Pick a run', 404); const days = pick(b.days); must(days.every((d) => nums(r.days).includes(d)), 'The driver does not go that day'); must(days.every((d) => freeOn(r, d) > 0), 'No seat on one of those days', 409); must(!get("SELECT 1 FROM riders_ WHERE run=? AND person=? AND state IN ('asked','riding')", r.id, p.id), 'You already asked', 409); run('INSERT INTO riders_(id,run,person,days) VALUES(?,?,?,?)', id(), r.id, p.id, days.join(',')); tell(r.driver, `${p.name} would like a seat`); emit('seat.asked', { area: r.area }); return }
    if (b.action === 'skip') { const x = get("SELECT * FROM riders_ WHERE person=? AND run=? AND state='riding'", p.id, String(b.run)), mine = get('SELECT * FROM runs_ WHERE id=? AND driver=?', String(b.run), p.id); must(x || mine, 'Not your run', 404); const date = day(b.date); const days = x ? nums(x.days) : nums(mine.days); must(date >= today() && date <= addDays(today(), 60) && weekday(date) <= 4 && days.includes(weekday(date)), 'Pick a day you travel'); run('INSERT OR IGNORE INTO skips VALUES(?,?,?)', String(b.run), p.id, date); const r = x ? get('SELECT * FROM runs_ WHERE id=?', x.run) : mine; if (x) tell(r.driver, `${p.name} is not coming on ${date}`); else for (const o of all("SELECT person FROM riders_ WHERE run=? AND state='riding'", r.id)) tell(o.person, `No lift from ${p.name} on ${date}`); return }
    const x = get('SELECT * FROM riders_ WHERE id=?', String(b.rider)); must(x, 'Not found', 404); const r = get('SELECT * FROM runs_ WHERE id=?', x.run); const driver = r.driver === p.id, rider = x.person === p.id; must(driver || rider, 'Not yours', 404)
    if (b.action === 'accept') { must(driver && x.state === 'asked', 'Nothing to accept', 409); must(nums(x.days).every((d) => freeOn(r, d) > 0), 'No seat left on one of those days', 409); run("UPDATE riders_ SET state='riding', since=? WHERE id=?", today(), x.id); tell(x.person, `${p.name} said yes`) } else { must(b.action === 'leave' && ['asked', 'riding'].includes(x.state), 'Unknown action', 409); run("UPDATE riders_ SET state='ended' WHERE id=?", x.id); tell(driver ? x.person : r.driver, `${p.name} ended the arrangement`) }
  })
  // Fuel owed: each travelled day since joining this month, less days either side skipped.
  const owed = (x) => { const r = get('SELECT * FROM runs_ WHERE id=?', x.run); let n = 0; const start = today().slice(0, 8) + '01'; for (let d = x.since > start ? x.since : start; d < today(); d = addDays(d, 1)) if (weekday(d) <= 4 && nums(x.days).includes(weekday(d)) && !get('SELECT 1 FROM skips WHERE run=? AND date=? AND person IN (?,?)', r.id, d, x.person, r.driver)) n++; return { travelled: n, amount: n * r.share } }
  const view = (p) => { const mine = get('SELECT * FROM runs_ WHERE driver=? AND off=0', p.id); const riding = all("SELECT * FROM riders_ WHERE person=? AND state IN ('asked','riding')", p.id).map((x) => { const r = get('SELECT * FROM runs_ WHERE id=?', x.run), d = person(r.driver); return { id: x.id, run: r.id, driver: d.name, driver_email: x.state === 'riding' ? d.email : null, state: x.state, days: nums(x.days).map((i) => DAYS[i]), leaves: r.leaves, ...(x.state === 'riding' ? owed(x) : {}), off: all('SELECT date FROM skips WHERE run=? AND person=? AND date>=? ORDER BY date', r.id, r.driver, today()).map((s) => s.date) } }); return { workplace: setting('workplace'), currency: setting('currency'), today: today(), name: p.name, area: p.area, mine: mine && { ...card(mine), seats: mine.seats, dayNums: nums(mine.days), riders: all("SELECT * FROM riders_ WHERE run=? AND state IN ('asked','riding')", mine.id).map((x) => ({ id: x.id, name: person(x.person).name, area: person(x.person).area, state: x.state, days: nums(x.days).map((i) => DAYS[i]), ...(x.state === 'riding' ? owed(x) : {}), off: all('SELECT date FROM skips WHERE run=? AND person=? AND date>=?', mine.id, x.person, today()).map((s) => s.date) })) }, riding, runs: runs().filter((r) => r.driver !== p.name) } }

  route('GET', '/api/overview', 'staff', () => ({ currency: setting('currency'), runs: runs(), people: all('SELECT p.id, p.name, p.email, p.area, (SELECT COUNT(*) FROM runs_ r WHERE r.driver=p.id AND r.off=0) driving, (SELECT COUNT(*) FROM riders_ x WHERE x.person=p.id AND x.state=\'riding\') riding FROM people_ p ORDER BY p.name'), shared: get("SELECT COUNT(*) n FROM riders_ WHERE state='riding'").n }))
  route('POST', '/api/people_/:id/remove', 'owner', ({ params, user }) => tx(() => { const p = person(params.id); must(p, 'Not found', 404); run('UPDATE runs_ SET off=1 WHERE driver=?', p.id); run("UPDATE riders_ SET state='ended' WHERE person=? OR run IN (SELECT id FROM runs_ WHERE driver=?)", p.id, p.id); run('UPDATE people_ SET token=?, email=? WHERE id=?', id() + id(), `removed-${p.id}@invalid`, p.id); audit(user.name, `removed ${p.name}`) }))

  route('GET', '/api/public/runs', 'anyone', () => ({ workplace: setting('workplace'), domain: setting('domain'), runs: runs().map((r) => ({ area: r.area, leaves: r.leaves, returns: r.returns, days: r.days.map((d) => d.name), stage: r.stage })) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('car:' + req.socket.remoteAddress, 8); return joinUp(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(me(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('car2:' + req.socket.remoteAddress, 60); act(me(params.token), body); return view(me(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'lifts', description: 'Regular lifts to work with days and free seats (no contact details)', inputSchema: object({ area: { type: 'string' } }), run: ({ area }) => runs(area).map(({ id: _, ...r }) => r) },
    { name: 'sharing_numbers', description: 'How many people drive and ride', inputSchema: object({}), run: () => ({ runs: runs().length, riders: get("SELECT COUNT(*) n FROM riders_ WHERE state='riding'").n }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Seatmate Carpool is running: http://localhost:${await build().listen()}`)
