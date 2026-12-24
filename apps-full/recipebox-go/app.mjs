// Recipebox Go: cook from what you saved. Recipes with ingredients and steps,
// scaled to who is eating, a shopping list merged across the week's picks, a
// cook mode, and a note of when you last made each one.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS recipes(id TEXT PRIMARY KEY, name TEXT NOT NULL, serves INTEGER NOT NULL, minutes INTEGER NOT NULL, ingredients TEXT NOT NULL, steps TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', picked INTEGER, cooked TEXT, times INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS ticks(item TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS extras(name TEXT PRIMARY KEY);
`
// "200 g flour", "2 eggs", "salt" -> amount, unit and thing.
export function parse(line) {
  const m = String(line).trim().match(/^(\d+(?:\.\d+)?(?:\/\d+)?)\s*(g|kg|ml|l|tbsp|tsp|cups?|tins?)?\s+(.+)$/i)
  if (!m) return { qty: null, unit: '', item: String(line).trim().toLowerCase() }
  const [a, b] = m[1].split('/')
  return { qty: b ? Number(a) / Number(b) : Number(a), unit: (m[2] || '').toLowerCase().replace(/s$/, ''), item: m[3].trim().toLowerCase() }
}
const show = (qty, unit, item) => (qty === null ? item : `${Math.round(qty * 100) / 100}${unit ? ' ' + unit : ''} ${item}`)

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'recipebox-go', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3223), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Recipebox', eating: '2' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['home', 'eating'] })
  const today = () => isoDay(now())
  const view = (r, serves = Number(setting('eating'))) => ({ ...r, ingredients: JSON.parse(r.ingredients), scaled: JSON.parse(r.ingredients).map(parse).map((p) => show(p.qty === null ? null : (p.qty * serves) / r.serves, p.unit, p.item)), for: serves, steps: JSON.parse(r.steps), stage: r.picked ? 'shopping' : r.times ? 'cooked' : 'saved' })
  const recipes = () => all('SELECT * FROM recipes ORDER BY picked IS NULL, name').map((r) => view(r, r.picked ?? undefined))
  const recipe = (rid) => { const r = get('SELECT * FROM recipes WHERE id=?', String(rid)); must(r, 'Recipe not found', 404); return r }
  const lines = (v, label, max) => { const out = (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((s) => String(s).trim()).filter(Boolean); must(out.length >= 1 && out.length <= max, `Add ${label}, up to ${max} lines`); return out.map((s) => str(s, label, 300)) }
  const save = (b) => { const i = id(); run('INSERT INTO recipes(id,name,serves,minutes,ingredients,steps,source) VALUES(?,?,?,?,?,?,?)', i, str(b.name, 'Name', 80), int(b.serves, 'Serves', 1, 50), int(b.minutes, 'Minutes', 1, 1440), JSON.stringify(lines(b.ingredients, 'ingredients', 40)), JSON.stringify(lines(b.steps, 'steps', 30)), text(b.source, 200)); return { id: i } }
  // The same thing in the same unit across picked recipes is one line.
  const shopping = () => { const sum = new Map(); for (const r of all('SELECT * FROM recipes WHERE picked IS NOT NULL')) for (const p of JSON.parse(r.ingredients).map(parse)) { const key = p.unit + '|' + p.item; const had = sum.get(key) ?? { key, unit: p.unit, item: p.item, qty: null, from: [] }; if (p.qty !== null) had.qty = (had.qty ?? 0) + (p.qty * r.picked) / r.serves; had.from.push(r.name); sum.set(key, had) } for (const e of all('SELECT name FROM extras ORDER BY rowid')) sum.set('extra|' + e.name, { key: 'extra|' + e.name, unit: '', item: e.name, qty: null, from: [] }); const done = new Set(all('SELECT item FROM ticks').map((t) => t.item)); return [...sum.values()].map((x) => ({ key: x.key, label: show(x.qty, x.unit, x.item), from: [...new Set(x.from)], done: done.has(x.key) })).sort((a, b) => a.done - b.done || a.label.localeCompare(b.label)) }
  const pick = (rid, b) => { const r = recipe(rid); run('UPDATE recipes SET picked=? WHERE id=?', b.serves === 0 ? null : int(b.serves || setting('eating'), 'People', 1, 50), r.id) }
  const cooked = (rid) => tx(() => { const r = recipe(rid); run('UPDATE recipes SET picked=NULL, cooked=?, times=times+1 WHERE id=?', today(), r.id); if (!get('SELECT 1 FROM recipes WHERE picked IS NOT NULL')) run('DELETE FROM ticks'); emit('recipe.cooked', { name: r.name }) })

  route('GET', '/api/box', 'staff', () => ({ eating: Number(setting('eating')), recipes: recipes(), shopping: shopping() }))
  route('POST', '/api/recipes', 'staff', ({ body }) => save(body))
  route('POST', '/api/recipes/:id/pick', 'staff', ({ params, body }) => pick(params.id, body))
  route('POST', '/api/recipes/:id/cooked', 'staff', ({ params }) => cooked(params.id))
  route('DELETE', '/api/recipes/:id', 'staff', ({ params, user }) => { const r = recipe(params.id); run('DELETE FROM recipes WHERE id=?', r.id); audit(user.name, `deleted ${r.name}`) })
  route('POST', '/api/shopping/tick', 'staff', ({ body }) => { const key = str(body.key, 'Item', 320); if (get('SELECT 1 FROM ticks WHERE item=?', key)) run('DELETE FROM ticks WHERE item=?', key); else run('INSERT INTO ticks VALUES(?)', key) })
  route('POST', '/api/shopping/extra', 'staff', ({ body }) => { run('INSERT OR IGNORE INTO extras VALUES(?)', str(body.name, 'Item', 80).toLowerCase()) })
  route('POST', '/api/shopping/clear', 'staff', () => { for (const t of all('SELECT item FROM ticks')) if (t.item.startsWith('extra|')) run('DELETE FROM extras WHERE name=?', t.item.slice(6)); run('DELETE FROM ticks') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'search_recipes', description: 'Saved recipes that use an ingredient or match a name', inputSchema: object({ query: { type: 'string' } }, ['query']), run: ({ query }) => { const q = String(query).toLowerCase(); return recipes().filter((r) => (r.name + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q)).map(({ name, minutes, times, cooked }) => ({ name, minutes, times_cooked: times, last_cooked: cooked })) } },
    { name: 'shopping_list', description: 'What still needs buying for the picked recipes', inputSchema: object({}), run: () => shopping().filter((x) => !x.done).map((x) => x.label) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Recipebox Go is running: http://localhost:${await build().listen()}`)
