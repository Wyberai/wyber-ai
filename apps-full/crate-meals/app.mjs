// Crate Meals: cook it in fifteen. Weekly recipe kits with ingredients per
// portion, subscribers choose kits before the cut-off (or get the default),
// the shopping list is added up exactly, and allergens are carried through.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kits(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, minutes INTEGER NOT NULL, allergens TEXT NOT NULL, vegetarian INTEGER NOT NULL, ingredients TEXT NOT NULL, steps TEXT NOT NULL, retired INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS weeks(week TEXT NOT NULL, kit TEXT NOT NULL, PRIMARY KEY(week, kit));
CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, address TEXT NOT NULL, people INTEGER NOT NULL, meals INTEGER NOT NULL, vegetarian INTEGER NOT NULL, avoid TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS choices(sub TEXT NOT NULL, week TEXT NOT NULL, kits TEXT NOT NULL, skipped INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sub, week));
CREATE TABLE IF NOT EXISTS boxes(sub TEXT NOT NULL, week TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, people INTEGER NOT NULL, kits TEXT NOT NULL, total INTEGER NOT NULL, packed TEXT, sent TEXT, PRIMARY KEY(sub, week));
`
// Weeks are named by their Monday.
export function monday(d) { const n = new Date(d + 'T12:00:00Z').getUTCDay(); return addDays(d, -((n + 6) % 7)) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'crate-meals', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3149), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Crate Meals', currency: 'USD', portion: '850', cutoffDay: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM kits').length) for (const [n, a, m, al, v, ing, st] of [['Gochujang noodles', 'Sticky, quick, hot', 15, 'gluten, soya, sesame', 1, 'noodles:100:g\ngochujang:25:g\npak choi:1:head\nsesame seeds:5:g', 'Boil noodles. Fry pak choi. Toss with gochujang.'], ['Lemon chicken orzo', 'One pan', 18, 'gluten', 0, 'chicken thigh:150:g\norzo:80:g\nlemon:0.5:each\nspinach:60:g', 'Brown chicken. Add orzo and stock. Fold in spinach.'], ['Black bean tacos', 'Smoky with lime slaw', 12, 'milk', 1, 'tortillas:3:each\nblack beans:120:g\nred cabbage:80:g\nfeta:30:g\nlime:0.5:each', 'Warm beans with spice. Shred cabbage. Fill.'], ['Miso salmon greens', 'Under the grill', 14, 'fish, soya', 0, 'salmon fillet:1:each\nwhite miso:20:g\ngreen beans:100:g\nrice:75:g', 'Glaze and grill. Steam beans and rice.']]) run('INSERT INTO kits(id,name,about,minutes,allergens,vegetarian,ingredients,steps) VALUES(?,?,?,?,?,?,?,?)', id(), n, a, m, al, v, ing, st)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'portion', 'cutoffDay'] })
  const today = () => isoDay(now())
  // Choices for a week close on the chosen weekday of the week before.
  const cutoff = (week) => addDays(week, -7 + Number(setting('cutoffDay')) - 1)
  const openWeek = () => { let w = addDays(monday(today()), 7); while (today() > cutoff(w)) w = addDays(w, 7); return w }
  const parse = (s) => s.split('\n').map((l) => l.split(':').map((x) => x.trim())).filter((p) => p.length === 3 && p[0] && Number(p[1]) > 0).map(([item, qty, unit]) => ({ item: item.toLowerCase(), qty: Number(qty), unit }))

  const menuFor = (week) => all('SELECT k.* FROM weeks w JOIN kits k ON k.id=w.kit WHERE w.week=? ORDER BY k.name', week)
  // Never give someone a kit that breaks their diet or contains something they avoid.
  const suits = (s, k) => (!s.vegetarian || k.vegetarian) && !s.avoid.split(',').map((x) => x.trim().toLowerCase()).filter((x) => x && x !== 'none').some((a) => `${k.allergens} ${k.ingredients}`.toLowerCase().includes(a))
  const selection = (s, week) => { const c = get('SELECT * FROM choices WHERE sub=? AND week=?', s.id, week); if (c?.skipped) return { skipped: true, kits: [], chosen: true }; const menu = menuFor(week).filter((k) => suits(s, k)); if (c) return { skipped: false, chosen: true, kits: JSON.parse(c.kits).filter((k) => menu.some((m) => m.id === k)) }; return { skipped: false, chosen: false, kits: menu.slice(0, s.meals).map((k) => k.id) } }
  const price = (s, n) => n * s.people * Number(setting('portion'))

  const subscribe = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM subs WHERE email=?', to), 'You are subscribed already: use your link', 409); const token = id() + id(); run('INSERT INTO subs(id,token,name,email,address,people,meals,vegetarian,avoid) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.address, 'Address', 200), int(b.people, 'People', 1, 8), int(b.meals, 'Meals a week', 2, 5), b.vegetarian ? 1 : 0, str(b.avoid || 'none', 'Avoid', 120)); notify(to, `Welcome to ${setting('company')}`, `/?me=${token}`); emit('subscriber.joined', {}); return { token } }
  const choose = (s, b) => tx(() => { const week = String(b.week); must(week === monday(week) && week >= openWeek(), 'Choices have closed for that week', 409); const skipped = b.skip ? 1 : 0; let kits = []; if (!skipped) { kits = [...new Set(Array.isArray(b.kits) ? b.kits.map(String) : [])]; must(kits.length === s.meals, `Choose ${s.meals}`); const menu = menuFor(week); for (const k of kits) { const m = menu.find((x) => x.id === k); must(m, 'Not on that week’s menu', 404); must(suits(s, m), `${m.name} does not suit your diet`, 409) } } run('INSERT INTO choices VALUES(?,?,?,?) ON CONFLICT(sub,week) DO UPDATE SET kits=excluded.kits, skipped=excluded.skipped', s.id, week, JSON.stringify(kits), skipped) })
  // After the cut-off the week is frozen into boxes, so later edits change nothing.
  const lock = (week, user) => tx(() => { must(week === monday(week), 'Weeks start on Monday'); must(today() > cutoff(week), `Choices are open until ${cutoff(week)}`, 409); must(!get('SELECT 1 FROM boxes WHERE week=?', week), 'Already locked', 409); must(menuFor(week).length, 'No menu for that week', 409); let made = 0; const short = []; for (const s of all("SELECT * FROM subs WHERE state='active'")) { const sel = selection(s, week); if (sel.skipped) continue; if (sel.kits.length < s.meals) short.push(s.name); if (!sel.kits.length) continue; run('INSERT INTO boxes(sub,week,name,address,people,kits,total) VALUES(?,?,?,?,?,?,?)', s.id, week, s.name, s.address, s.people, JSON.stringify(sel.kits), price(s, sel.kits.length)); made++ } audit(user.name, `locked ${week}: ${made} boxes`); emit('week.locked', { week, boxes: made }); return { made, short } })
  const boxes = (week) => all('SELECT * FROM boxes WHERE week=? ORDER BY name', week).map((b) => ({ ...b, kits: JSON.parse(b.kits).map((k) => { const x = get('SELECT name, allergens FROM kits WHERE id=?', k); return { id: k, ...x } }) }))
  const shopping = (week) => { const sum = new Map(); for (const b of all('SELECT * FROM boxes WHERE week=?', week)) for (const kid of JSON.parse(b.kits)) for (const i of parse(get('SELECT ingredients FROM kits WHERE id=?', kid).ingredients)) { const key = `${i.item}|${i.unit}`; sum.set(key, (sum.get(key) ?? 0) + i.qty * b.people) } return [...sum].map(([k, qty]) => { const [item, unit] = k.split('|'); return { item, unit, qty: Math.round(qty * 100) / 100 } }).sort((a, b) => a.item.localeCompare(b.item)) }

  route('GET', '/api/kitchen', 'staff', ({ query }) => { const week = query.week ? monday(String(query.week)) : openWeek(); return { week, open: openWeek(), cutoff: cutoff(week), locked: !!get('SELECT 1 FROM boxes WHERE week=?', week), currency: setting('currency'), kits: all('SELECT * FROM kits ORDER BY retired, name'), menu: menuFor(week).map((k) => k.id), boxes: boxes(week), shopping: shopping(week), subscribers: all('SELECT id, name, email, people, meals, vegetarian, avoid, state FROM subs ORDER BY name') } })
  route('POST', '/api/weeks', 'staff', ({ body, user }) => tx(() => { const week = monday(String(body.week)); must(week >= openWeek(), 'That week has closed', 409); const kits = [...new Set(Array.isArray(body.kits) ? body.kits.map(String) : [])]; must(kits.length >= 2, 'Offer at least two kits'); for (const k of kits) must(get('SELECT 1 FROM kits WHERE id=? AND retired=0', k), 'Unknown or retired kit', 404); run('DELETE FROM weeks WHERE week=?', week); for (const k of kits) run('INSERT INTO weeks VALUES(?,?)', week, k); audit(user.name, `menu for ${week}`) }))
  route('POST', '/api/kits', 'owner', ({ body }) => { const ing = str(body.ingredients, 'Ingredients', 2000); must(parse(ing).length === ing.split('\n').filter((l) => l.trim()).length, 'One ingredient a line, as name:amount:unit'); run('INSERT INTO kits(id,name,about,minutes,allergens,vegetarian,ingredients,steps,retired) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, minutes=excluded.minutes, allergens=excluded.allergens, vegetarian=excluded.vegetarian, ingredients=excluded.ingredients, steps=excluded.steps, retired=excluded.retired', id(), str(body.name, 'Kit', 60), str(body.about, 'About', 120), int(body.minutes, 'Minutes', 5, 90), str(body.allergens || 'none', 'Allergens', 120), body.vegetarian ? 1 : 0, ing, str(body.steps, 'Method', 2000), body.retired ? 1 : 0) })
  route('POST', '/api/lock', 'staff', ({ body, user }) => lock(monday(String(body.week)), user))
  route('POST', '/api/boxes/:sub', 'staff', ({ params, body, user }) => { const week = String(body.week); must(['packed', 'sent'].includes(body.step), 'packed or sent'); const b = get('SELECT * FROM boxes WHERE sub=? AND week=?', params.sub, week); must(b, 'Box not found', 404); must(body.step === 'packed' ? !b.packed : b.packed && !b.sent, body.step === 'sent' ? 'Pack it first' : 'Already packed', 409); run(`UPDATE boxes SET ${body.step === 'packed' ? 'packed' : 'sent'}=? WHERE sub=? AND week=?`, today(), params.sub, week); audit(user.name, `box ${body.step}`) })

  const publicKit = ({ retired, ingredients, ...k }) => ({ ...k, ingredients: parse(ingredients).map((i) => i.item) })
  route('GET', '/api/public/menu', 'anyone', () => { const week = openWeek(); return { company: setting('company'), currency: setting('currency'), portion: Number(setting('portion')), week, cutoff: cutoff(week), kits: menuFor(week).map(publicKit) } })
  route('POST', '/api/public/subscribe', 'anyone', ({ body, req }) => { limit('crate:' + req.socket.remoteAddress, 8); return subscribe(body) })
  const byToken = (t) => { const s = get('SELECT * FROM subs WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const view = (s) => ({ company: setting('company'), currency: setting('currency'), name: s.name, state: s.state, people: s.people, meals: s.meals, weeks: [0, 7].map((n) => { const week = addDays(openWeek(), n); const sel = selection(s, week); return { week, cutoff: cutoff(week), ...sel, total: price(s, sel.kits.length), menu: menuFor(week).map((k) => ({ ...publicKit(k), suits: suits(s, k) })) } }), past: boxes_(s.id) })
  const boxes_ = (sid) => all('SELECT week, people, kits, total, sent FROM boxes WHERE sub=? ORDER BY week DESC LIMIT 4', sid).map((b) => ({ ...b, kits: JSON.parse(b.kits).map((k) => get('SELECT name, steps, ingredients FROM kits WHERE id=?', k)).map((k) => ({ name: k.name, steps: k.steps, ingredients: parse(k.ingredients).map((i) => `${Math.round(i.qty * b.people * 100) / 100} ${i.unit} ${i.item}`) })) }))
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const s = byToken(params.token); if (body.action === 'choose') { must(s.state === 'active', 'Resume first', 409); choose(s, body) } else { must(['pause', 'resume'].includes(body.action), 'Unknown action'); run('UPDATE subs SET state=? WHERE id=?', body.action === 'pause' ? 'paused' : 'active', s.id) } return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'this_weeks_menu', description: 'Kits offered for the week now open, with allergens and time', inputSchema: object({}), run: () => menuFor(openWeek()).map((k) => ({ name: k.name, minutes: k.minutes, allergens: k.allergens, vegetarian: !!k.vegetarian })) },
    { name: 'shopping_list', description: 'Total ingredients for a locked week (Monday, YYYY-MM-DD)', inputSchema: object({ week: { type: 'string' } }, ['week']), run: (a) => shopping(monday(String(a.week))) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Crate Meals is running: http://localhost:${await build().listen()}`)
