// Skillswap Nights: learn something after work. Neighbours teach each other.
// Teaching earns a credit, attending spends one, hosts set the places, a
// waiting list moves up, and attendance settles the credits.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, joined TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ledger(id TEXT PRIMARY KEY, member TEXT NOT NULL, delta INTEGER NOT NULL, why TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS workshops(id TEXT PRIMARY KEY, host TEXT NOT NULL REFERENCES members(id), title TEXT NOT NULL, about TEXT NOT NULL, bring TEXT NOT NULL, place TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, places INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'proposed');
CREATE TABLE IF NOT EXISTS seats(workshop TEXT NOT NULL, member TEXT NOT NULL, state TEXT NOT NULL, attended INTEGER, PRIMARY KEY(workshop, member));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'skillswap-nights', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3129), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { circle: 'Skillswap Nights', welcome: '2' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['circle', 'welcome'] })
  const today = () => isoDay(now())

  const balance = (mid) => get('SELECT COALESCE(SUM(delta),0) n FROM ledger WHERE member=?', mid).n
  const entry = (mid, delta, why) => run('INSERT INTO ledger VALUES(?,?,?,?,?)', id(), mid, delta, why, today())
  const going = (wid) => get("SELECT COUNT(*) n FROM seats WHERE workshop=? AND state='going'", wid).n
  // Credits already promised to nights that have not happened yet.
  const held = (mid) => get("SELECT COUNT(*) n FROM seats s JOIN workshops w ON w.id=s.workshop WHERE s.member=? AND s.state IN ('going','waiting') AND w.state='on'", mid).n
  const shape = (w) => { const n = going(w.id); return { ...w, going: n, waiting: get("SELECT COUNT(*) n FROM seats WHERE workshop=? AND state='waiting'", w.id).n, stage: w.state !== 'on' ? w.state : n >= w.places ? 'full' : n >= w.places / 2 ? 'filling' : 'open' } }
  const listed = () => all("SELECT w.*, m.name host_name FROM workshops w JOIN members m ON m.id=w.host WHERE w.state='on' AND w.date>=? ORDER BY w.date, w.time", today()).map(shape)

  const member = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const workshop = (w) => { const x = get('SELECT * FROM workshops WHERE id=?', String(w)); must(x, 'Not found', 404); return x }
  const join_ = (b) => tx(() => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You are already a member: use your link', 409); const mid = id(), token = id() + id(); run('INSERT INTO members VALUES(?,?,?,?,?)', mid, token, str(b.name, 'Name', 60), to, today()); entry(mid, int(setting('welcome'), 'Welcome credits', 0, 20), 'welcome'); notify(to, `Welcome to ${setting('circle')}`, `/?me=${token}`); return { token } })
  const propose = (m, b) => { const date = day(b.date); must(date > today() && date <= addDays(today(), 120), 'Pick a date in the next four months'); const time = str(b.time, 'Time', 5); must(/^\d\d:\d\d$/.test(time), 'Time like 19:00'); must(get("SELECT COUNT(*) n FROM workshops WHERE host=? AND state='proposed'", m.id).n < 3, 'Three waiting for approval already', 409); run('INSERT INTO workshops(id,host,title,about,bring,place,date,time,places) VALUES(?,?,?,?,?,?,?,?,?)', id(), m.id, str(b.title, 'What will you teach?', 80), str(b.about, 'About it', 500), text(b.bring, 120), str(b.place, 'Where', 100), date, time, int(b.places, 'Places', 2, 40)); emit('workshop.proposed', {}) }
  const book = (m, wid) => tx(() => { const w = workshop(wid); must(w.state === 'on' && w.date >= today(), 'Not open', 409); must(w.host !== m.id, 'You are teaching it'); must(!get('SELECT 1 FROM seats WHERE workshop=? AND member=?', w.id, m.id), 'You are on the list already', 409); must(balance(m.id) - held(m.id) >= 1, 'No credits free: teach an evening to earn more', 409); const state = going(w.id) < w.places ? 'going' : 'waiting'; run('INSERT INTO seats(workshop,member,state) VALUES(?,?,?)', w.id, m.id, state); notify(m.email, state === 'going' ? `You are in: ${w.title}` : `Waiting list: ${w.title}`, `${w.date} ${w.time}, ${w.place}`) })
  const moveUp = (w) => { while (going(w.id) < w.places) { const s = get("SELECT s.member, m.email FROM seats s JOIN members m ON m.id=s.member WHERE s.workshop=? AND s.state='waiting' ORDER BY s.rowid", w.id); if (!s) return; run("UPDATE seats SET state='going' WHERE workshop=? AND member=?", w.id, s.member); notify(s.email, `A place came up: ${w.title}`, '') } }
  const leave = (m, wid) => tx(() => { const w = workshop(wid); must(w.state === 'on' && w.date > today(), 'Too late to give up the place', 409); const r = run('DELETE FROM seats WHERE workshop=? AND member=?', w.id, m.id); must(r.changes, 'You were not on the list', 404); moveUp(w) })
  const callOff = (w) => { must(['proposed', 'on'].includes(w.state), 'Already closed', 409); for (const s of all('SELECT m.email FROM seats s JOIN members m ON m.id=s.member WHERE s.workshop=?', w.id)) notify(s.email, `Called off: ${w.title}`, ''); run("UPDATE workshops SET state='called off' WHERE id=?", w.id) }
  // Whoever came pays one credit; the host earns one for running it.
  const settle = (w, present) => tx(() => { must(w.state === 'on', 'Already closed', 409); must(w.date <= today(), 'It has not happened yet', 409); must(Array.isArray(present), 'Tick who came'); let came = 0; for (const s of all("SELECT * FROM seats WHERE workshop=? AND state='going'", w.id)) { const was = present.includes(s.member) ? 1 : 0; run('UPDATE seats SET attended=? WHERE workshop=? AND member=?', was, w.id, s.member); if (was) { entry(s.member, -1, w.title); came++ } } if (came) entry(w.host, 1, `taught ${w.title}`); run("UPDATE workshops SET state='done' WHERE id=?", w.id); return { came } })
  const roster = (wid) => all("SELECT m.id, m.name, s.state, s.attended FROM seats s JOIN members m ON m.id=s.member WHERE s.workshop=? ORDER BY s.state, m.name", wid)

  route('GET', '/api/circle', 'staff', () => ({ today: today(), workshops: all("SELECT w.*, m.name host_name FROM workshops w JOIN members m ON m.id=w.host ORDER BY w.state='proposed' DESC, w.date DESC LIMIT 60").map((w) => ({ ...shape(w), roster: roster(w.id) })), members: all('SELECT id, name, email, joined FROM members ORDER BY name').map((m) => ({ ...m, balance: balance(m.id) })) }))
  route('POST', '/api/workshops/:id/approve', 'staff', ({ params, user }) => { const w = workshop(params.id); must(w.state === 'proposed', 'Already decided', 409); run("UPDATE workshops SET state='on' WHERE id=?", w.id); notify(get('SELECT email FROM members WHERE id=?', w.host).email, `${w.title} is listed`, ''); audit(user.name, 'approved a workshop') })
  route('POST', '/api/workshops/:id/calloff', 'staff', ({ params, user }) => tx(() => { callOff(workshop(params.id)); audit(user.name, 'called off a workshop') }))
  route('POST', '/api/workshops/:id/attendance', 'staff', ({ params, body }) => settle(workshop(params.id), body.present))
  route('POST', '/api/members/:id/credit', 'owner', ({ params, body, user }) => { must(get('SELECT 1 FROM members WHERE id=?', params.id), 'Member not found', 404); const delta = int(body.delta, 'Credits', -20, 20); must(delta !== 0 && balance(params.id) + delta >= 0, 'Balance cannot go below zero'); entry(params.id, delta, str(body.why, 'Why', 80)); audit(user.name, 'adjusted credits') })

  const publicList = () => listed().map(({ id: wid, title, about, bring, place, date, time, places, going: n, stage, host_name }) => ({ id: wid, title, about, bring, place, date, time, places, going: n, stage, host: host_name.split(' ')[0] }))
  route('GET', '/api/public/nights', 'anyone', () => ({ circle: setting('circle'), nights: publicList() }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 8); return join_(body) })
  const view = (m) => ({ circle: setting('circle'), name: m.name, today: today(), credits: balance(m.id), free: balance(m.id) - held(m.id), nights: publicList().map((w) => ({ ...w, mine: get('SELECT state FROM seats WHERE workshop=? AND member=?', w.id, m.id)?.state ?? null })), teaching: all('SELECT * FROM workshops WHERE host=? ORDER BY date DESC', m.id).map((w) => ({ id: w.id, title: w.title, date: w.date, state: w.state, roster: roster(w.id) })), history: all('SELECT delta, why, at FROM ledger WHERE member=? ORDER BY rowid DESC LIMIT 20', m.id) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(member(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const m = member(params.token); if (body.action === 'book') book(m, body.workshop); else if (body.action === 'leave') leave(m, body.workshop); else if (body.action === 'propose') propose(m, body); else { const w = workshop(body.workshop); must(w.host === m.id, 'Not your evening', 403); if (body.action === 'call off') tx(() => callOff(w)); else { must(body.action === 'attendance', 'Unknown action'); settle(w, body.present) } } return view(m) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'upcoming_evenings', description: 'Listed workshops with places', inputSchema: object({}), run: () => publicList().map(({ id: _, ...w }) => w) },
    { name: 'awaiting_approval', description: 'Proposed workshops not yet listed', inputSchema: object({}), run: () => all("SELECT title, date, about FROM workshops WHERE state='proposed'") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Skillswap Nights is running: http://localhost:${await build().listen()}`)
