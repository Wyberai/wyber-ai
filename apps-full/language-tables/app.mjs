// Language Tables: practise over coffee. Weekly tables in cafes by language and
// level, a host and a seat limit, members sign up week by week, a waiting list
// that moves up, attendance, and repeat no-shows are paused.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tables_(id TEXT PRIMARY KEY, language TEXT NOT NULL, level TEXT NOT NULL, weekday INTEGER NOT NULL, time TEXT NOT NULL, cafe TEXT NOT NULL, host TEXT NOT NULL, seats INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, UNIQUE(cafe, weekday, time));
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, speaks TEXT NOT NULL, learning TEXT NOT NULL, strikes INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS seats(id TEXT PRIMARY KEY, tbl TEXT NOT NULL REFERENCES tables_(id), member TEXT NOT NULL REFERENCES members(id), date TEXT NOT NULL, state TEXT NOT NULL, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cancelled(tbl TEXT NOT NULL, date TEXT NOT NULL, why TEXT NOT NULL, PRIMARY KEY(tbl, date));
`
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'language-tables', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3188), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { circle: 'Language Tables', strikesAllowed: '3', weeksAhead: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM tables_').length) for (const [l, lv, d, t, c, h, s] of [['Spanish', 'Beginner', 2, '18:30', 'Cafe Norte', 'Pilar', 6], ['French', 'Intermediate', 3, '19:00', 'The Blue Cup', 'Remy', 6], ['Japanese', 'Beginner', 4, '18:00', 'Corner Roast', 'Aiko', 4], ['English', 'Conversation', 6, '11:00', 'Library Cafe', 'Sam', 8]]) run('INSERT INTO tables_(id,language,level,weekday,time,cafe,host,seats) VALUES(?,?,?,?,?,?,?,?)', id(), l, lv, d, t, c, h, s)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['circle', 'strikesAllowed', 'weeksAhead'] })
  const today = () => isoDay(now())
  const table_ = (tid) => { const t = get('SELECT * FROM tables_ WHERE id=?', String(tid)); must(t, 'Table not found', 404); return t }
  // The dates a weekly table meets within the booking window.
  const dates = (t) => { const out = []; for (let i = 0; i < Number(setting('weeksAhead')) * 7; i++) { const d = addDays(today(), i); if (new Date(d + 'T00:00:00Z').getUTCDay() === t.weekday && (i > 0 || t.time > now().toTimeString().slice(0, 5))) out.push(d) } return out }
  const going = (tid, date) => get("SELECT COUNT(*) n FROM seats WHERE tbl=? AND date=? AND state IN ('going','came','missed')", tid, date).n
  const meeting = (t, date) => { const off = get('SELECT why FROM cancelled WHERE tbl=? AND date=?', t.id, date); const left = Math.max(0, t.seats - going(t.id, date)); return { date, left, waiting: get("SELECT COUNT(*) n FROM seats WHERE tbl=? AND date=? AND state='waiting'", t.id, date).n, stage: off ? 'off' : left === 0 ? 'full' : left <= 2 ? 'few' : 'open', why: off?.why ?? '' } }
  const list = (language) => all('SELECT * FROM tables_ WHERE off=0 ORDER BY weekday, time').filter((t) => !language || t.language === language).map((t) => ({ id: t.id, language: t.language, level: t.level, day: DAYS[t.weekday], time: t.time, cafe: t.cafe, host: t.host, seats: t.seats, meetings: dates(t).map((d) => meeting(t, d)) }))

  const joinUp = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You are a member: use your email link', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email,speaks,learning) VALUES(?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.speaks, 'You speak', 80), str(b.learning, 'You are learning', 80)); notify(to, `Welcome to ${setting('circle')}`, `/?me=${token}`); return { token } }
  const member = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const promote = (tid, date) => { const t = table_(tid); while (going(tid, date) < t.seats) { const s = get("SELECT * FROM seats WHERE tbl=? AND date=? AND state='waiting' ORDER BY seq", tid, date); if (!s) return; run("UPDATE seats SET state='going' WHERE id=?", s.id); const m = get('SELECT * FROM members WHERE id=?', s.member); notify(m.email, `A seat opened: ${t.language} on ${date}`, `/?me=${m.token}`) } }
  const sit = (m, b) => tx(() => { const t = table_(b.table), date = day(b.date); must(!t.off && dates(t).includes(date), 'That table does not meet then'); must(!get('SELECT 1 FROM cancelled WHERE tbl=? AND date=?', t.id, date), 'That meeting is off', 409); must(m.strikes < Number(setting('strikesAllowed')), 'You have missed too many: speak to an organiser', 403); must(!get("SELECT 1 FROM seats WHERE member=? AND tbl=? AND date=? AND state IN ('going','waiting')", m.id, t.id, date), 'You are already down for it', 409); must(!get("SELECT 1 FROM seats s JOIN tables_ x ON x.id=s.tbl WHERE s.member=? AND s.date=? AND x.time=? AND s.state='going'", m.id, date, t.time), 'You are at another table then', 409); const state = going(t.id, date) < t.seats ? 'going' : 'waiting'; run('INSERT INTO seats VALUES(?,?,?,?,?,?)', id(), t.id, m.id, date, state, get('SELECT COALESCE(MAX(seq),0)+1 n FROM seats').n); emit('seat.taken', { language: t.language, date, state }) })
  const leave = (m, b) => tx(() => { const s = get("SELECT * FROM seats WHERE id=? AND member=? AND state IN ('going','waiting')", String(b.seat), m.id); must(s && s.date >= today(), 'Not found', 404); run("UPDATE seats SET state='left' WHERE id=?", s.id); promote(s.tbl, s.date) })
  const view = (m) => ({ circle: setting('circle'), name: m.name, speaks: m.speaks, learning: m.learning, strikes: m.strikes, allowed: Number(setting('strikesAllowed')), seats: all("SELECT s.id, s.date, s.state, t.language, t.level, t.time, t.cafe, t.host FROM seats s JOIN tables_ t ON t.id=s.tbl WHERE s.member=? AND s.date>=? AND s.state IN ('going','waiting') ORDER BY s.date", m.id, today()), tables: list() })

  route('GET', '/api/organise', 'staff', () => ({ today: today(), tables: all('SELECT * FROM tables_ ORDER BY weekday, time').map((t) => ({ ...t, day: DAYS[t.weekday], meetings: [...new Set([...all("SELECT DISTINCT date FROM seats WHERE tbl=? AND state='going' AND date<=?", t.id, today()).map((r) => r.date), ...dates(t)])].sort().map((d) => ({ ...meeting(t, d), people: all("SELECT s.id, s.state, m.name, m.speaks, m.learning FROM seats s JOIN members m ON m.id=s.member WHERE s.tbl=? AND s.date=? AND s.state<>'left' ORDER BY s.seq", t.id, d) })) })), members: all('SELECT id, name, email, speaks, learning, strikes FROM members ORDER BY strikes DESC, name') }))
  route('POST', '/api/seats/:id/mark', 'staff', ({ params, body }) => tx(() => { const s = get("SELECT * FROM seats WHERE id=? AND state='going'", params.id); must(s && s.date <= today(), 'Not to be marked yet', 409); run('UPDATE seats SET state=? WHERE id=?', body.came ? 'came' : 'missed', s.id); if (!body.came) run('UPDATE members SET strikes=strikes+1 WHERE id=?', s.member) }))
  route('POST', '/api/members/:id/clear', 'staff', ({ params, user }) => { must(run('UPDATE members SET strikes=0 WHERE id=?', params.id).changes, 'Member not found', 404); audit(user.name, 'strikes cleared') })
  route('POST', '/api/tables/:id/cancel', 'staff', ({ params, body, user }) => tx(() => { const t = table_(params.id), date = day(body.date), why = str(body.why, 'Why', 200); must(dates(t).includes(date), 'It does not meet then'); run('INSERT OR REPLACE INTO cancelled VALUES(?,?,?)', t.id, date, why); for (const s of all("SELECT s.id, m.email FROM seats s JOIN members m ON m.id=s.member WHERE s.tbl=? AND s.date=? AND s.state IN ('going','waiting')", t.id, date)) { run("UPDATE seats SET state='left' WHERE id=?", s.id); notify(s.email, `${t.language} on ${date} is off`, why) } audit(user.name, `${t.language} ${date} cancelled`); emit('table.cancelled', { language: t.language, date }) }))
  route('POST', '/api/tables', 'owner', ({ body }) => { const time = str(body.time, 'Time', 5), weekday = int(body.weekday, 'Day', 0, 6); must(/^\d\d:\d\d$/.test(time), 'A time like 18:30'); const cafe = str(body.cafe, 'Cafe', 60); must(!get('SELECT 1 FROM tables_ WHERE cafe=? AND weekday=? AND time=?', cafe, weekday, time), 'That cafe has a table then', 409); run('INSERT INTO tables_(id,language,level,weekday,time,cafe,host,seats) VALUES(?,?,?,?,?,?,?,?)', id(), str(body.language, 'Language', 30), str(body.level, 'Level', 30), weekday, time, cafe, str(body.host, 'Host', 60), int(body.seats, 'Seats', 2, 20)) })

  route('GET', '/api/public/tables', 'anyone', ({ query }) => ({ circle: setting('circle'), languages: all('SELECT DISTINCT language FROM tables_ WHERE off=0 ORDER BY language').map((r) => r.language), tables: list(query.language) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('lang:' + req.socket.remoteAddress, 8); return joinUp(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(member(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('lang2:' + req.socket.remoteAddress, 40); const m = member(params.token); if (body.action === 'leave') leave(m, body); else { must(body.action === 'sit', 'Unknown action'); sit(m, body) } return view(member(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'tables', description: 'Language practice tables and seats left on coming dates', inputSchema: object({ language: { type: 'string' } }), run: ({ language }) => list(language).map(({ id: _, ...t }) => t) },
    { name: 'quiet_tables', description: 'Meetings in the next week with fewer than two people', inputSchema: object({}), run: () => list().flatMap((t) => t.meetings.filter((m) => m.date <= addDays(today(), 7) && m.stage !== 'off' && t.seats - m.left < 2).map((m) => ({ language: t.language, cafe: t.cafe, date: m.date, coming: t.seats - m.left }))) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Language Tables is running: http://localhost:${await build().listen()}`)
