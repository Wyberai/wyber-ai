// Maple Court Residences: later living with your own front door. Lunch visits,
// flats with monthly charges and extras, a waiting list by flat type, and for
// residents a daily "all well" check and lunch sign-up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS homes(code TEXT PRIMARY KEY, type TEXT NOT NULL, monthly INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, age INTEGER NOT NULL, type TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'visit', visit TEXT, guests INTEGER NOT NULL DEFAULT 1, diet TEXT NOT NULL DEFAULT '', home TEXT REFERENCES homes(code), extras TEXT NOT NULL DEFAULT '', joined INTEGER NOT NULL, kin TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS lunches(person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, date TEXT NOT NULL, choice TEXT NOT NULL, PRIMARY KEY(person, date));
CREATE TABLE IF NOT EXISTS well(person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, date TEXT NOT NULL, by_ TEXT NOT NULL, PRIMARY KEY(person, date));
CREATE TABLE IF NOT EXISTS menu(date TEXT PRIMARY KEY, main TEXT NOT NULL, other TEXT NOT NULL);
`
const HOMES = [['G1', 'One bed', 98000], ['G2', 'One bed', 98000], ['U1', 'One bed', 92000], ['U2', 'Two bed', 135000], ['U3', 'Two bed', 135000], ['B1', 'Bungalow', 162000]]
export const TYPES = ['One bed', 'Two bed', 'Bungalow']
export const EXTRAS = { 'Care add-on': 24000, 'Dining plan': 18000, 'Parking bay': 3500 }
const MIN_AGE = 60
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'maple-court-residences', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3356), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { court: 'Maple Court Residences', currency: 'GBP', phone: '01234 000000', deadline: '10' }); if (!get('SELECT 1 FROM homes LIMIT 1')) for (const x of HOMES) run('INSERT INTO homes VALUES(?,?,?)', ...x) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['court', 'currency', 'phone', 'deadline'] })
  const today = () => isoDay(now())
  const free = (type) => all("SELECT * FROM homes WHERE type=? AND code NOT IN (SELECT home FROM people WHERE home IS NOT NULL AND state IN ('offered','resident')) ORDER BY code", type)
  const visitDays = () => { const out = []; for (let i = 2; out.length < 8 && i < 40; i++) { const d = addDays(today(), i); if (![2, 4].includes(new Date(d + 'T12:00:00').getDay())) continue; if (get("SELECT COALESCE(SUM(guests),0) n FROM people WHERE visit=? AND state='visit'", d).n < 6) out.push(d) } return out }
  const person = (pid) => { const p = get('SELECT * FROM people WHERE id=?', String(pid)); must(p, 'Not found', 404); return p }
  const charges = (p) => { const x = p.home ? get('SELECT monthly FROM homes WHERE code=?', p.home) : null; const extras = p.extras ? p.extras.split(',') : []; return x ? x.monthly + extras.reduce((n, e) => n + EXTRAS[e], 0) : null }
  const enquire = (b) => tx(() => { must(TYPES.includes(b.type), 'Which sort of home?'); const guests = int(b.guests || 1, 'Coming to lunch', 1, 3); must(visitDays().includes(b.visit) && get("SELECT COALESCE(SUM(guests),0) n FROM people WHERE visit=? AND state='visit'", b.visit).n + guests <= 6, 'Lunch is full that day', 409); const age = int(b.age, 'Age', 18, 120); must(age >= MIN_AGE, `Residents are ${MIN_AGE} or over`); const token = id() + id(), mail = email(b.email); run('INSERT INTO people(id,token,name,email,phone,age,type,visit,guests,diet,joined,kin) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Name of the person moving', 80), mail, str(b.phone, 'Phone', 30), age, b.type, b.visit, guests, text(b.diet, 200), now().getTime(), text(b.kin, 80)); notify(mail, `Come for lunch on ${b.visit}`, 'Arrive at half past twelve. View the flats after.'); emit('visit.booked', { date: b.visit }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = person(pid)
    if (b.what === 'wait') { must(p.state === 'visit' || p.state === 'declined', 'Not now', 409); run("UPDATE people SET state='waiting', visit=NULL WHERE id=?", p.id) }
    else if (b.what === 'offer') { must(['visit', 'waiting'].includes(p.state), 'Not now', 409); must(free(p.type).some((x) => x.code === b.home), 'That home is not free', 409); if (p.state === 'waiting') { const first = get("SELECT id, name FROM people WHERE state='waiting' AND type=? ORDER BY joined, rowid LIMIT 1", p.type); must(first.id === p.id, `${first.name} has waited longer`, 409) } run("UPDATE people SET state='offered', home=?, visit=NULL WHERE id=?", b.home, p.id); notify(p.email, `${b.home} can be yours`, 'See the monthly charge on your page.') }
    else if (b.what === 'move') { must(p.state === 'accepted', 'They have not accepted', 409); run("UPDATE people SET state='resident' WHERE id=?", p.id) }
    else if (b.what === 'leave') { must(p.state === 'resident', 'Not a resident', 409); run("UPDATE people SET state='left', home=NULL WHERE id=?", p.id); run('DELETE FROM lunches WHERE person=? AND date>=?', p.id, today()) }
    else { must(b.what === 'well', 'Unknown action'); must(p.state === 'resident', 'Not a resident', 409); run('INSERT OR IGNORE INTO well VALUES(?,?,?)', p.id, today(), user.name) }
    audit(user.name, `${b.what} ${p.name}`)
  })
  const own = (token) => { const p = get('SELECT * FROM people WHERE token=?', token); must(p, 'Not found', 404); return p }
  const open = (date) => date > today() || (date === today() && now().getHours() < Number(setting('deadline')))
  const theirs = (p) => ({ court: setting('court'), phone: setting('phone'), currency: setting('currency'), today: today(), name: p.name, type: p.type, state: p.state, visit: p.visit, home: p.home, monthly: charges(p), extras: p.extras ? p.extras.split(',') : [], prices: EXTRAS, well: !!get('SELECT 1 FROM well WHERE person=? AND date=?', p.id, today()), menu: p.state === 'resident' ? all('SELECT * FROM menu WHERE date>=? ORDER BY date LIMIT 7', today()).map((m) => ({ ...m, open: open(m.date), choice: get('SELECT choice FROM lunches WHERE person=? AND date=?', p.id, m.date)?.choice ?? '' })) : [] })

  route('GET', '/api/public/court', 'anyone', () => ({ court: setting('court'), phone: setting('phone'), currency: setting('currency'), types: TYPES.map((t) => ({ type: t, from: Math.min(...all('SELECT monthly FROM homes WHERE type=?', t).map((x) => x.monthly)), free: free(t).length })), extras: EXTRAS, visits: visitDays() }))
  route('POST', '/api/public/people', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/person/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/person/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 60); const p = own(params.token); tx(() => {
    if (body.what === 'accept' || body.what === 'decline') { must(p.state === 'offered', 'No offer open', 409); run('UPDATE people SET state=?, home=? WHERE id=?', body.what === 'accept' ? 'accepted' : 'declined', body.what === 'accept' ? p.home : null, p.id); emit('offer.answered', { answer: body.what }) }
    else if (body.what === 'extras') { must(['accepted', 'resident'].includes(p.state), 'Accept a home first', 409); const list = Array.isArray(body.extras) ? body.extras : []; must(list.every((e) => Object.hasOwn(EXTRAS, e)), 'Unknown extra'); run('UPDATE people SET extras=? WHERE id=?', [...new Set(list)].join(','), p.id) }
    else if (body.what === 'well') { must(p.state === 'resident', 'For residents', 409); run('INSERT OR IGNORE INTO well VALUES(?,?,?)', p.id, today(), 'self') }
    else { must(body.what === 'lunch' && p.state === 'resident', 'Unknown action'); const date = day(body.date); const m = get('SELECT * FROM menu WHERE date=?', date); must(m && open(date), 'Lunch is closed for that day', 409); if (!body.choice) run('DELETE FROM lunches WHERE person=? AND date=?', p.id, date); else { must([m.main, m.other].includes(body.choice), 'Pick from the menu'); run('INSERT INTO lunches VALUES(?,?,?) ON CONFLICT(person,date) DO UPDATE SET choice=excluded.choice', p.id, date, body.choice) } }
  }); return theirs(own(params.token)) })
  route('GET', '/api/warden', 'staff', () => { const t = today(); return { today: t, currency: setting('currency'), people: all("SELECT * FROM people WHERE state<>'left' ORDER BY joined").map(({ token, ...p }) => ({ ...p, monthly: charges(p), freeHomes: ['visit', 'waiting'].includes(p.state) ? free(p.type).map((x) => x.code) : [], well: get('SELECT by_ FROM well WHERE person=? AND date=?', p.id, t)?.by_ ?? null })), lunch: all('SELECT l.choice, p.name, p.home, p.diet FROM lunches l JOIN people p ON p.id=l.person WHERE l.date=? ORDER BY l.choice, p.name', t), visitors: all("SELECT name, guests, diet FROM people WHERE state='visit' AND visit=?", t), menu: all('SELECT * FROM menu WHERE date>=? ORDER BY date LIMIT 7', t) } })
  route('POST', '/api/people/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/menu', 'staff', ({ body }) => { const date = day(body.date); must(date >= today(), 'Not in the past'); run('INSERT INTO menu VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET main=excluded.main, other=excluded.other', date, str(body.main, 'Main', 80), str(body.other, 'Alternative', 80)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'homes_free', description: 'Homes free by type and lunch visit days. No resident details.', inputSchema: object({}), run: () => ({ free: TYPES.map((t) => ({ type: t, free: free(t).length })), lunch_visits: visitDays() }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Maple Court Residences is running: http://localhost:${await build().listen()}`)
