// Ember Oven Company: wood fired ovens built to stay. A planner that sizes the
// oven and checks the space, a site advice note, stages from deposit to firing
// lesson, and a curing timetable so the first fire does not crack it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, postcode TEXT NOT NULL, model TEXT NOT NULL, pizzas INTEGER NOT NULL, width INTEGER NOT NULL, clear INTEGER NOT NULL, surface TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'planned', advice TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0, build TEXT, lesson TEXT, at INTEGER NOT NULL);
`
// Inner floor diameter in cm, pizzas at once, outside width needed in cm.
export const MODELS = { Countertop: { floor: 55, pizzas: 1, width: 80, price: 480, how: 'delivered' }, 'Garden kit': { floor: 80, pizzas: 3, width: 130, price: 1350, how: 'delivered' }, 'Brick build': { floor: 100, pizzas: 5, width: 170, price: 4200, how: 'built' }, 'Mobile trailer': { floor: 90, pizzas: 4, width: 200, price: 7400, how: 'delivered' } }
export const SURFACES = ['Concrete slab', 'Paving', 'Timber deck', 'Grass or soil']
export const STAGES = ['planned', 'advised', 'ordered', 'building', 'done']
// Seven small fires, each hotter than the last.
export const CURE = [100, 150, 200, 250, 300, 350, 400]
export const suggest = (pizzas, width, mobile) => Object.entries(MODELS).filter(([n, m]) => m.width <= width && m.pizzas >= pizzas && (mobile || n !== 'Mobile trailer')).sort((a, b) => a[1].price - b[1].price).map(([n]) => n)
export const warnings = (surface, clear) => [surface === 'Timber deck' && 'A deck needs a paving plinth and a heat shield under the oven.', surface === 'Grass or soil' && 'Lay a level concrete or slab base first.', clear < 100 && 'Keep a metre clear of fences, walls and overhangs.'].filter(Boolean)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ember-oven-company', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3373), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Ember Oven Company', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const project = (pid) => { const p = get('SELECT * FROM projects WHERE id=?', String(pid)); must(p, 'Not found', 404); return p }
  const plan = (b) => { const pizzas = int(b.pizzas, 'Pizzas at once', 1, 5), width = int(b.width, 'Space width cm', 40, 1000), clear = int(b.clear, 'Clear space cm', 0, 1000); must(SURFACES.includes(b.surface), 'What will it stand on?'); return { fits: suggest(pizzas, width, !!b.mobile).map((n) => ({ model: n, ...MODELS[n] })), warnings: warnings(b.surface, clear), pizzas, width, clear } }
  const save = (b) => tx(() => { const p = plan(b); must(p.fits.some((f) => f.model === b.model), 'That oven does not fit your plan', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO projects(id,token,name,email,phone,postcode,model,pizzas,width,clear,surface,price,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.postcode, 'Postcode', 12), b.model, p.pizzas, p.width, p.clear, b.surface, MODELS[b.model].price * 100, now().getTime()); notify(mail, `Your ${b.model}`, `We will send site advice. /?oven=${token}`); emit('oven.planned', { model: b.model }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = project(pid)
    must(!['done', 'dropped'].includes(p.state), 'Closed', 409)
    if (b.what === 'advise') { must(['planned', 'advised'].includes(p.state), 'Already ordered', 409); run("UPDATE projects SET advice=?, price=?, state='advised' WHERE id=?", str(b.advice, 'Site advice', 1500), int(b.price, 'Price', 100, 1e8), p.id); notify(p.email, 'Site advice and price', b.advice) }
    else if (b.what === 'payment') { must(p.state !== 'planned', 'Advise first', 409); const amount = int(b.amount, 'Amount', 1, p.price - p.paid); run('UPDATE projects SET paid=paid+? WHERE id=?', amount, p.id); if (p.state === 'advised' && (p.paid + amount) * 10 >= p.price * 3) run("UPDATE projects SET state='ordered' WHERE id=?", p.id) }
    else if (b.what === 'date') { must(p.state === 'ordered', 'Thirty percent orders it', 409); const date = day(b.date); must(date > today(), 'A future date'); must(!get("SELECT 1 FROM projects WHERE build=? AND id<>?", date, p.id), 'The team is booked that day', 409); run("UPDATE projects SET build=?, state='building' WHERE id=?", date, p.id); notify(p.email, `${MODELS[p.model].how === 'built' ? 'Build starts' : 'Delivery'} ${date}`, 'Please have the base ready.') }
    else if (b.what === 'done') { must(p.state === 'building' && p.build <= today(), 'Not yet', 409); must(p.paid === p.price, 'Balance owing', 409); const lesson = day(b.lesson); must(lesson >= addDays(today(), CURE.length), 'The lesson comes after the seven curing fires', 409); run("UPDATE projects SET state='done', lesson=? WHERE id=?", lesson, p.id); notify(p.email, 'Cure it gently', `Seven small fires first, then your lesson on ${lesson}.`) }
    else { must(b.what === 'drop' && !p.paid, 'Money has been taken', 409); run("UPDATE projects SET state='dropped' WHERE id=?", p.id) }
    audit(user.name, `${b.what} ${p.model} ${p.postcode}`)
  })
  const own = (token) => { const p = get('SELECT * FROM projects WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), name: p.name, model: p.model, how: MODELS[p.model].how, price: p.price, paid: p.paid, state: p.state, advice: p.advice, warnings: warnings(p.surface, p.clear), build: p.build, lesson: p.lesson, cure: p.state === 'done' ? CURE : [] })

  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), surfaces: SURFACES, models: Object.entries(MODELS).map(([name, m]) => ({ name, ...m })) }))
  route('POST', '/api/public/plan', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 60); const { fits, warnings: w } = plan(body); return { fits, warnings: w } })
  route('POST', '/api/public/projects', 'anyone', ({ body, req }) => { limit('j:' + req.socket.remoteAddress, 20); return save(body) })
  route('GET', '/api/public/oven/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), projects: all("SELECT * FROM projects WHERE state<>'dropped' ORDER BY state='done', at").map(({ token, ...p }) => ({ ...p, how: MODELS[p.model].how, warnings: warnings(p.surface, p.clear) })) }))
  route('POST', '/api/projects/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'size_an_oven', description: 'Ovens that fit a space (cm) for a number of pizzas, with prices in pounds', inputSchema: object({ pizzas: { type: 'integer' }, width: { type: 'integer' } }, ['pizzas', 'width']), run: (a) => suggest(a.pizzas, a.width, false).map((n) => ({ model: n, pounds: MODELS[n].price })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ember Oven Company is running: http://localhost:${await build().listen()}`)
