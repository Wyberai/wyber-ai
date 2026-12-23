// Plantparent: a plant shop with honest light advice. Plants are matched to the
// light and care a room can give, stock is reserved or sold, and owners get a
// watering diary for what they took home.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plants(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, latin TEXT NOT NULL, light_min INTEGER NOT NULL, light_max INTEGER NOT NULL, water_days INTEGER NOT NULL, pet_safe INTEGER NOT NULL, care TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS owned(id TEXT PRIMARY KEY, home TEXT NOT NULL REFERENCES homes(id), plant TEXT NOT NULL REFERENCES plants(id), room TEXT NOT NULL, state TEXT NOT NULL, ordered TEXT NOT NULL, price INTEGER NOT NULL, watered TEXT, reminded TEXT);
CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY, owned TEXT NOT NULL, asked TEXT NOT NULL, at TEXT NOT NULL, answer TEXT, answered_by TEXT);
`
export const LIGHT = ['dim corner', 'a few metres from a window', 'bright, no direct sun', 'direct sun']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'plantparent', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3121), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Plantparent', currency: 'USD' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM plants').length) for (const [n, l, a, b, w, pet, c, p, q] of [['Snake plant', 'Dracaena trifasciata', 0, 3, 21, 0, 'Let it dry right out.', 1800, 14], ['ZZ plant', 'Zamioculcas zamiifolia', 0, 2, 18, 0, 'Forgives neglect.', 2200, 8], ['Parlour palm', 'Chamaedorea elegans', 1, 2, 7, 1, 'Likes a mist.', 2400, 6], ['Calathea', 'Goeppertia orbifolia', 1, 2, 5, 1, 'Soft water, no draughts. Not easy.', 2800, 2], ['Monstera', 'Monstera deliciosa', 2, 2, 9, 0, 'Give it a pole.', 3500, 5], ['Aloe', 'Aloe vera', 3, 3, 21, 0, 'Sun and little water.', 1400, 9], ['Spider plant', 'Chlorophytum comosum', 1, 3, 7, 1, 'Makes babies.', 1200, 0]]) run('INSERT INTO plants(id,name,latin,light_min,light_max,water_days,pet_safe,care,price,stock) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), n, l, a, b, w, pet, c, p, q)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency'] })
  const today = () => isoDay(now())

  const plant = (p) => { const x = get('SELECT * FROM plants WHERE id=?', String(p)); must(x, 'Plant not found', 404); return x }
  const stage = (p) => (p.stock === 0 ? 'out' : p.stock <= 3 ? 'few' : 'in stock')
  const catalogue = () => all('SELECT * FROM plants WHERE live=1 ORDER BY name').map((p) => ({ ...p, stage: stage(p) }))
  // Honest matching: wrong light or unsafe for a pet rules a plant out, with the reason.
  const match = (light, pets) => catalogue().map((p) => { const why = []; if (light < p.light_min) why.push('not enough light'); if (light > p.light_max) why.push('the sun would scorch it'); if (pets && !p.pet_safe) why.push('not safe around pets'); return { ...p, fits: !why.length, why: why.join(', ') } }).sort((a, b) => b.fits - a.fits || (a.stock === 0) - (b.stock === 0) || b.water_days - a.water_days)

  const home = (name, mail) => { const to = email(mail); const h = get('SELECT * FROM homes WHERE email=?', to); if (h) return h; const x = { id: id(), token: id() + id(), name: str(name, 'Name', 60), email: to }; run('INSERT INTO homes VALUES(?,?,?,?)', x.id, x.token, x.name, x.email); return x }
  const reserve = (b) => tx(() => { const p = plant(b.plant); must(p.live && run('UPDATE plants SET stock=stock-1 WHERE id=? AND stock>0', p.id).changes, 'Out of stock', 409); const h = home(b.name, b.email); must(get("SELECT COUNT(*) n FROM owned WHERE home=? AND state='reserved'", h.id).n < 5, 'Collect your reserved plants first', 409); run("INSERT INTO owned(id,home,plant,room,state,ordered,price) VALUES(?,?,?,?,'reserved',?,?)", id(), h.id, p.id, str(b.room || 'Home', 'Room', 40), today(), p.price); notify(h.email, `${p.name} is set aside`, `Your plant page: /?home=${h.token}`); emit('plant.reserved', { plant: p.name }); return {} })
  const step = (oid, what, user) => tx(() => { const o = get('SELECT * FROM owned WHERE id=?', String(oid)); must(o && o.state === 'reserved', 'Not waiting', 409); if (what === 'collected') { run("UPDATE owned SET state='home', watered=? WHERE id=?", today(), o.id); notify(get('SELECT email FROM homes WHERE id=?', o.home).email, `Looking after your ${plant(o.plant).name}`, plant(o.plant).care) } else { run("UPDATE owned SET state='cancelled' WHERE id=?", o.id); run('UPDATE plants SET stock=stock+1 WHERE id=?', o.plant) } audit(user.name, `${what} a reservation`) })
  const due = (o) => addDays(o.watered, o.water_days)
  const diary = (hid) => all("SELECT o.id, o.room, o.state, o.watered, p.name, p.care, p.water_days, p.light_min, p.light_max FROM owned o JOIN plants p ON p.id=o.plant WHERE o.home=? AND o.state IN ('reserved','home','lost') ORDER BY o.rowid", hid).map((o) => ({ ...o, due: o.state === 'home' ? due(o) : null, thirsty: o.state === 'home' && due(o) <= today(), questions: all('SELECT asked, at, answer FROM questions WHERE owned=? ORDER BY rowid', o.id) }))
  // Each thirsty plant is reminded once per watering.
  const remind = (user) => tx(() => { let n = 0; for (const o of all("SELECT o.*, p.name, p.water_days, h.email, h.token FROM owned o JOIN plants p ON p.id=o.plant JOIN homes h ON h.id=o.home WHERE o.state='home'")) if (due(o) <= today() && o.reminded !== o.watered) { notify(o.email, `Your ${o.name} may be thirsty`, `/?home=${o.token}`); run('UPDATE owned SET reminded=watered WHERE id=?', o.id); n++ } audit(user.name, `sent ${n} watering reminders`); return { sent: n } })
  const survival = () => all("SELECT p.name, COUNT(*) sold, SUM(o.state='lost') lost FROM owned o JOIN plants p ON p.id=o.plant WHERE o.state IN ('home','lost') GROUP BY p.name ORDER BY lost DESC, sold DESC")

  route('GET', '/api/shop', 'staff', () => ({ today: today(), currency: setting('currency'), plants: catalogue(), reserved: all("SELECT o.id, o.ordered, o.price, p.name plant, h.name, h.email FROM owned o JOIN plants p ON p.id=o.plant JOIN homes h ON h.id=o.home WHERE o.state='reserved' ORDER BY o.ordered"), questions: all('SELECT q.id, q.asked, q.at, q.answer, p.name plant, h.name, o.room, o.watered FROM questions q JOIN owned o ON o.id=q.owned JOIN plants p ON p.id=o.plant JOIN homes h ON h.id=o.home ORDER BY q.answer IS NOT NULL, q.rowid DESC LIMIT 30'), survival: survival() }))
  route('POST', '/api/reserved/:id', 'staff', ({ params, body, user }) => { must(['collected', 'cancelled'].includes(body.step), 'Unknown step'); step(params.id, body.step, user) })
  route('POST', '/api/questions/:id', 'staff', ({ params, body, user }) => { const q = get('SELECT q.*, h.email, h.token FROM questions q JOIN owned o ON o.id=q.owned JOIN homes h ON h.id=o.home WHERE q.id=?', params.id); must(q && !q.answer, 'Not waiting', 409); run('UPDATE questions SET answer=?, answered_by=? WHERE id=?', str(body.answer, 'Answer', 600), user.name, q.id); notify(q.email, 'An answer about your plant', `/?home=${q.token}`) })
  route('POST', '/api/remind', 'staff', ({ user }) => remind(user))
  route('POST', '/api/plants', 'owner', ({ body }) => { const a = int(body.light_min, 'Least light', 0, 3), b = int(body.light_max, 'Most light', 0, 3); must(a <= b, 'Light range is the wrong way round'); run('INSERT INTO plants(id,name,latin,light_min,light_max,water_days,pet_safe,care,price,stock) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET latin=excluded.latin, light_min=excluded.light_min, light_max=excluded.light_max, water_days=excluded.water_days, pet_safe=excluded.pet_safe, care=excluded.care, price=excluded.price, stock=stock+excluded.stock', id(), str(body.name, 'Name', 60), str(body.latin, 'Latin name', 80), a, b, int(body.water_days, 'Water every', 1, 90), body.pet_safe ? 1 : 0, text(body.care, 200), int(body.price, 'Price', 0, 1e7), int(body.stock ?? 0, 'Stock received', 0, 10000)) })

  route('GET', '/api/public/plants', 'anyone', ({ query }) => ({ shop: setting('shop'), currency: setting('currency'), plants: match(Math.max(0, Math.min(3, Number(query.light ?? 2) || 0)), query.pets === '1').map(({ stock, live, ...p }) => p) }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('plant:' + req.socket.remoteAddress, 12); return reserve(body) })
  const byToken = (t) => { const h = get('SELECT * FROM homes WHERE token=?', t); must(h, 'That link does not work', 404); return h }
  const view = (h) => ({ shop: setting('shop'), name: h.name, today: today(), plants: diary(h.id) })
  route('GET', '/api/public/home/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/home/:token', 'anyone', ({ params, body, req }) => { limit('home:' + req.socket.remoteAddress, 30); const h = byToken(params.token); const o = get('SELECT * FROM owned WHERE id=? AND home=?', String(body.plant), h.id); must(o, 'Not your plant', 404); must(o.state === 'home', 'Collect it first', 409); if (body.action === 'watered') run('UPDATE owned SET watered=? WHERE id=?', today(), o.id); else if (body.action === 'lost') run("UPDATE owned SET state='lost' WHERE id=?", o.id); else { must(body.action === 'ask', 'Unknown action'); must(!get('SELECT 1 FROM questions WHERE owned=? AND answer IS NULL', o.id), 'We are still on your last question', 409); run('INSERT INTO questions(id,owned,asked,at) VALUES(?,?,?,?)', id(), o.id, str(body.question, 'Question', 400), today()); emit('plant.question', {}) } return view(h) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'plants_for_room', description: 'Which plants suit a light level (0 dim to 3 sun), and why not', inputSchema: object({ light: { type: 'integer' }, pets: { type: 'boolean' } }, ['light']), run: (a) => match(int(a.light, 'Light', 0, 3), !!a.pets).map((p) => ({ name: p.name, fits: p.fits, why_not: p.why, status: p.stage, water_every_days: p.water_days })) },
    { name: 'survival', description: 'Plants sold and reported lost', inputSchema: object({}), run: () => survival() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Plantparent is running: http://localhost:${await build().listen()}`)
