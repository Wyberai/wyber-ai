// Dogwalk Circle: walkers your dog already likes. Each dog has a care sheet,
// walks are booked into a walker's slots with a limit per walk, a walker checks
// dogs out and back with a note, and unfriendly pairs are never put together.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS walkers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, slots TEXT NOT NULL, days TEXT NOT NULL, max_dogs INTEGER NOT NULL, price INTEGER NOT NULL, away_until TEXT);
CREATE TABLE IF NOT EXISTS owners_(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dogs(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES owners_(id), name TEXT NOT NULL, breed TEXT NOT NULL, care TEXT NOT NULL, vet TEXT NOT NULL, vaccinated_until TEXT NOT NULL, off_lead INTEGER NOT NULL, met TEXT, UNIQUE(owner, name));
CREATE TABLE IF NOT EXISTS clashes(a TEXT NOT NULL, b TEXT NOT NULL, why TEXT NOT NULL, PRIMARY KEY(a, b));
CREATE TABLE IF NOT EXISTS walks(id TEXT PRIMARY KEY, dog TEXT NOT NULL, walker TEXT NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', price INTEGER NOT NULL, out_at TEXT, back_at TEXT, note TEXT NOT NULL DEFAULT '', paid TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'dogwalk-circle', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3151), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { circle: 'Dogwalk Circle', currency: 'USD', notice: '18' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['circle', 'currency', 'notice'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const weekday = (d) => String(new Date(d + 'T12:00:00Z').getUTCDay())

  const walker = (w) => { const x = get('SELECT * FROM walkers WHERE id=?', String(w)); must(x, 'Walker not found', 404); return x }
  const count = (wid, date, slot) => get("SELECT COUNT(*) n FROM walks WHERE walker=? AND date=? AND slot=? AND state<>'cancelled'", wid, date, slot).n
  const works = (w, date) => w.days.split(',').includes(weekday(date)) && !(w.away_until && date <= w.away_until)
  const open = (w) => { const out = []; for (let i = 1; i <= 14; i++) { const date = addDays(today(), i); if (!works(w, date)) continue; for (const slot of w.slots.split(',')) { const left = w.max_dogs - count(w.id, date, slot); if (left > 0) out.push({ date, slot, left }) } } return out }
  const stage = (w) => { if (w.away_until && w.away_until >= today()) return 'away'; const free = open(w).filter((s) => s.date <= addDays(today(), 7)); return free.length === 0 ? 'full' : free.length <= 3 ? 'few slots' : 'available' }
  const walkers = () => all('SELECT * FROM walkers ORDER BY name').map((w) => ({ ...w, stage: stage(w) }))

  const owner = (t) => { const o = get('SELECT * FROM owners_ WHERE token=?', t); must(o, 'That link does not work', 404); return o }
  const register_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM owners_ WHERE email=?', to), 'You are registered: use your link', 409); const token = id() + id(); run('INSERT INTO owners_ VALUES(?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200)); notify(to, `Welcome to ${setting('circle')}`, `/?me=${token}`); return { token } }
  const saveDog = (o, b) => run('INSERT INTO dogs(id,owner,name,breed,care,vet,vaccinated_until,off_lead) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner,name) DO UPDATE SET breed=excluded.breed, care=excluded.care, vet=excluded.vet, vaccinated_until=excluded.vaccinated_until, off_lead=excluded.off_lead', id(), o.id, str(b.name, 'Dog', 40), str(b.breed, 'Breed', 60), str(b.care, 'Food, medicine, habits', 400), str(b.vet, 'Vet name and phone', 100), day(b.vaccinated_until, 'Vaccinated until'), b.off_lead ? 1 : 0)
  const clash = (dog, wid, date, slot) => get("SELECT c.why FROM walks w JOIN clashes c ON (c.a=w.dog AND c.b=?) OR (c.b=w.dog AND c.a=?) WHERE w.walker=? AND w.date=? AND w.slot=? AND w.state<>'cancelled'", dog, dog, wid, date, slot)
  // A dog walks with the circle only after a meet-and-greet.
  const book = (o, b) => tx(() => { const d = get('SELECT * FROM dogs WHERE id=? AND owner=?', String(b.dog), o.id); must(d, 'Dog not found', 404); must(d.met, `${d.name} needs a meet-and-greet first`, 409); const w = walker(b.walker), date = day(b.date), slot = str(b.slot, 'Time', 5); must(open(w).some((s) => s.date === date && s.slot === slot), 'That walk is not available', 409); must(d.vaccinated_until >= date, `${d.name}'s vaccinations will have lapsed by then`, 409); must(!get("SELECT 1 FROM walks WHERE dog=? AND date=? AND slot=? AND state<>'cancelled'", d.id, date, slot), 'Already booked then', 409); must(!clash(d.id, w.id, date, slot), 'That walk has a dog yours does not get on with', 409); run('INSERT INTO walks(id,dog,walker,date,slot,price) VALUES(?,?,?,?,?,?)', id(), d.id, w.id, date, slot, w.price); notify(o.email, `${d.name} walks ${date} at ${slot} with ${w.name}`, `/?me=${o.token}`); emit('walk.booked', { date, slot }) })
  const cancel = (o, wid) => { const w = get('SELECT w.* FROM walks w JOIN dogs d ON d.id=w.dog WHERE w.id=? AND d.owner=?', String(wid), o.id); must(w && w.state === 'booked', 'Nothing to cancel', 404); const hours = (new Date(`${w.date}T${w.slot}:00`) - now()) / 36e5; must(hours >= Number(setting('notice')), `Less than ${setting('notice')} hours away: please ring`, 409); run("UPDATE walks SET state='cancelled' WHERE id=?", w.id) }
  const walksOn = (date) => all("SELECT w.id, w.date, w.slot, w.state, w.out_at, w.back_at, w.note, w.walker, d.id dog, d.name dog_name, d.breed, d.care, d.vet, d.off_lead, o.name owner_name, o.phone, o.address, k.name walker_name FROM walks w JOIN dogs d ON d.id=w.dog JOIN owners_ o ON o.id=d.owner JOIN walkers k ON k.id=w.walker WHERE w.date=? AND w.state<>'cancelled' ORDER BY w.slot, k.name, d.name", date)
  const step = (wid, b, user) => tx(() => { const w = get('SELECT * FROM walks WHERE id=?', String(wid)); must(w, 'Walk not found', 404); must(w.date === today(), 'Only on the day', 409); if (w.state === 'booked') { run("UPDATE walks SET state='out', out_at=? WHERE id=?", clock(), w.id) } else { must(w.state === 'out', 'Already home', 409); const note = str(b.note, 'How did the walk go', 300); run("UPDATE walks SET state='home', back_at=?, note=? WHERE id=?", clock(), note, w.id); const o = get('SELECT o.*, d.name dog FROM dogs d JOIN owners_ o ON o.id=d.owner WHERE d.id=?', w.dog); notify(o.email, `${o.dog} is home`, `${note} /?me=${o.token}`) } audit(user.name, `walk ${w.state === 'booked' ? 'out' : 'home'}`) })

  route('GET', '/api/round', 'staff', ({ query }) => { const date = query.date ? day(query.date) : today(); return { today: today(), date, currency: setting('currency'), walks: walksOn(date), walkers: walkers(), dogs: all('SELECT d.id, d.name, d.breed, d.met, d.vaccinated_until, o.name owner_name, o.phone FROM dogs d JOIN owners_ o ON o.id=d.owner ORDER BY d.met IS NOT NULL, d.name'), clashes: all('SELECT c.a, c.b, c.why, x.name a_name, y.name b_name FROM clashes c JOIN dogs x ON x.id=c.a JOIN dogs y ON y.id=c.b'), owing: all("SELECT o.id, o.name, SUM(w.price) total, COUNT(*) walks FROM walks w JOIN dogs d ON d.id=w.dog JOIN owners_ o ON o.id=d.owner WHERE w.state='home' AND w.paid IS NULL GROUP BY o.id") } })
  route('POST', '/api/walks/:id/step', 'staff', ({ params, body, user }) => step(params.id, body, user))
  route('POST', '/api/dogs/:id/met', 'staff', ({ params, user }) => { const r = run('UPDATE dogs SET met=? WHERE id=? AND met IS NULL', today(), params.id); must(r.changes, 'Already met', 409); audit(user.name, 'meet and greet') })
  route('POST', '/api/clashes', 'staff', ({ body }) => { const a = String(body.a), b = String(body.b); must(a !== b && get('SELECT 1 FROM dogs WHERE id=?', a) && get('SELECT 1 FROM dogs WHERE id=?', b), 'Choose two different dogs'); run('INSERT INTO clashes VALUES(?,?,?) ON CONFLICT(a,b) DO UPDATE SET why=excluded.why', ...[a, b].sort(), str(body.why, 'Why', 200)) })
  route('POST', '/api/walkers', 'owner', ({ body }) => { const slots = String(body.slots).split(',').map((s) => s.trim()).filter((s) => /^\d\d:\d\d$/.test(s)); must(slots.length, 'Times like 09:00, 12:30'); const days = String(body.days).split(',').map((s) => s.trim()).filter((s) => /^[0-6]$/.test(s)); must(days.length, 'Days as numbers, 1 is Monday, 0 Sunday'); run('INSERT INTO walkers(id,name,about,slots,days,max_dogs,price,away_until) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, slots=excluded.slots, days=excluded.days, max_dogs=excluded.max_dogs, price=excluded.price, away_until=excluded.away_until', id(), str(body.name, 'Walker', 40), str(body.about, 'About', 200), slots.join(','), days.join(','), int(body.max_dogs, 'Dogs a walk', 1, 8), int(body.price, 'Price', 0, 1e6), body.away_until ? day(body.away_until, 'Away until') : null) })
  route('POST', '/api/owners/:id/paid', 'staff', ({ params, user }) => { const r = run("UPDATE walks SET paid=? WHERE paid IS NULL AND state='home' AND dog IN (SELECT id FROM dogs WHERE owner=?)", today(), params.id); must(r.changes, 'Nothing owing', 409); audit(user.name, 'payment received') })

  const publicWalkers = () => walkers().map(({ away_until, ...w }) => ({ ...w, slots: w.slots.split(',') }))
  route('GET', '/api/public/walkers', 'anyone', () => ({ circle: setting('circle'), currency: setting('currency'), walkers: publicWalkers() }))
  route('POST', '/api/public/register', 'anyone', ({ body, req }) => { limit('dog:' + req.socket.remoteAddress, 8); return register_(body) })
  const view = (o) => ({ circle: setting('circle'), currency: setting('currency'), name: o.name, dogs: all('SELECT id, name, breed, care, vet, vaccinated_until, off_lead, met FROM dogs WHERE owner=?', o.id), walkers: walkers().map((w) => ({ id: w.id, name: w.name, price: w.price, open: open(w).slice(0, 20) })), walks: all("SELECT w.id, w.date, w.slot, w.state, w.note, w.price, w.paid, d.name dog, k.name walker FROM walks w JOIN dogs d ON d.id=w.dog JOIN walkers k ON k.id=w.walker WHERE d.owner=? AND w.state<>'cancelled' ORDER BY w.date DESC, w.slot LIMIT 30", o.id) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(owner(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const o = owner(params.token); if (body.action === 'dog') saveDog(o, body); else if (body.action === 'book') book(o, body); else { must(body.action === 'cancel', 'Unknown action'); cancel(o, body.walk) } return view(o) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'walkers', description: 'Walkers, their days and whether they have room', inputSchema: object({}), run: () => publicWalkers().map(({ id: _, ...w }) => w) },
    { name: 'todays_round', description: 'How many dogs are booked, out and home today', inputSchema: object({}), run: () => walksOn(today()).reduce((t, w) => ({ ...t, [w.state]: (t[w.state] ?? 0) + 1 }), {}) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Dogwalk Circle is running: http://localhost:${await build().listen()}`)
