// Sorrel Lane Nutrition: food advice that fits your week. A food diary, a plan
// that changes two things at a time, daily ticks, and a check in after two
// weeks before anything else is added.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, service TEXT NOT NULL, goal TEXT NOT NULL, health TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'new', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS meals(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, date TEXT NOT NULL, meal TEXT NOT NULL, ate TEXT NOT NULL, feel INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, first TEXT NOT NULL, second TEXT NOT NULL, note TEXT NOT NULL, start TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT '', checked TEXT);
CREATE TABLE IF NOT EXISTS ticks(plan TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE, date TEXT NOT NULL, first INTEGER NOT NULL, second INTEGER NOT NULL, PRIMARY KEY(plan, date));
`
export const SERVICES = { 'First consultation': 8500, 'Review visit': 5500, 'Family meals': 9500, 'Sports fuelling': 9000, 'Gut health plan': 11000, 'Cookery session': 6500, 'Supermarket walk': 4500, 'Workplace talk': 42000 }
export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Drink']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sorrel-lane-nutrition', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3396), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { practice: 'Sorrel Lane Nutrition', currency: 'GBP', phone: '01234 000000', registration: 'Add your professional registration here' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'currency', 'phone', 'registration'] })
  const today = () => isoDay(now())
  const start = (b) => tx(() => { must(Object.hasOwn(SERVICES, b.service), 'What would you like?'); must(b.adult, 'We work with adults; ring us about a child'); const mail = email(b.email); must(!get('SELECT 1 FROM clients WHERE email=?', mail), `You are already with us: use the link we sent, or ring ${setting('phone')}`, 409); const token = id() + id(); run('INSERT INTO clients(id,token,name,email,phone,service,goal,health,at) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), b.service, str(b.goal, 'What would you like to change', 500), str(b.health, 'Conditions and medicines, or write none', 600), now().getTime()); notify(mail, 'Keep a food diary for a few days', `/?diary=${token}`); emit('client.new', { service: b.service }); return { token } })
  const own = (token) => { const c = get('SELECT * FROM clients WHERE token=?', token); must(c, 'Not found', 404); return c }
  const diary = (c) => all('SELECT id, date, meal, ate, feel FROM meals WHERE client=? ORDER BY date DESC, rowid DESC LIMIT 100', c.id)
  const current = (c) => get("SELECT * FROM plans WHERE client=? AND outcome=''", c.id)
  const score = (p) => { const rows = all('SELECT * FROM ticks WHERE plan=?', p.id); const days = Math.min(14, Math.floor((Date.parse(today()) - Date.parse(p.start)) / 86400000) + 1); return { days: Math.max(0, days), firstCount: rows.filter((r) => r.first).length, secondCount: rows.filter((r) => r.second).length, today: rows.find((r) => r.date === today()) ?? null } }
  const planView = (p) => p && { id: p.id, first: p.first, second: p.second, note: p.note, start: p.start, due: addDays(p.start, 14), outcome: p.outcome, ...score(p) }
  const theirs = (c) => ({ practice: setting('practice'), phone: setting('phone'), registration: setting('registration'), today: today(), name: c.name, goal: c.goal, meals: MEALS, diary: diary(c), plan: planView(current(c)) ?? null, past: all("SELECT * FROM plans WHERE client=? AND outcome<>'' ORDER BY rowid DESC", c.id).map(planView), state: c.state })
  const act = (c, b) => tx(() => {
    must(c.state !== 'finished', 'Your sessions have finished', 409)
    if (b.what === 'meal') { must(MEALS.includes(b.meal), 'Which meal?'); const date = day(b.date || today()); must(date <= today() && date >= addDays(today(), -7), 'Within the last week'); must(get('SELECT COUNT(*) n FROM meals WHERE client=? AND date=?', c.id, date).n < 12, 'That day is full', 409); run('INSERT INTO meals VALUES(?,?,?,?,?,?)', id(), c.id, date, b.meal, str(b.ate, 'What did you have', 200), int(b.feel, 'How you felt, 1 to 5', 1, 5)) }
    else if (b.what === 'unmeal') { must(run('DELETE FROM meals WHERE id=? AND client=?', String(b.meal), c.id).changes, 'Not found', 404) }
    else { must(b.what === 'tick', 'Unknown action'); const p = current(c); must(p && p.start <= today(), 'No plan running', 409); run('INSERT INTO ticks VALUES(?,?,?,?) ON CONFLICT(plan,date) DO UPDATE SET first=excluded.first, second=excluded.second', p.id, today(), b.first ? 1 : 0, b.second ? 1 : 0) }
  })

  route('GET', '/api/public/practice', 'anyone', () => ({ practice: setting('practice'), phone: setting('phone'), registration: setting('registration'), currency: setting('currency'), services: SERVICES }))
  route('POST', '/api/public/clients', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return start(body) })
  route('GET', '/api/public/diary/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 120); return theirs(own(params.token)) })
  route('POST', '/api/public/diary/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 80); act(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/practice', 'staff', () => ({ today: today(), currency: setting('currency'), prices: SERVICES, clients: all("SELECT * FROM clients ORDER BY state='finished', at DESC").map(({ token, ...c }) => ({ ...c, diary: diary(c), plan: planView(current(c)) ?? null, past: all("SELECT * FROM plans WHERE client=? AND outcome<>'' ORDER BY rowid DESC", c.id).map(planView) })) }))
  route('POST', '/api/clients/:id', 'staff', ({ params, body, user }) => tx(() => {
    const c = get('SELECT * FROM clients WHERE id=?', params.id); must(c, 'Not found', 404)
    if (body.what === 'plan') { must(c.state !== 'finished', 'Finished', 409); must(!current(c), 'Check in on the current plan first', 409); must(get('SELECT COUNT(DISTINCT date) n FROM meals WHERE client=?', c.id).n >= 3, 'Wait for three days of diary', 409); run('INSERT INTO plans(id,client,first,second,note,start) VALUES(?,?,?,?,?,?)', id(), c.id, str(body.first, 'First change', 160), str(body.second, 'Second change', 160), text(body.note, 600), today()); run("UPDATE clients SET state='active' WHERE id=?", c.id); notify(c.email, 'Your plan: two changes', 'Tick them each day on your page.') }
    else if (body.what === 'checkin') { const p = current(c); must(p, 'No plan running', 409); must(today() >= addDays(p.start, 14), 'The check in is after two weeks', 409); run('UPDATE plans SET outcome=?, checked=? WHERE id=?', str(body.outcome, 'How it went and what next', 600), today(), p.id) }
    else { must(body.what === 'finish' && c.state !== 'finished', 'Unknown action', 409); run("UPDATE plans SET outcome='Finished', checked=? WHERE client=? AND outcome=''", today(), c.id); run("UPDATE clients SET state='finished' WHERE id=?", c.id) }
    audit(user.name, `${body.what} client ${c.id}`)
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'practice_numbers', description: 'Counts of clients and check ins due. No names or health details.', inputSchema: object({}), run: () => ({ clients: get("SELECT COUNT(*) n FROM clients WHERE state<>'finished'").n, checkInsDue: get("SELECT COUNT(*) n FROM plans WHERE outcome='' AND start<=?", addDays(today(), -14)).n }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sorrel Lane Nutrition is running: http://localhost:${await build().listen()}`)
