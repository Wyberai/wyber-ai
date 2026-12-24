// Greenhand: tree planting you can point to. Each grove has a map position and
// a capacity, gifts buy numbered trees in it, planting days record what went in,
// survival counts are published, and every supporter gets a certificate.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS groves(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, place TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, species TEXT NOT NULL, capacity INTEGER NOT NULL, price INTEGER NOT NULL, about TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gifts(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, grove TEXT NOT NULL REFERENCES groves(id), trees INTEGER NOT NULL, first INTEGER, name TEXT NOT NULL, email TEXT NOT NULL, dedication TEXT NOT NULL, listed INTEGER NOT NULL, amount INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'pledged', received TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS plantings(id TEXT PRIMARY KEY, grove TEXT NOT NULL, date TEXT NOT NULL, trees INTEGER NOT NULL, volunteers INTEGER NOT NULL, note TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS surveys(id TEXT PRIMARY KEY, grove TEXT NOT NULL, date TEXT NOT NULL, checked INTEGER NOT NULL, alive INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'greenhand', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3141), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { charity: 'Greenhand', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['charity', 'currency'] })
  const today = () => isoDay(now())

  const grove = (g) => { const x = get('SELECT * FROM groves WHERE id=?', String(g)); must(x, 'Grove not found', 404); return x }
  const planted = (gid) => get('SELECT COALESCE(SUM(trees),0) n FROM plantings WHERE grove=?', gid).n
  // Only money actually received counts towards trees.
  const funded = (gid) => get("SELECT COALESCE(SUM(trees),0) n FROM gifts WHERE grove=? AND state='received'", gid).n
  const pledged = (gid) => get("SELECT COALESCE(SUM(trees),0) n FROM gifts WHERE grove=? AND state<>'cancelled'", gid).n
  const groves = () => all('SELECT * FROM groves ORDER BY name').map((g) => { const f = funded(g.id), p = planted(g.id), s = get('SELECT * FROM surveys WHERE grove=? ORDER BY date DESC, rowid DESC', g.id); return { ...g, funded: f, planted: p, room: g.capacity - pledged(g.id), survival: s ? { date: s.date, percent: Math.round((s.alive * 100) / s.checked), checked: s.checked } : null, stage: p >= g.capacity ? 'growing' : p > 0 ? 'planting' : 'collecting', plantings: all('SELECT date, trees, volunteers, note FROM plantings WHERE grove=? ORDER BY date DESC', g.id) } })

  const give = (b) => tx(() => { const g = grove(b.grove), trees = int(b.trees, 'Trees', 1, 10000); const room = g.capacity - pledged(g.id); must(trees <= room, room ? `Only ${room} places left in this grove` : 'This grove is full', 409); const token = id() + id(), to = email(b.email); run('INSERT INTO gifts(id,token,grove,trees,name,email,dedication,listed,amount,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, g.id, trees, str(b.name, 'Name', 60), to, text(b.dedication, 120), b.listed ? 1 : 0, trees * g.price, today()); notify(to, `Thank you: ${trees} tree(s) in ${g.name}`, `/?gift=${token}`); emit('gift.pledged', { trees }); return { token, amount: trees * g.price } })
  // Tree numbers are given when the money arrives, so there are no gaps.
  const receive = (gid, user) => tx(() => { const x = get('SELECT * FROM gifts WHERE id=?', String(gid)); must(x && x.state === 'pledged', 'Not waiting for money', 409); const first = get("SELECT COALESCE(MAX(first+trees),1) n FROM gifts WHERE grove=? AND state='received'", x.grove).n; run("UPDATE gifts SET state='received', received=?, first=? WHERE id=?", today(), first, x.id); notify(x.email, `Your trees are numbered ${first} to ${first + x.trees - 1}`, `/?gift=${x.token}`); audit(user.name, `gift received ${x.trees}`) })
  const plant = (gid, b, user) => tx(() => { const g = grove(gid), date = day(b.date); must(date <= today(), 'Record planting after it has happened'); const trees = int(b.trees, 'Trees planted', 1, 100000); const unplanted = funded(g.id) - planted(g.id); must(trees <= unplanted, `Only ${unplanted} funded trees are waiting`, 409); run('INSERT INTO plantings VALUES(?,?,?,?,?,?)', id(), g.id, date, trees, int(b.volunteers || 0, 'Volunteers', 0, 10000), text(b.note, 300)); audit(user.name, `planted ${trees} in ${g.name}`); emit('trees.planted', { grove: g.name, trees }) })
  const survey = (gid, b, user) => { const g = grove(gid), checked = int(b.checked, 'Trees checked', 1, 1e6), alive = int(b.alive, 'Alive', 0, 1e6); must(checked <= planted(g.id), 'You cannot check more trees than were planted', 409); must(alive <= checked, 'Alive cannot exceed checked'); run('INSERT INTO surveys VALUES(?,?,?,?,?)', id(), g.id, today(), checked, alive); audit(user.name, `survey ${g.name}`) }
  const totals = () => ({ planted: get('SELECT COALESCE(SUM(trees),0) n FROM plantings').n, funded: get("SELECT COALESCE(SUM(trees),0) n FROM gifts WHERE state='received'").n, raised: get("SELECT COALESCE(SUM(amount),0) n FROM gifts WHERE state='received'").n })

  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), groves: groves(), totals: totals(), gifts: all('SELECT x.id, x.trees, x.first, x.name, x.email, x.dedication, x.amount, x.state, x.at, g.name grove_name FROM gifts x JOIN groves g ON g.id=x.grove ORDER BY x.state<>\'pledged\', x.rowid DESC LIMIT 100') }))
  route('POST', '/api/groves', 'owner', ({ body }) => { const lat = Number(body.lat), lon = Number(body.lon); must(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && body.lat !== '' && body.lon !== '', 'Latitude and longitude'); run('INSERT INTO groves VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET place=excluded.place, lat=excluded.lat, lon=excluded.lon, species=excluded.species, capacity=excluded.capacity, price=excluded.price, about=excluded.about', id(), str(body.name, 'Grove', 60), str(body.place, 'Place', 80), lat, lon, str(body.species, 'Species', 120), int(body.capacity, 'Capacity', 1, 1e6), int(body.price, 'Price a tree', 1, 1e7), str(body.about, 'About', 300)) })
  route('POST', '/api/gifts/:id/received', 'staff', ({ params, user }) => receive(params.id, user))
  route('POST', '/api/gifts/:id/cancel', 'staff', ({ params }) => { const r = run("UPDATE gifts SET state='cancelled' WHERE id=? AND state='pledged'", params.id); must(r.changes, 'Only an unpaid pledge can be cancelled', 409) })
  route('POST', '/api/groves/:id/plant', 'staff', ({ params, body, user }) => plant(params.id, body, user))
  route('POST', '/api/groves/:id/survey', 'staff', ({ params, body, user }) => survey(params.id, body, user))

  route('GET', '/api/public/groves', 'anyone', () => { const { raised, ...t } = totals(); return { charity: setting('charity'), currency: setting('currency'), groves: groves(), totals: t, supporters: all("SELECT x.name, x.trees, x.dedication, g.name grove FROM gifts x JOIN groves g ON g.id=x.grove WHERE x.listed=1 AND x.state='received' ORDER BY x.rowid DESC LIMIT 20") } })
  route('POST', '/api/public/give', 'anyone', ({ body, req }) => { limit('tree:' + req.socket.remoteAddress, 10); return give(body) })
  route('GET', '/api/public/gift/:token', 'anyone', ({ params }) => { const x = get('SELECT * FROM gifts WHERE token=?', params.token); must(x, 'Gift not found', 404); const g = groves().find((y) => y.id === x.grove); return { charity: setting('charity'), currency: setting('currency'), name: x.name, trees: x.trees, first: x.first, last: x.first ? x.first + x.trees - 1 : null, dedication: x.dedication, amount: x.amount, state: x.state, grove: { name: g.name, place: g.place, lat: g.lat, lon: g.lon, species: g.species, planted: g.planted, survival: g.survival }, planted: x.first !== null && x.first + x.trees - 1 <= g.planted } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'grove_progress', description: 'Funded, planted and surviving trees per grove', inputSchema: object({}), run: () => groves().map((g) => ({ grove: g.name, place: g.place, capacity: g.capacity, funded: g.funded, planted: g.planted, survival: g.survival, status: g.stage })) },
    { name: 'pledges_waiting', description: 'Pledges not yet paid, without personal details', inputSchema: object({}), run: () => all("SELECT g.name grove, x.trees, x.amount, x.at FROM gifts x JOIN groves g ON g.id=x.grove WHERE x.state='pledged'") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Greenhand is running: http://localhost:${await build().listen()}`)
