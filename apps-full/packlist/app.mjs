// Packlist: never forget the charger. A trip built from reusable kits, each
// thing moving from needed to found to packed, shared with whoever is coming,
// quantities worked out from the nights away, and a last check before leaving.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kits(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, things TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, name TEXT NOT NULL, leaves TEXT NOT NULL, nights INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS things(id TEXT PRIMARY KEY, trip TEXT NOT NULL REFERENCES trips(id), name TEXT NOT NULL, qty INTEGER NOT NULL, who TEXT, state TEXT NOT NULL DEFAULT 'needed', vital INTEGER NOT NULL DEFAULT 0);
`
const STATES = ['needed', 'found', 'packed']
// A kit line is "Socks /night" for one per night, or "Passport !" for something vital.
export const parse = (line, nights) => { let name = line.trim(), qty = 1, vital = 0; if (name.endsWith('!')) { vital = 1; name = name.slice(0, -1).trim() } if (name.endsWith('/night')) { qty = Math.max(1, nights); name = name.slice(0, -6).trim() } return { name, qty, vital } }

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'packlist', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3215), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { home: 'Packlist' }); if (!all('SELECT 1 FROM kits').length) for (const [n, t] of [['Every trip', ['Phone charger !', 'Toothbrush', 'Medicines !', 'Underwear /night', 'Socks /night', 'T-shirt /night', 'Keys !']], ['Abroad', ['Passport !', 'Travel adaptor', 'Insurance details !']], ['Beach', ['Swimwear', 'Sun cream', 'Towel']], ['Camping', ['Tent !', 'Sleeping bag !', 'Torch', 'Matches']]]) run('INSERT INTO kits VALUES(?,?,?)', id(), n, JSON.stringify(t)) } })
  const { route, all, get, run, tx, audit, now } = app
  common(app, { editable: ['home'], onRemove: (pid) => run('UPDATE things SET who=NULL WHERE who=?', pid) })
  const today = () => isoDay(now())
  const kits = () => all('SELECT * FROM kits ORDER BY rowid').map((k) => ({ ...k, things: JSON.parse(k.things) }))
  const view = (t) => { const things = all('SELECT t.*, u.name who_name FROM things t LEFT JOIN users u ON u.id=t.who WHERE t.trip=? ORDER BY t.vital DESC, t.name', t.id); return { ...t, things, packed: things.filter((x) => x.state === 'packed').length, missing: things.filter((x) => x.vital && x.state !== 'packed').map((x) => x.name), daysAway: Math.round((Date.parse(t.leaves) - Date.parse(today())) / 864e5) } }
  const trips = () => all('SELECT * FROM trips WHERE date(leaves, ?) >= ? ORDER BY leaves', '+90 days', today()).map(view)
  const trip = (tid) => { const t = get('SELECT * FROM trips WHERE id=?', String(tid)); must(t, 'Trip not found', 404); return t }
  const addThing = (tid, name, qty, vital) => { if (get('SELECT 1 FROM things WHERE trip=? AND lower(name)=lower(?)', tid, name)) return false; run('INSERT INTO things(id,trip,name,qty,vital) VALUES(?,?,?,?,?)', id(), tid, name, qty, vital); return true }
  const plan = (b) => tx(() => { const leaves = day(b.leaves), nights = int(b.nights, 'Nights', 0, 90); must(leaves >= addDays(today(), -1), 'That has passed'); const tid = id(); run('INSERT INTO trips VALUES(?,?,?,?)', tid, str(b.name, 'Trip', 60), leaves, nights); const chosen = kits().filter((k) => (Array.isArray(b.kits) ? b.kits : []).includes(k.id)); for (const k of chosen) for (const line of k.things) { const p = parse(line, nights); addThing(tid, p.name, p.qty, p.vital) } return { id: tid } })
  const change = (iid, b, user) => { const x = get('SELECT * FROM things WHERE id=?', String(iid)); must(x, 'Not found', 404); if (b.state !== undefined) { must(STATES.includes(b.state), 'Needed, found or packed'); run('UPDATE things SET state=?, who=COALESCE(who,?) WHERE id=?', b.state, user.id, x.id) } else { if (b.who) must(get('SELECT 1 FROM users WHERE id=? AND active=1', b.who), 'Person not found', 404); run('UPDATE things SET who=? WHERE id=?', b.who || null, x.id) } }

  route('GET', '/api/bags', 'staff', ({ user }) => ({ today: today(), me: user.id, people: all('SELECT id, name FROM users WHERE active=1 ORDER BY name'), kits: kits(), trips: trips() }))
  route('POST', '/api/trips', 'staff', ({ body }) => plan(body))
  route('POST', '/api/trips/:id/things', 'staff', ({ params, body }) => { const t = trip(params.id), p = parse(str(body.name, 'Thing', 60), t.nights); must(addThing(t.id, p.name, p.qty, p.vital), 'Already on the list', 409) })
  route('POST', '/api/things/:id', 'staff', ({ params, body, user }) => change(params.id, body, user))
  route('DELETE', '/api/things/:id', 'staff', ({ params }) => { run('DELETE FROM things WHERE id=?', params.id) })
  route('DELETE', '/api/trips/:id', 'staff', ({ params, user }) => tx(() => { const t = trip(params.id); run('DELETE FROM things WHERE trip=?', t.id); run('DELETE FROM trips WHERE id=?', t.id); audit(user.name, `deleted ${t.name}`) }))
  route('POST', '/api/kits', 'staff', ({ body }) => { const lines = (Array.isArray(body.things) ? body.things : []).map((l) => str(l, 'Thing', 60)); must(lines.length >= 1 && lines.length <= 100, 'One to a hundred things'); run('INSERT INTO kits VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET things=excluded.things', id(), str(body.name, 'Kit', 40), JSON.stringify(lines)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'next_trip_packing', description: 'What is still to pack for the next trip', inputSchema: object({}), run: () => { const t = trips().find((x) => x.leaves >= today()); return t ? { trip: t.name, leaves: t.leaves, left: t.things.filter((x) => x.state !== 'packed').map((x) => ({ name: x.name, qty: x.qty, who: x.who_name, vital: !!x.vital })) } : { trip: null } } },
    { name: 'add_to_next_trip', description: 'Add a thing to the next trip’s list', inputSchema: object({ name: { type: 'string' } }, ['name']), run: ({ name }) => { const t = trips().find((x) => x.leaves >= today()); must(t, 'No trip planned', 404); const p = parse(str(name, 'Thing', 60), t.nights); return { added: addThing(t.id, p.name, p.qty, p.vital) } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Packlist is running: http://localhost:${await build().listen()}`)
