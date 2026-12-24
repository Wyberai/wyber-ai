// Allergy Aware: safe plates when eating out. Each person's allergens, places
// with the dishes you have asked about, which dishes are clear for who is
// coming, how old that answer is, and a card to hand the kitchen.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
export const ALLERGENS = ['celery', 'gluten', 'crustaceans', 'eggs', 'fish', 'lupin', 'milk', 'molluscs', 'mustard', 'tree nuts', 'peanuts', 'sesame', 'soya', 'sulphites']
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS eaters(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, avoids TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, name TEXT NOT NULL, town TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'suggested', asked TEXT, note TEXT NOT NULL DEFAULT '', visited TEXT, UNIQUE(name, town));
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY, place TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE, name TEXT NOT NULL, contains TEXT NOT NULL, traces TEXT NOT NULL, UNIQUE(place, name));
`
const list = (v) => { const a = Array.isArray(v) ? v.map(String) : []; must(a.every((x) => ALLERGENS.includes(x)), 'Unknown allergen'); return [...new Set(a)] }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'allergy-aware', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3250), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { household: 'Allergy Aware' }) })
  const { route, all, get, run, tx, audit, now } = app
  common(app, { editable: ['household'] })
  const today = () => isoDay(now())
  const eaters = () => all('SELECT * FROM eaters ORDER BY name').map((e) => ({ ...e, avoids: JSON.parse(e.avoids) }))
  const place = (pid) => { const p = get('SELECT * FROM places WHERE id=?', String(pid)); must(p, 'Place not found', 404); return p }
  // A dish is clear only if neither its ingredients nor its traces touch anyone
  // coming. Answers over six months old are marked to ask again.
  const view = (p, ids) => { const who = eaters().filter((e) => !ids?.length || ids.includes(e.id)); const avoid = new Set(who.flatMap((e) => e.avoids)); const dishes = all('SELECT * FROM dishes WHERE place=? ORDER BY name', p.id).map((d) => { const has = JSON.parse(d.contains), may = JSON.parse(d.traces); const hit = has.filter((a) => avoid.has(a)), risk = may.filter((a) => avoid.has(a) && !has.includes(a)); return { id: d.id, name: d.name, contains: has, traces: may, hit, risk, verdict: hit.length ? 'no' : risk.length ? 'ask' : 'clear' } }); return { ...p, stage: p.state, stale: !!p.asked && p.asked < addDays(today(), -180), dishes, clear: dishes.filter((d) => d.verdict === 'clear').length } }
  const places = (ids) => all('SELECT * FROM places ORDER BY name').map((p) => view(p, ids)).sort((a, b) => b.clear - a.clear)
  const card = (ids) => { const who = eaters().filter((e) => !ids?.length || ids.includes(e.id)); return who.filter((e) => e.avoids.length).map((e) => ({ name: e.name, avoids: e.avoids })) }
  const addDish = (pid, b) => tx(() => { const p = place(pid); const name = str(b.name, 'Dish', 80); run('INSERT INTO dishes VALUES(?,?,?,?,?) ON CONFLICT(place,name) DO UPDATE SET contains=excluded.contains, traces=excluded.traces', id(), p.id, name, JSON.stringify(list(b.contains)), JSON.stringify(list(b.traces))); run("UPDATE places SET asked=?, state=CASE WHEN state='suggested' THEN 'checked' ELSE state END WHERE id=?", today(), p.id) })

  route('GET', '/api/table', 'staff', ({ query }) => { const ids = String(query.who ?? '').split(',').filter(Boolean); return { allergens: ALLERGENS, eaters: eaters(), places: places(ids), card: card(ids) } })
  route('POST', '/api/eaters', 'staff', ({ body }) => { run('INSERT INTO eaters VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET avoids=excluded.avoids', id(), str(body.name, 'Name', 40), JSON.stringify(list(body.avoids))) })
  route('DELETE', '/api/eaters/:id', 'staff', ({ params, user }) => { run('DELETE FROM eaters WHERE id=?', params.id); audit(user.name, 'removed an eater') })
  route('POST', '/api/places', 'staff', ({ body }) => { const name = str(body.name, 'Place', 60), town = text(body.town, 60); must(!get('SELECT 1 FROM places WHERE name=? AND town=?', name, town), 'Already there', 409); run('INSERT INTO places(id,name,town) VALUES(?,?,?)', id(), name, town) })
  route('POST', '/api/places/:id/dishes', 'staff', ({ params, body }) => addDish(params.id, body))
  route('POST', '/api/places/:id/visit', 'staff', ({ params, body }) => { const p = place(params.id); must(p.state !== 'suggested', 'Check a dish with them first', 409); run("UPDATE places SET state='visited', visited=?, note=? WHERE id=?", today(), text(body.note, 200), p.id) })
  route('DELETE', '/api/dishes/:id', 'staff', ({ params }) => { run('DELETE FROM dishes WHERE id=?', params.id) })
  route('DELETE', '/api/places/:id', 'staff', ({ params, user }) => { const p = place(params.id); run('DELETE FROM places WHERE id=?', p.id); audit(user.name, `removed ${p.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'where_can_we_eat', description: 'Places with dishes recorded as clear for the named people (all if none named). Records can be out of date: always tell the kitchen.', inputSchema: object({ names: { type: 'array', items: { type: 'string' } } }), run: (a) => { const names = (a.names ?? []).map((n) => String(n).toLowerCase()); const ids = eaters().filter((e) => names.includes(e.name.toLowerCase())).map((e) => e.id); must(!names.length || ids.length === names.length, 'Unknown name', 404); return places(ids).filter((p) => p.clear).map((p) => ({ place: p.name, town: p.town, clear: p.dishes.filter((d) => d.verdict === 'clear').map((d) => d.name), last_checked: p.asked, check_again: p.stale })) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Allergy Aware is running: http://localhost:${await build().listen()}`)
