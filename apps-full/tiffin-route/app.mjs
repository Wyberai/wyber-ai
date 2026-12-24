// Tiffin Route: home food on a monthly plan. Subscribers pay for meals, can
// pause days before a cut-off (which are credited, not lost), cooks see the
// count for each day, riders get an ordered route and tins are tracked back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, meals INTEGER NOT NULL, price INTEGER NOT NULL, capacity INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS menus(date TEXT NOT NULL, plan TEXT NOT NULL, dishes TEXT NOT NULL, PRIMARY KEY(date, plan));
CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, area TEXT NOT NULL, stop INTEGER NOT NULL DEFAULT 999, plan TEXT NOT NULL, starts TEXT NOT NULL, left INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', ended INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS pauses(sub TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(sub, date));
CREATE TABLE IF NOT EXISTS drops(sub TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, tins_back INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sub, date));
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, sub TEXT NOT NULL, amount INTEGER NOT NULL, meals INTEGER NOT NULL, date TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tiffin-route', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3155), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { kitchen: 'Tiffin Route', currency: 'USD', cutoff: '21:00', restDay: '0', areas: 'Old Town, Riverside, Station Road' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM plans').length) for (const [n, a, m, p, c] of [['Lunch, vegetarian', 'Dal, sabzi, rice, roti', 24, 12000, 60], ['Lunch, chicken twice a week', 'As vegetarian, with chicken Tue and Fri', 24, 14400, 30], ['Trial week', 'Six lunches to see if you like us', 6, 3300, 15]]) run('INSERT INTO plans(id,name,about,meals,price,capacity) VALUES(?,?,?,?,?,?)', id(), n, a, m, p, c)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['kitchen', 'currency', 'cutoff', 'restDay', 'areas'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const rest = (d) => String(new Date(d + 'T12:00:00Z').getUTCDay()) === setting('restDay')
  // Changes for a day close the evening before.
  const firstOpen = () => addDays(today(), clock() < setting('cutoff') ? 1 : 2)
  const areas = () => setting('areas').split(',').map((s) => s.trim()).filter(Boolean)
  const paused = (s, date) => !!get('SELECT 1 FROM pauses WHERE sub=? AND date=?', s.id, date)
  const active = (planId) => get('SELECT COUNT(*) n FROM subs WHERE plan=? AND ended=0', planId).n
  const plans = () => all('SELECT * FROM plans WHERE off=0 ORDER BY price').map((p) => ({ ...p, open: active(p.id) < p.capacity }))
  const due = (date) => (rest(date) ? [] : all('SELECT * FROM subs WHERE ended=0 AND left>0 AND starts<=? ORDER BY area, stop, name', date).filter((s) => !paused(s, date) && !get('SELECT 1 FROM drops WHERE sub=? AND date=?', s.id, date)))

  const sub = (sid) => { const s = get('SELECT * FROM subs WHERE id=?', String(sid)); must(s, 'Subscriber not found', 404); return s }
  const join_ = (b) => tx(() => { const p = plans().find((x) => x.id === b.plan); must(p, 'Plan not found', 404); must(p.open, `${p.name} is full`, 409); const area = areas().find((a) => a === b.area); must(area, 'We do not deliver there yet'); const token = id() + id(), to = email(b.email); const starts = b.starts ? day(b.starts, 'Start date') : firstOpen(); must(starts >= firstOpen() && starts <= addDays(today(), 60), `The earliest start is ${firstOpen()}`); run('INSERT INTO subs(id,token,name,email,phone,address,area,plan,starts,notes) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), area, p.id, starts, text(b.notes, 200)); notify(to, `Your ${p.name} plan`, `Pay ${p.meals} meals to start. /?me=${token}`); emit('subscriber.joined', { plan: p.name }); return { token } })
  const pay = (sid, b, user) => tx(() => { const s = sub(sid); must(!s.ended, 'They have left', 409); const p = get('SELECT * FROM plans WHERE id=?', s.plan); const amount = int(b.amount ?? p.price, 'Amount', 1, 1e8), meals = int(b.meals ?? p.meals, 'Meals', 1, 100); run('INSERT INTO payments VALUES(?,?,?,?,?)', id(), s.id, amount, meals, today()); run('UPDATE subs SET left=left+? WHERE id=?', meals, s.id); audit(user.name, `payment from ${s.name}`) })
  const setPause = (s, b) => tx(() => { const from = day(b.from, 'From'), to = b.to ? day(b.to, 'To') : from; must(from >= firstOpen(), `Too late to change before ${firstOpen()}`, 409); must(to >= from && to <= addDays(from, 45), 'Pause up to 45 days at a time'); for (let d = from; d <= to; d = addDays(d, 1)) { if (b.resume) run('DELETE FROM pauses WHERE sub=? AND date=?', s.id, d); else run('INSERT OR IGNORE INTO pauses VALUES(?,?)', s.id, d) } })
  // A meal is used only when it is delivered. A missed door still costs the meal: it was cooked.
  const drop = (sid, b, user) => tx(() => { const s = sub(sid); const date = today(); must(['delivered', 'not home'].includes(b.state), 'delivered or not home'); must(due(date).some((x) => x.id === s.id), 'Not on today’s route', 409); const back = int(b.tins_back || 0, 'Tins back', 0, 10); run('INSERT INTO drops VALUES(?,?,?,?)', s.id, date, b.state, back); run('UPDATE subs SET left=left-1 WHERE id=?', s.id); if (s.left - 1 === 3) notify(s.email, 'Three meals left on your plan', `Top up to keep lunch coming. /?me=${s.token}`); audit(user.name, `${s.name} ${b.state}`) })
  const tinsOut = (sid) => get('SELECT COUNT(*)-COALESCE(SUM(tins_back),0) n FROM drops WHERE sub=?', sid).n

  route('GET', '/api/kitchen', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); const list = due(date); return { today: today(), date, rest: rest(date), currency: setting('currency'), plans: all('SELECT * FROM plans ORDER BY price').map((p) => ({ ...p, subscribers: active(p.id), cook: list.filter((s) => s.plan === p.id).length, dishes: get('SELECT dishes FROM menus WHERE date=? AND plan=?', date, p.id)?.dishes ?? '' })), route: list.map(({ token, ...s }) => ({ ...s, tins_out: tinsOut(s.id), plan_name: get('SELECT name FROM plans WHERE id=?', s.plan).name })), done: all('SELECT d.*, s.name, s.area FROM drops d JOIN subs s ON s.id=d.sub WHERE d.date=?', date), subs: all('SELECT s.id, s.name, s.phone, s.area, s.address, s.stop, s.left, s.ended, p.name plan_name FROM subs s JOIN plans p ON p.id=s.plan ORDER BY s.ended, s.left, s.name').map((s) => ({ ...s, tins_out: tinsOut(s.id) })) } })
  route('POST', '/api/drops/:sub', 'staff', ({ params, body, user }) => drop(params.sub, body, user))
  route('POST', '/api/subs/:id/pay', 'staff', ({ params, body, user }) => pay(params.id, body, user))
  route('POST', '/api/subs/:id/stop', 'staff', ({ params, body }) => { run('UPDATE subs SET stop=? WHERE id=?', int(body.stop, 'Stop number', 1, 999), sub(params.id).id) })
  route('POST', '/api/subs/:id/end', 'staff', ({ params, user }) => { const s = sub(params.id); must(!s.ended, 'Already ended', 409); run('UPDATE subs SET ended=1 WHERE id=?', s.id); audit(user.name, `${s.name} ended with ${s.left} meals unused`); return { unused: s.left } })
  route('POST', '/api/menus', 'staff', ({ body }) => { const date = day(body.date); must(get('SELECT 1 FROM plans WHERE id=?', String(body.plan)), 'Plan not found', 404); run('INSERT INTO menus VALUES(?,?,?) ON CONFLICT(date,plan) DO UPDATE SET dishes=excluded.dishes', date, String(body.plan), str(body.dishes, 'Dishes', 200)) })
  route('POST', '/api/plans', 'owner', ({ body }) => { run('INSERT INTO plans(id,name,about,meals,price,capacity,off) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, meals=excluded.meals, price=excluded.price, capacity=excluded.capacity, off=excluded.off', id(), str(body.name, 'Plan', 60), str(body.about, 'About', 160), int(body.meals, 'Meals', 1, 100), int(body.price, 'Price', 0, 1e8), int(body.capacity, 'Places', 0, 10000), body.off ? 1 : 0) })

  const week = (planId) => Array.from({ length: 6 }, (_, i) => addDays(today(), i)).filter((d) => !rest(d)).map((date) => ({ date, dishes: get('SELECT dishes FROM menus WHERE date=? AND plan=?', date, planId)?.dishes ?? '' }))
  route('GET', '/api/public/plans', 'anyone', () => ({ kitchen: setting('kitchen'), currency: setting('currency'), areas: areas(), first: firstOpen(), plans: plans().map(({ capacity, off, ...p }) => ({ ...p, week: week(p.id) })) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('tiffin:' + req.socket.remoteAddress, 8); return join_(body) })
  const byToken = (t) => { const s = get('SELECT * FROM subs WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const view = (s) => ({ kitchen: setting('kitchen'), currency: setting('currency'), name: s.name, plan: get('SELECT name FROM plans WHERE id=?', s.plan).name, left: s.left, ended: !!s.ended, starts: s.starts, first: firstOpen(), cutoff: setting('cutoff'), tins_out: tinsOut(s.id), paused: all('SELECT date FROM pauses WHERE sub=? AND date>=? ORDER BY date', s.id, today()).map((p) => p.date), week: week(s.plan), history: all('SELECT date, state FROM drops WHERE sub=? ORDER BY date DESC LIMIT 14', s.id), payments: all('SELECT date, amount, meals FROM payments WHERE sub=? ORDER BY rowid DESC LIMIT 5', s.id) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const s = byToken(params.token); must(!s.ended, 'This plan has ended', 409); setPause(s, body); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'cook_count', description: 'Meals to cook per plan on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => { const list = due(day(a.date)); return all('SELECT id, name FROM plans').map((p) => ({ plan: p.name, meals: list.filter((s) => s.plan === p.id).length })) } },
    { name: 'running_low', description: 'How many subscribers have three meals or fewer', inputSchema: object({}), run: () => ({ subscribers: get('SELECT COUNT(*) n FROM subs WHERE ended=0 AND left<=3').n }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tiffin Route is running: http://localhost:${await build().listen()}`)
