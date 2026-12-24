// Stallfinder Eats: food trucks, where they are today. Pitches can hold one
// truck at a time, each truck has its own login link to check in, move and mark
// items sold out, and the public list shows only what is really there now.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pitches(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, area TEXT NOT NULL, fee INTEGER NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trucks(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, food TEXT NOT NULL, email TEXT NOT NULL, hygiene_until TEXT NOT NULL, suspended INTEGER NOT NULL DEFAULT 0, delay_note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, truck TEXT NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL, veg INTEGER NOT NULL DEFAULT 0, sold_out TEXT, UNIQUE(truck, name));
CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY, truck TEXT NOT NULL, pitch TEXT NOT NULL, date TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, arrived TEXT, left_at TEXT, fee INTEGER NOT NULL, paid TEXT);
CREATE TABLE IF NOT EXISTS followers(truck TEXT NOT NULL, email TEXT NOT NULL, token TEXT NOT NULL, PRIMARY KEY(truck, email));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stallfinder-eats', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3167), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { market: 'Stallfinder Eats', currency: 'USD' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM pitches').length) for (const [n, a, f, x, y] of [['Station forecourt', 'Centre', 2500, 30, 40], ['Library steps', 'Centre', 2000, 55, 28], ['Canal basin', 'Wharf', 1800, 72, 65], ['Tech park gate', 'North', 2200, 20, 75]]) run('INSERT INTO pitches VALUES(?,?,?,?,?,?)', id(), n, a, f, x, y)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['market', 'currency'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const time = (v, what) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)), `${what} as a time`); return String(v) }
  const menuOf = (tid) => all('SELECT id, name, price, veg, sold_out FROM items WHERE truck=? ORDER BY price', tid).map((i) => ({ ...i, sold_out: i.sold_out === today() }))
  // Parked: checked in and not gone, inside its hours. Moving: due today but not there yet, or running late.
  const status = (tid) => { const mine = all('SELECT s.*, p.name pitch_name, p.area, p.x, p.y FROM spots s JOIN pitches p ON p.id=s.pitch WHERE s.truck=? AND s.date=? ORDER BY s.starts', tid, today()); const here_ = mine.find((s) => s.arrived && !s.left_at && clock() < s.ends); if (here_) return { state: 'parked', spot: here_ }; const next = mine.find((s) => !s.arrived && clock() < s.ends); if (next) return { state: 'moving', spot: next }; return { state: 'closed', spot: null } }
  const conflict = (pitch, truck, date, starts, ends) => get('SELECT t.name FROM spots s JOIN trucks t ON t.id=s.truck WHERE s.pitch=? AND s.date=? AND s.starts<? AND s.ends>? AND s.left_at IS NULL', pitch, date, ends, starts) ? 'That pitch is taken then' : get('SELECT 1 FROM spots WHERE truck=? AND date=? AND starts<? AND ends>?', truck, date, ends, starts) ? 'The truck is booked elsewhere then' : null

  const truck = (tid) => { const t = get('SELECT * FROM trucks WHERE id=?', String(tid)); must(t, 'Truck not found', 404); return t }
  const vendor = (tk) => { const t = get('SELECT * FROM trucks WHERE token=?', tk); must(t, 'That link does not work', 404); return t }
  const bookSpot = (t, b) => { must(!t.suspended, 'Your listing is suspended: ring the market', 409); const p = get('SELECT * FROM pitches WHERE id=?', String(b.pitch)); must(p, 'Pitch not found', 404); const date = day(b.date); must(date >= today() && date <= addDays(today(), 28), 'Book up to four weeks ahead'); must(t.hygiene_until >= date, 'Your hygiene certificate will have run out by then', 409); const starts = time(b.starts, 'From'), ends = time(b.ends, 'To'); must(starts < ends && (date > today() || ends > clock()), 'Check the times'); const why = conflict(p.id, t.id, date, starts, ends); must(!why, why, 409); run('INSERT INTO spots(id,truck,pitch,date,starts,ends,fee) VALUES(?,?,?,?,?,?,?)', id(), t.id, p.id, date, starts, ends, p.fee); emit('pitch.booked', { truck: t.name, date }) }
  const tellFollowers = (t, spot) => { for (const f of all('SELECT * FROM followers WHERE truck=?', t.id)) notify(f.email, `${t.name} is at ${spot.pitch_name}`, `Until ${spot.ends}. Stop these: /?unfollow=${f.token}`) }
  const vendorAct = (t, b) => tx(() => { if (b.action === 'book') bookSpot(t, b); else if (b.action === 'arrive') { const s = status(t.id); must(s.state === 'moving', 'No pitch waiting for you', 409); must(!t.suspended, 'Your listing is suspended', 409); run('UPDATE spots SET arrived=? WHERE id=?', clock(), s.spot.id); run("UPDATE trucks SET delay_note='' WHERE id=?", t.id); tellFollowers(t, s.spot) } else if (b.action === 'leave') { const s = status(t.id); must(s.state === 'parked', 'You are not parked', 409); run('UPDATE spots SET left_at=? WHERE id=?', clock(), s.spot.id) } else if (b.action === 'late') run('UPDATE trucks SET delay_note=? WHERE id=?', str(b.note, 'What to tell people', 120), t.id); else if (b.action === 'cancel') { const s = get('SELECT * FROM spots WHERE id=? AND truck=?', String(b.spot), t.id); must(s && !s.arrived && s.date >= today(), 'Nothing to cancel', 404); run('DELETE FROM spots WHERE id=?', s.id) } else if (b.action === 'soldout') { const i = get('SELECT * FROM items WHERE id=? AND truck=?', String(b.item), t.id); must(i, 'Item not found', 404); run('UPDATE items SET sold_out=? WHERE id=?', i.sold_out === today() ? null : today(), i.id) } else { must(b.action === 'item', 'Unknown action'); run('INSERT INTO items(id,truck,name,price,veg) VALUES(?,?,?,?,?) ON CONFLICT(truck,name) DO UPDATE SET price=excluded.price, veg=excluded.veg', id(), t.id, str(b.name, 'Dish', 60), int(b.price, 'Price', 0, 1e6), b.veg ? 1 : 0) } })

  const listing = () => all('SELECT * FROM trucks WHERE suspended=0 ORDER BY name').map((t) => { const s = status(t.id); return { id: t.id, name: t.name, food: t.food, state: s.state, note: s.state === 'moving' ? t.delay_note : '', where: s.spot ? { pitch: s.spot.pitch_name, area: s.spot.area, x: s.spot.x, y: s.spot.y, starts: s.spot.starts, ends: s.spot.ends } : null, menu: menuOf(t.id) } })
  route('GET', '/api/public/trucks', 'anyone', () => ({ market: setting('market'), currency: setting('currency'), at: clock(), trucks: listing(), week: all('SELECT s.date, s.starts, s.ends, t.name truck, p.name pitch FROM spots s JOIN trucks t ON t.id=s.truck JOIN pitches p ON p.id=s.pitch WHERE s.date>? AND s.date<=? AND t.suspended=0 ORDER BY s.date, s.starts', today(), addDays(today(), 6)) }))
  route('POST', '/api/public/follow', 'anyone', ({ body, req }) => { limit('follow:' + req.socket.remoteAddress, 10); const t = truck(body.truck); run('INSERT OR IGNORE INTO followers VALUES(?,?,?)', t.id, email(body.email), id() + id()) })
  route('POST', '/api/public/unfollow/:token', 'anyone', ({ params }) => { must(run('DELETE FROM followers WHERE token=?', params.token).changes, 'Already stopped', 404) })
  const vendorView = (t) => ({ market: setting('market'), currency: setting('currency'), today: today(), name: t.name, food: t.food, hygiene_until: t.hygiene_until, suspended: !!t.suspended, now: status(t.id), followers: get('SELECT COUNT(*) n FROM followers WHERE truck=?', t.id).n, menu: menuOf(t.id), pitches: all('SELECT * FROM pitches ORDER BY name'), spots: all('SELECT s.*, p.name pitch_name FROM spots s JOIN pitches p ON p.id=s.pitch WHERE s.truck=? AND s.date>=? ORDER BY s.date, s.starts', t.id, today()) })
  route('GET', '/api/public/truck/:token', 'anyone', ({ params }) => vendorView(vendor(params.token)))
  route('POST', '/api/public/truck/:token', 'anyone', ({ params, body, req }) => { limit('truck:' + req.socket.remoteAddress, 60); vendorAct(vendor(params.token), body); return vendorView(vendor(params.token)) })

  route('GET', '/api/market', 'staff', () => ({ today: today(), currency: setting('currency'), trucks: all('SELECT id, name, food, email, hygiene_until, suspended FROM trucks ORDER BY name').map((t) => ({ ...t, state: status(t.id).state, expiring: t.hygiene_until < addDays(today(), 30) })), pitches: all('SELECT * FROM pitches ORDER BY name'), spots: all('SELECT s.*, t.name truck_name, p.name pitch_name FROM spots s JOIN trucks t ON t.id=s.truck JOIN pitches p ON p.id=s.pitch WHERE s.date>=? ORDER BY s.date, s.starts', addDays(today(), -14)), owing: all('SELECT t.id, t.name, SUM(s.fee) total, COUNT(*) days FROM spots s JOIN trucks t ON t.id=s.truck WHERE s.arrived IS NOT NULL AND s.paid IS NULL GROUP BY t.id') }))
  route('POST', '/api/trucks', 'staff', ({ body, user }) => tx(() => { const name = str(body.name, 'Truck', 60); const to = email(body.email), until = day(body.hygiene_until, 'Hygiene certificate until'); const old = get('SELECT * FROM trucks WHERE name=?', name); const token = old?.token ?? id() + id(); run('INSERT INTO trucks(id,token,name,food,email,hygiene_until) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET food=excluded.food, email=excluded.email, hygiene_until=excluded.hygiene_until', id(), token, name, str(body.food, 'Food', 80), to, until); notify(to, `Your ${setting('market')} truck page`, `/?truck=${token}`); audit(user.name, `${name} saved`); return { token } }))
  route('POST', '/api/trucks/:id/suspend', 'staff', ({ params, body, user }) => tx(() => { const t = truck(params.id); run('UPDATE trucks SET suspended=? WHERE id=?', body.on ? 1 : 0, t.id); if (body.on) run('DELETE FROM spots WHERE truck=? AND arrived IS NULL AND date>=?', t.id, today()); audit(user.name, `${t.name} ${body.on ? 'suspended' : 'restored'}`) }))
  route('POST', '/api/trucks/:id/paid', 'staff', ({ params, user }) => { const r = run('UPDATE spots SET paid=? WHERE truck=? AND arrived IS NOT NULL AND paid IS NULL', today(), params.id); must(r.changes, 'Nothing owing', 409); audit(user.name, 'pitch fees received') })
  route('POST', '/api/pitches', 'owner', ({ body }) => { run('INSERT INTO pitches VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET area=excluded.area, fee=excluded.fee, x=excluded.x, y=excluded.y', id(), str(body.name, 'Pitch', 60), str(body.area, 'Area', 40), int(body.fee, 'Fee', 0, 1e6), int(body.x, 'Across (0 to 100)', 0, 100), int(body.y, 'Down (0 to 100)', 0, 100)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'trucks_now', description: 'Food trucks parked or on the way right now, with menus', inputSchema: object({}), run: () => listing().filter((t) => t.state !== 'closed').map(({ id: _, ...t }) => ({ ...t, menu: t.menu.filter((i) => !i.sold_out).map((i) => ({ name: i.name, price: i.price, veg: !!i.veg })) })) },
    { name: 'free_pitches', description: 'Pitches with nobody booked on a date', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => all('SELECT name, area, fee FROM pitches WHERE id NOT IN (SELECT pitch FROM spots WHERE date=?)', day(a.date)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stallfinder Eats is running: http://localhost:${await build().listen()}`)
