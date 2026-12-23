// Harbour Catch: fish sold the morning it lands. Each landing has a boat, a
// method and a weight; customers reserve kilos, what is not collected goes
// back on sale, and every parcel traces to its boat.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS boats(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, skipper TEXT NOT NULL, reg TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS landings(id TEXT PRIMARY KEY, lot TEXT UNIQUE NOT NULL, boat TEXT NOT NULL REFERENCES boats(id), date TEXT NOT NULL, species TEXT NOT NULL, method TEXT NOT NULL, ground TEXT NOT NULL, grams INTEGER NOT NULL, price_kg INTEGER NOT NULL, paid_boat INTEGER NOT NULL, binned INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, landing TEXT NOT NULL REFERENCES landings(id), grams INTEGER NOT NULL, final_grams INTEGER, prep TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'reserved', total INTEGER NOT NULL);
`
export const PREPS = ['whole', 'gutted', 'filleted', 'portioned']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'harbour-catch', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3120), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Harbour Catch', currency: 'USD', keepDays: '2' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'keepDays'] })
  const today = () => isoDay(now())
  const fresh = () => addDays(today(), 1 - Number(setting('keepDays')))

  const landing = (l) => { const x = get('SELECT l.*, b.name boat_name, b.skipper, b.reg FROM landings l JOIN boats b ON b.id=l.boat WHERE l.id=?', String(l)); must(x, 'Landing not found', 404); return x }
  // Left = landed minus what is held or sold, minus what was binned.
  const left = (l) => l.grams - l.binned - get("SELECT COALESCE(SUM(COALESCE(final_grams, grams)),0) n FROM orders WHERE landing=? AND state IN ('reserved','collected')", l.id).n
  const shape = (l) => { const rest = Math.max(0, left(l)); return { ...l, left: rest, stage: rest === 0 || l.date < fresh() ? 'gone' : rest < l.grams * 0.25 ? 'limited' : 'landed' } }
  const landings = (from) => all('SELECT l.*, b.name boat_name, b.skipper, b.reg FROM landings l JOIN boats b ON b.id=l.boat WHERE l.date>=? ORDER BY l.date DESC, l.rowid DESC', from).map(shape)

  const land = (b, user) => tx(() => { const boat = get('SELECT * FROM boats WHERE id=?', String(b.boat)); must(boat, 'Choose a boat'); const lot = 'HC' + today().slice(2).replace(/-/g, '') + '-' + String(get('SELECT COUNT(*) n FROM landings WHERE date=?', today()).n + 1); const grams = int(b.grams, 'Weight', 100, 1e8), price = int(b.price_kg, 'Price per kg', 1, 1e7), lid = id(); run('INSERT INTO landings(id,lot,boat,date,species,method,ground,grams,price_kg,paid_boat) VALUES(?,?,?,?,?,?,?,?,?,?)', lid, lot, boat.id, today(), str(b.species, 'Species', 60), str(b.method, 'How it was caught', 60), str(b.ground, 'Where', 80), grams, price, int(b.paid_boat, 'Paid to the boat', 0, 1e9)); audit(user.name, `landed ${lot}`); emit('catch.landed', { lot, species: b.species }); return { lot } })
  const reserve = (b) => tx(() => { const l = shape(landing(b.landing)); must(l.stage !== 'gone', 'That catch has gone', 409); const grams = int(b.grams, 'Grams', 200, 20000); must(grams <= l.left, `Only ${l.left} g left`, 409); must(PREPS.includes(b.prep), 'Choose how you want it'); const oid = id(), token = id() + id(), ref = 'F' + String(get('SELECT COUNT(*) n FROM orders').n + 101), to = email(b.email), total = Math.round(grams * l.price_kg / 1000); run('INSERT INTO orders(id,token,ref,landing,grams,prep,name,email,at,total) VALUES(?,?,?,?,?,?,?,?,?,?)', oid, token, ref, l.id, grams, b.prep, str(b.name, 'Name', 60), to, today(), total); notify(to, `${ref}: ${l.species} held for you`, `Collect today. /?parcel=${token}`); return { token, ref, total } })
  // The counter weighs what actually goes out; the price follows the scales.
  const collect = (oid, b, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o && o.state === 'reserved', 'Not waiting', 409); const l = landing(o.landing); const grams = b.grams === undefined || b.grams === '' ? o.grams : int(b.grams, 'Weighed, g', 1, 40000); must(grams - o.grams <= left(l), 'Not that much left', 409); const total = Math.round(grams * l.price_kg / 1000); run("UPDATE orders SET state='collected', final_grams=?, total=? WHERE id=?", grams, total, o.id); audit(user.name, `${o.ref} collected, ${grams} g`); return { total } })
  const noShow = (oid, user) => { const r = run("UPDATE orders SET state='not collected' WHERE id=? AND state='reserved'", oid); must(r.changes, 'Not waiting', 409); audit(user.name, 'released an uncollected order') }
  const bin = (lid, user) => { const l = landing(lid); const rest = left(l); must(rest > 0, 'Nothing left', 409); run('UPDATE landings SET binned=binned+? WHERE id=?', rest, l.id); audit(user.name, `binned ${rest} g of ${l.lot}`) }
  const boatReport = () => all('SELECT id, name, skipper FROM boats ORDER BY name').map((b) => { const ls = all('SELECT * FROM landings WHERE boat=? AND date>=?', b.id, addDays(today(), -30)); const landed = ls.reduce((s, l) => s + l.grams, 0), binned = ls.reduce((s, l) => s + l.binned, 0); const takings = ls.reduce((s, l) => s + get("SELECT COALESCE(SUM(total),0) n FROM orders WHERE landing=? AND state='collected'", l.id).n, 0); return { ...b, landings: ls.length, landed, binned, paid: ls.reduce((s, l) => s + l.paid_boat, 0), takings } })

  route('GET', '/api/counter', 'staff', () => ({ today: today(), currency: setting('currency'), boats: all('SELECT * FROM boats ORDER BY name'), landings: landings(addDays(today(), -5)), orders: all("SELECT o.id, o.ref, o.grams, o.final_grams, o.prep, o.name, o.email, o.state, o.total, o.at, l.species, l.lot FROM orders o JOIN landings l ON l.id=o.landing WHERE o.state='reserved' OR o.at=? ORDER BY o.state<>'reserved', o.rowid", today()) }))
  route('GET', '/api/boats/report', 'owner', () => boatReport())
  route('POST', '/api/boats', 'owner', ({ body }) => { run('INSERT INTO boats VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET skipper=excluded.skipper, reg=excluded.reg', id(), str(body.name, 'Boat', 60), str(body.skipper, 'Skipper', 60), str(body.reg, 'Registration', 30)) })
  route('POST', '/api/landings', 'staff', ({ body, user }) => land(body, user))
  route('POST', '/api/landings/:id/bin', 'staff', ({ params, user }) => bin(params.id, user))
  route('POST', '/api/orders/:id/collected', 'staff', ({ params, body, user }) => collect(params.id, body, user))
  route('POST', '/api/orders/:id/noshow', 'staff', ({ params, user }) => noShow(params.id, user))

  route('GET', '/api/public/catch', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), today: today(), catch: landings(fresh()).map(({ id: i, lot, date, species, method, ground, price_kg, left: rest, stage, boat_name }) => ({ id: i, lot, date, species, method, ground, price_kg, left: rest, stage, boat_name })) }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('fish:' + req.socket.remoteAddress, 12); return reserve(body) })
  route('GET', '/api/public/parcel/:token', 'anyone', ({ params }) => { const o = get('SELECT * FROM orders WHERE token=?', params.token); must(o, 'Not found', 404); const l = landing(o.landing); return { shop: setting('shop'), currency: setting('currency'), ref: o.ref, grams: o.final_grams ?? o.grams, prep: o.prep, total: o.total, state: o.state, species: l.species, lot: l.lot, boat: l.boat_name, skipper: l.skipper, reg: l.reg, method: l.method, ground: l.ground, landed: l.date } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'fish_available', description: 'Fresh catch with grams left', inputSchema: object({}), run: () => landings(fresh()).map((l) => ({ lot: l.lot, species: l.species, boat: l.boat_name, grams_left: l.left, status: l.stage })) },
    { name: 'boats_30_days', description: 'Landed, binned, paid and takings per boat', inputSchema: object({}), run: () => boatReport().map(({ id: _, ...b }) => b) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Harbour Catch is running: http://localhost:${await build().listen()}`)
