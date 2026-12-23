// Mealmate: warm lunches brought round. Each person has a diet, allergies, the
// days they are fed and someone to ring. The day's round is in street order,
// every drop is recorded, and a missed door raises a welfare call.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS meals(id TEXT PRIMARY KEY, weekday INTEGER NOT NULL, name TEXT NOT NULL, allergens TEXT NOT NULL, soft INTEGER NOT NULL, vegetarian INTEGER NOT NULL, UNIQUE(weekday, name));
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, stop INTEGER NOT NULL, phone TEXT NOT NULL, days TEXT NOT NULL, diet TEXT NOT NULL, allergies TEXT NOT NULL, door TEXT NOT NULL, contact TEXT NOT NULL, contact_email TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS skips(client TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(client, date));
CREATE TABLE IF NOT EXISTS drops(client TEXT NOT NULL, date TEXT NOT NULL, meal TEXT NOT NULL, state TEXT NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL, followed TEXT NOT NULL DEFAULT '', PRIMARY KEY(client, date));
`
export const DIETS = ['any', 'vegetarian', 'soft']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'mealmate-senior', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3139), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { service: 'Mealmate', currency: 'USD', cutoff: '9' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM meals').length) for (const [w, n, a, s, v] of [[1, 'Shepherd’s pie and greens', 'milk', 1, 0], [1, 'Cheese and leek bake', 'milk, gluten', 1, 1], [2, 'Chicken and dumplings', 'gluten', 0, 0], [2, 'Lentil cottage pie', '', 1, 1], [3, 'Fish pie', 'fish, milk', 1, 0], [3, 'Vegetable curry and rice', '', 0, 1], [4, 'Sausage and mash', 'gluten, milk', 0, 0], [4, 'Macaroni cheese', 'milk, gluten', 1, 1], [5, 'Beef stew', '', 1, 0], [5, 'Mushroom risotto', 'milk', 1, 1]]) run('INSERT INTO meals VALUES(?,?,?,?,?,?)', id(), w, n, a, s, v)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['service', 'currency', 'cutoff'] })
  const today = () => isoDay(now())
  const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay()
  const wheat = (a) => a.toLowerCase().split(',').map((x) => x.trim()).filter((x) => x && x !== 'none')

  // Pick a dish that fits the diet and contains none of their allergens; if there is none, say so.
  const mealFor = (c, date) => all('SELECT * FROM meals WHERE weekday=? ORDER BY vegetarian, name', weekday(date)).find((m) => (c.diet !== 'vegetarian' || m.vegetarian) && (c.diet !== 'soft' || m.soft) && !wheat(c.allergies).some((a) => m.allergens.toLowerCase().includes(a))) ?? null
  const due = (c, date) => c.state === 'active' && c.days.split(',').includes(String(weekday(date))) && !get('SELECT 1 FROM skips WHERE client=? AND date=?', c.id, date)
  const roundFor = (date) => all('SELECT * FROM clients ORDER BY stop, address').filter((c) => due(c, date) || get('SELECT 1 FROM drops WHERE client=? AND date=?', c.id, date)).map(({ token, contact_email, price, ...c }) => ({ ...c, meal: mealFor(c, date)?.name ?? null, drop: get('SELECT state, note, who, at, followed FROM drops WHERE client=? AND date=?', c.id, date) ?? null }))
  const client = (cid) => { const c = get('SELECT * FROM clients WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }

  const save = (b) => { const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number))].filter((d) => d >= 1 && d <= 5).sort(); must(days.length, 'Choose at least one weekday'); must(DIETS.includes(b.diet), 'Diet'); const vals = [str(b.name, 'Name', 60), str(b.address, 'Address', 120), int(b.stop, 'Order on the round', 1, 999), str(b.phone, 'Phone', 30), days.join(','), b.diet, str(b.allergies, 'Allergies (write none if none)', 120), text(b.door, 200), str(b.contact, 'Who to ring', 80), email(b.contact_email), int(b.price, 'Price a meal', 0, 1e6)]; if (b.id) { client(b.id); run('UPDATE clients SET name=?, address=?, stop=?, phone=?, days=?, diet=?, allergies=?, door=?, contact=?, contact_email=?, price=? WHERE id=?', ...vals, b.id) } else { const token = id() + id(); run('INSERT INTO clients(id,token,name,address,stop,phone,days,diet,allergies,door,contact,contact_email,price) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ...vals); notify(vals[9], `${vals[0]} is on the ${setting('service')} round`, `/?family=${token}`) } }
  const drop = (cid, b, user) => tx(() => { const c = client(cid), date = today(); must(due(c, date), 'Not on the round today', 409); const meal = mealFor(c, date); must(['eaten in', 'left safely', 'no answer'].includes(b.state), 'Say what happened'); must(b.state === 'no answer' || meal, 'No safe dish for this person today', 409); run('INSERT INTO drops(client,date,meal,state,note,who,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(client,date) DO UPDATE SET state=excluded.state, note=excluded.note, who=excluded.who, at=excluded.at', c.id, date, meal?.name ?? '', b.state, text(b.note, 200), user.name, `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`); if (b.state === 'no answer') { notify(c.contact_email, `No answer at ${c.name}'s door today`, `Please check on them. ${b.note ?? ''}`); emit('door.no_answer', { stop: c.stop }) } audit(user.name, `stop ${c.stop}: ${b.state}`) })
  const month = (m) => all('SELECT id, name, price, contact FROM clients ORDER BY name').map((c) => { const n = get("SELECT COUNT(*) n FROM drops WHERE client=? AND date LIKE ? AND state<>'no answer'", c.id, m + '%').n; return { name: c.name, contact: c.contact, meals: n, total: n * c.price } })

  route('GET', '/api/round', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); const round = roundFor(date); return { today: today(), date, currency: setting('currency'), round, welfare: all("SELECT d.client, d.date, d.at, d.note, c.name, c.phone, c.contact, c.address FROM drops d JOIN clients c ON c.id=d.client WHERE d.state='no answer' AND d.followed='' ORDER BY d.date"), kitchen: Object.entries(round.reduce((t, c) => { const k = c.meal ?? 'NO SAFE DISH'; t[k] = (t[k] ?? 0) + 1; return t }, {})).map(([name, n]) => ({ name, n })) } })
  route('GET', '/api/clients', 'staff', () => ({ currency: setting('currency'), clients: all('SELECT * FROM clients ORDER BY stop').map(({ token, ...c }) => ({ ...c, link: token })), meals: all('SELECT * FROM meals ORDER BY weekday, name') }))
  route('POST', '/api/clients', 'staff', ({ body }) => save(body))
  route('POST', '/api/meals', 'owner', ({ body }) => run('INSERT INTO meals VALUES(?,?,?,?,?,?) ON CONFLICT(weekday,name) DO UPDATE SET allergens=excluded.allergens, soft=excluded.soft, vegetarian=excluded.vegetarian', id(), int(body.weekday, 'Weekday', 1, 5), str(body.name, 'Dish', 60), text(body.allergens, 80), body.soft ? 1 : 0, body.vegetarian ? 1 : 0))
  route('POST', '/api/drops/:client', 'staff', ({ params, body, user }) => drop(params.client, body, user))
  route('POST', '/api/welfare/:client', 'staff', ({ params, body, user }) => { const r = run("UPDATE drops SET followed=? WHERE client=? AND date=? AND state='no answer' AND followed=''", `${str(body.outcome, 'What happened', 200)} (${user.name})`, params.client, day(body.date)); must(r.changes, 'Already followed up', 409); audit(user.name, 'welfare call') })
  route('GET', '/api/statement', 'owner', ({ query }) => month(/^\d{4}-\d\d$/.test(query.month) ? query.month : today().slice(0, 7)))

  const byToken = (t) => { const c = get('SELECT * FROM clients WHERE token=?', t); must(c, 'That link does not work', 404); return c }
  const upcoming = (c) => Array.from({ length: 14 }, (_, i) => addDays(today(), i)).filter((d) => c.days.split(',').includes(String(weekday(d)))).map((date) => ({ date, meal: mealFor(c, date)?.name ?? null, skipped: !!get('SELECT 1 FROM skips WHERE client=? AND date=?', c.id, date), drop: get('SELECT state, at FROM drops WHERE client=? AND date=?', c.id, date) ?? null, locked: date < today() || (date === today() && now().getHours() >= Number(setting('cutoff'))) }))
  const view = (c) => ({ service: setting('service'), currency: setting('currency'), name: c.name, diet: c.diet, allergies: c.allergies, price: c.price, days: upcoming(c), month: month(today().slice(0, 7)).find((m) => m.name === c.name && m.contact === c.contact) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body, req }) => { limit('meal:' + req.socket.remoteAddress, 40); const c = byToken(params.token), date = day(body.date); const d = upcoming(c).find((x) => x.date === date); must(d && !d.locked, `Changes close at ${setting('cutoff')}:00 on the day; please ring`, 409); if (body.skip) run('INSERT OR IGNORE INTO skips VALUES(?,?)', c.id, date); else run('DELETE FROM skips WHERE client=? AND date=?', c.id, date); return view(byToken(params.token)) })
  route('GET', '/api/public/menu', 'anyone', () => ({ service: setting('service'), meals: all('SELECT weekday, name, allergens, soft, vegetarian FROM meals ORDER BY weekday, name') }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'kitchen_count', description: 'How many of each dish to cook on a day', inputSchema: object({ date: { type: 'string' } }), run: (a) => roundFor(a.date ? day(a.date) : today()).reduce((t, c) => { const k = c.meal ?? 'NO SAFE DISH'; t[k] = (t[k] ?? 0) + 1; return t }, {}) },
    { name: 'round_progress', description: 'How far the round has got, without personal details', inputSchema: object({}), run: () => { const r = roundFor(today()); return { stops: r.length, done: r.filter((c) => c.drop).length, no_answer: r.filter((c) => c.drop?.state === 'no answer').length } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Mealmate is running: http://localhost:${await build().listen()}`)
