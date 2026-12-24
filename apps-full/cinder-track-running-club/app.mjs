// Cinder Track Running Club: nobody gets left behind. Weekly runs in pace groups,
// each needing a leader at the back before anyone is let out, sign-up and a
// register at the start, attendance streaks, and a welfare flag for new faces.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS runners(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, ice TEXT NOT NULL, health TEXT NOT NULL, pace TEXT NOT NULL, joined TEXT NOT NULL, subs TEXT);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, meet TEXT NOT NULL, cancelled TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS leads(run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, pace TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(run, pace, role));
CREATE TABLE IF NOT EXISTS entries(run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, runner TEXT NOT NULL REFERENCES runners(id) ON DELETE CASCADE, pace TEXT NOT NULL, here INTEGER, PRIMARY KEY(run, runner));
`
export const PACES = ['Walk run', 'Steady', 'Fast']
export const ROLES = ['front', 'back']
const PER_GROUP = 15
// Weeks in a row with at least one run attended, counting back from this week.
export const streak = (dates, today) => { const week = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10) }; const got = new Set(dates.map(week)); let w = week(today), n = 0; if (!got.has(w)) w = addDays(w, -7); while (got.has(w)) { n++; w = addDays(w, -7) } return n }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cinder-track-running-club', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3378), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => {
    defaults(run, { club: 'Cinder Track Running Club', currency: 'GBP', meet: 'The pavilion' })
    if (!get('SELECT 1 FROM runs LIMIT 1')) { const t = isoDay((options.now ?? (() => new Date()))()); for (const [n, title, time] of [[2, 'Tuesday intervals', '18:45'], [6, 'Sunday long run', '09:00'], [9, 'Trail evening', '18:30']]) run('INSERT INTO runs(id,title,date,time,meet) VALUES(?,?,?,?,?)', id(), title, addDays(t, n), time, 'The pavilion') }
  } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'meet'] })
  const today = () => isoDay(now())
  const theRun = (rid) => { const r = get('SELECT * FROM runs WHERE id=?', String(rid)); must(r, 'No such run', 404); return r }
  const count = (rid, pace) => get('SELECT COUNT(*) n FROM entries WHERE run=? AND pace=?', rid, pace).n
  const groups = (r) => PACES.map((pace) => { const l = Object.fromEntries(all('SELECT role, name FROM leads WHERE run=? AND pace=?', r.id, pace).map((x) => [x.role, x.name])); return { pace, front: l.front ?? null, back: l.back ?? null, going: count(r.id, pace), safe: !!l.back } })
  const coming = () => all('SELECT * FROM runs WHERE date>=? ORDER BY date, time LIMIT 8', today()).map((r) => ({ ...r, groups: groups(r) }))
  const own = (token) => { const p = get('SELECT * FROM runners WHERE token=?', token); must(p, 'Not found', 404); return p }
  const attended = (p) => all('SELECT r.date FROM entries e JOIN runs r ON r.id=e.run WHERE e.runner=? AND e.here=1 ORDER BY r.date', p.id).map((x) => x.date)
  const join_ = (b) => tx(() => { must(PACES.includes(b.pace), 'Walk run, steady or fast'); const mail = email(b.email); must(!get('SELECT 1 FROM runners WHERE lower(email)=lower(?)', mail), 'You already have a page', 409); const token = id() + id(); run('INSERT INTO runners(id,token,name,email,ice,health,pace,joined) VALUES(?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.ice, 'Who to ring in an emergency', 120), text(b.health, 400), b.pace, today()); notify(mail, 'Come along', `Your page: /?run=${token}`); emit('runner.joined', { pace: b.pace }); return { token } })
  const theirs = (p) => { const dates = attended(p); return { club: setting('club'), name: p.name, pace: p.pace, subs: p.subs, today: today(), runs: coming().map((r) => ({ ...r, mine: get('SELECT pace FROM entries WHERE run=? AND runner=?', r.id, p.id)?.pace ?? null })), total: dates.length, streak: streak(dates, today()) } }
  const sign = (p, b) => tx(() => {
    const r = theRun(b.run); must(r.date >= today() && !r.cancelled, 'That run is not on', 409)
    if (b.what === 'out') run('DELETE FROM entries WHERE run=? AND runner=? AND here IS NULL', r.id, p.id)
    else { must(PACES.includes(b.pace), 'Choose a group'); const mine = get('SELECT pace FROM entries WHERE run=? AND runner=?', r.id, p.id); must(mine?.pace === b.pace || count(r.id, b.pace) < PER_GROUP * Math.max(1, get('SELECT COUNT(*) n FROM leads WHERE run=? AND pace=?', r.id, b.pace).n), 'That group is full', 409); run('INSERT INTO entries(run,runner,pace) VALUES(?,?,?) ON CONFLICT(run,runner) DO UPDATE SET pace=excluded.pace', r.id, p.id, b.pace) }
  })

  route('GET', '/api/public/club', 'anyone', () => ({ club: setting('club'), meet: setting('meet'), paces: PACES, runs: coming().map((r) => ({ title: r.title, date: r.date, time: r.time, meet: r.meet, cancelled: r.cancelled, groups: r.groups.map((g) => ({ pace: g.pace, going: g.going, safe: g.safe })) })) }))
  route('POST', '/api/public/runners', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 20); return join_(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 40); sign(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/hut', 'staff', () => ({ today: today(), paces: PACES, runs: coming().map((r) => ({ ...r, people: all('SELECT e.runner, e.pace, e.here, p.name, p.ice, p.health, (SELECT COUNT(*) FROM entries x WHERE x.runner=p.id AND x.here=1) AS before_ FROM entries e JOIN runners p ON p.id=e.runner WHERE e.run=? ORDER BY e.pace, p.name', r.id) })), runners: all('SELECT * FROM runners ORDER BY name').map(({ token, ice, health, ...p }) => ({ ...p, total: attended(p).length, streak: streak(attended(p), today()) })) }))
  route('POST', '/api/runs', 'staff', ({ body }) => { const date = day(body.date); must(date >= today(), 'Not in the past'); const time = str(body.time, 'Time', 5); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Time like 18:45'); const weeks = int(body.weeks || 1, 'Weeks', 1, 26); tx(() => { for (let i = 0; i < weeks; i++) run('INSERT INTO runs(id,title,date,time,meet) VALUES(?,?,?,?,?)', id(), str(body.title, 'Title', 80), addDays(date, i * 7), time, str(body.meet || setting('meet'), 'Meet at', 120)) }) })
  route('POST', '/api/runs/:id', 'staff', ({ params, body, user }) => tx(() => {
    const r = theRun(params.id); must(!r.cancelled, 'Cancelled', 409)
    if (body.what === 'lead') { must(PACES.includes(body.pace) && ROLES.includes(body.role), 'Which group and place?'); const name = text(body.name, 80); if (name) run('INSERT INTO leads VALUES(?,?,?,?) ON CONFLICT(run,pace,role) DO UPDATE SET name=excluded.name', r.id, body.pace, body.role, name); else run('DELETE FROM leads WHERE run=? AND pace=? AND role=?', r.id, body.pace, body.role) }
    else if (body.what === 'here') { must(r.date === today(), 'Register on the day', 409); const e = get('SELECT pace FROM entries WHERE run=? AND runner=?', r.id, String(body.runner)); must(e, 'Not signed up', 404); must(!body.here || groups(r).find((g) => g.pace === e.pace).safe, `No back runner for the ${e.pace} group`, 409); run('UPDATE entries SET here=? WHERE run=? AND runner=?', body.here ? 1 : 0, r.id, String(body.runner)) }
    else { must(body.what === 'cancel', 'Unknown action'); const why = str(body.why, 'Why', 200); run('UPDATE runs SET cancelled=? WHERE id=?', why, r.id); for (const p of all('SELECT p.email FROM entries e JOIN runners p ON p.id=e.runner WHERE e.run=?', r.id)) notify(p.email, `${r.title} is off`, why) }
    audit(user.name, `${body.what} ${r.title} ${r.date}`)
  }))
  route('POST', '/api/runners/:id', 'staff', ({ params }) => { must(run('UPDATE runners SET subs=? WHERE id=?', addDays(today(), 365), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'next_runs', description: 'Coming runs and how many are going. No names.', inputSchema: object({}), run: () => coming().map((r) => ({ title: r.title, date: r.date, time: r.time, going: r.groups.reduce((n, g) => n + g.going, 0), cancelled: !!r.cancelled })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cinder Track Running Club is running: http://localhost:${await build().listen()}`)
