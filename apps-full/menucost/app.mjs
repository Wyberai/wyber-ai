// Menucost: kitchen costing. Ingredients by pack price and yield, recipes and
// sub-recipes, margin after tax, allergens that follow through, price changes.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS ingredients(id TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, pack_size REAL NOT NULL, pack_price INTEGER NOT NULL, yield INTEGER NOT NULL DEFAULT 100, allergens TEXT NOT NULL DEFAULT '', supplier TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS recipes(id TEXT PRIMARY KEY, name TEXT NOT NULL, portions REAL NOT NULL, price INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'idea', method TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS parts(id TEXT PRIMARY KEY, recipe_id TEXT NOT NULL REFERENCES recipes(id), ingredient_id TEXT REFERENCES ingredients(id), sub_id TEXT REFERENCES recipes(id), qty REAL NOT NULL);
CREATE TABLE IF NOT EXISTS price_log(id TEXT PRIMARY KEY, ingredient_id TEXT NOT NULL, was INTEGER NOT NULL, now INTEGER NOT NULL, at INTEGER NOT NULL, who TEXT NOT NULL);
`
export const ALLERGENS = ['celery', 'gluten', 'crustaceans', 'eggs', 'fish', 'lupin', 'milk', 'molluscs', 'mustard', 'nuts', 'peanuts', 'sesame', 'soya', 'sulphites']
const STAGES = ['idea', 'costed', 'trialling', 'on menu']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'menucost', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3041), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { kitchen: 'The Copper Pan', currency: 'USD', target: '70', tax: '10' })
      if (process.env.SAMPLE === 'off') return
      for (const i of [['flour', 'Flour', 'g', 16000, 1400, 100, 'gluten'], ['butter', 'Butter', 'g', 2000, 1600, 100, 'milk'], ['egg', 'Eggs', 'each', 180, 4200, 100, 'eggs'], ['leek', 'Leeks', 'g', 5000, 1500, 70, ''], ['cream', 'Double cream', 'ml', 2000, 900, 100, 'milk'], ['cheese', 'Cheddar', 'g', 2500, 2400, 95, 'milk']]) run('INSERT OR IGNORE INTO ingredients(id,name,unit,pack_size,pack_price,yield,allergens) VALUES(?,?,?,?,?,?,?)', ...i)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['kitchen', 'currency', 'target', 'tax'] })

  const ingredient = (iid) => { const i = get('SELECT * FROM ingredients WHERE id=?', String(iid)); must(i, 'Ingredient not found', 404); return i }
  const recipe = (rid) => { const r = get('SELECT * FROM recipes WHERE id=?', String(rid)); must(r, 'Recipe not found', 404); return r }
  // Cost per unit you can actually use, after trimming and waste.
  const unitCost = (i) => i.pack_price / i.pack_size / (i.yield / 100)
  function cost(rid, seen = new Set()) {
    must(!seen.has(rid), 'A recipe cannot contain itself', 409)
    seen.add(rid)
    let total = 0
    const allergens = new Set(), lines = []
    for (const p of all('SELECT * FROM parts WHERE recipe_id=? ORDER BY rowid', rid)) {
      if (p.ingredient_id) {
        const i = ingredient(p.ingredient_id)
        const c = p.qty * unitCost(i)
        total += c
        for (const a of i.allergens.split(',').filter(Boolean)) allergens.add(a)
        lines.push({ id: p.id, name: i.name, qty: p.qty, unit: i.unit, cost: Math.round(c) })
      } else {
        const sub = recipe(p.sub_id)
        const s = cost(sub.id, new Set(seen))
        const c = p.qty * s.total / sub.portions
        total += c
        s.allergens.forEach((a) => allergens.add(a))
        lines.push({ id: p.id, name: sub.name, qty: p.qty, unit: 'portion', cost: Math.round(c) })
      }
    }
    return { total, allergens: [...allergens].sort(), lines }
  }
  function shape(r) {
    const c = cost(r.id)
    const portion = c.total / r.portions
    const net = r.price / (1 + Number(setting('tax')) / 100)
    const target = Number(setting('target'))
    const margin = r.price ? Math.round((net - portion) / net * 1000) / 10 : null
    return { ...r, portionCost: Math.round(portion), batchCost: Math.round(c.total), allergens: c.allergens, lines: c.lines, margin, under: margin != null && margin < target, suggested: Math.ceil(portion / (1 - target / 100) * (1 + Number(setting('tax')) / 100) / 10) * 10 }
  }
  const recipes = () => all('SELECT * FROM recipes ORDER BY name').map(shape)
  const addPart = (rid, b) => tx(() => {
    const r = recipe(rid)
    const qty = Number(b.qty)
    must(qty > 0 && qty < 1e7, 'Enter a quantity')
    must(!!b.ingredientId !== !!b.subId, 'Choose an ingredient or a sub-recipe')
    if (b.ingredientId) ingredient(b.ingredientId); else recipe(b.subId)
    run('INSERT INTO parts VALUES(?,?,?,?,?)', id(), r.id, b.ingredientId || null, b.subId || null, qty)
    for (const x of all('SELECT id FROM recipes')) cost(x.id)
  })
  const reprice = (iid, price, who) => tx(() => {
    const i = ingredient(iid)
    const p = int(price, 'Pack price', 0, 1e9)
    if (p === i.pack_price) return { nowUnder: [] }
    const before = new Set(recipes().filter((r) => r.under).map((r) => r.id))
    run('UPDATE ingredients SET pack_price=? WHERE id=?', p, i.id)
    run('INSERT INTO price_log VALUES(?,?,?,?,?,?)', id(), i.id, i.pack_price, p, now().getTime(), who)
    const nowUnder = recipes().filter((r) => r.under && !before.has(r.id) && r.stage === 'on menu').map((r) => r.name)
    if (nowUnder.length) emit('margin.below_target', { ingredient: i.name, dishes: nowUnder })
    return { nowUnder }
  })
  const stage = (rid, to, user) => tx(() => {
    const r = shape(recipe(rid))
    must(STAGES.includes(to), 'Unknown stage')
    must(to === 'idea' || r.lines.length, 'Add the ingredients first', 409)
    must(to !== 'on menu' || r.price > 0, 'Set a selling price first', 409)
    must(to !== 'on menu' || user.role === 'owner', 'The head chef puts dishes on the menu', 403)
    run('UPDATE recipes SET stage=? WHERE id=?', to, r.id)
    audit(user.name, `${r.name}: ${to}`)
  })

  route('GET', '/api/recipes', 'staff', recipes)
  route('GET', '/api/recipes/:id', 'staff', ({ params }) => shape(recipe(params.id)))
  route('POST', '/api/recipes', 'staff', ({ body }) => { const rid = id(), portions = Number(body.portions); must(portions > 0 && portions < 10000, 'How many portions does it make?'); run('INSERT INTO recipes(id,name,portions) VALUES(?,?,?)', rid, str(body.name, 'Name', 120), portions); return { id: rid } })
  route('PATCH', '/api/recipes/:id', 'owner', ({ params, body }) => { const r = recipe(params.id); run('UPDATE recipes SET price=?, method=? WHERE id=?', body.price != null ? int(body.price, 'Price', 0, 1e8) : r.price, body.method != null ? text(body.method, 8000) : r.method, r.id) })
  route('POST', '/api/recipes/:id/parts', 'staff', ({ params, body }) => addPart(params.id, body))
  route('DELETE', '/api/parts/:id', 'staff', ({ params }) => { run('DELETE FROM parts WHERE id=?', params.id) })
  route('POST', '/api/recipes/:id/stage', 'staff', ({ params, body, user }) => stage(params.id, body.stage, user))
  route('GET', '/api/ingredients', 'staff', () => all('SELECT * FROM ingredients ORDER BY name').map((i) => ({ ...i, unitCost: unitCost(i), history: all('SELECT was, now, at FROM price_log WHERE ingredient_id=? ORDER BY at DESC LIMIT 5', i.id) })))
  route('POST', '/api/ingredients', 'staff', ({ body }) => { must(['g', 'ml', 'each'].includes(body.unit), 'Grams, millilitres or each'); const size = Number(body.packSize); must(size > 0, 'Enter the pack size'); const al = (Array.isArray(body.allergens) ? body.allergens : String(body.allergens ?? '').split(',')).map((a) => a.trim().toLowerCase()).filter(Boolean); must(al.every((a) => ALLERGENS.includes(a)), 'Unknown allergen: ' + al.find((a) => !ALLERGENS.includes(a))); run('INSERT INTO ingredients VALUES(?,?,?,?,?,?,?,?)', id(), str(body.name, 'Name', 120), body.unit, size, int(body.packPrice, 'Pack price', 0, 1e9), int(body.yield ?? 100, 'Usable %', 1, 100), al.join(','), text(body.supplier, 120)) })
  route('POST', '/api/ingredients/:id/price', 'owner', ({ params, body, user }) => reprice(params.id, body.price, user.name))
  route('GET', '/api/public/allergens', 'anyone', () => ({ kitchen: setting('kitchen'), dishes: recipes().filter((r) => r.stage === 'on menu').map((r) => ({ name: r.name, allergens: r.allergens })) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'dishes', description: 'Recipes with portion cost and price in cents, margin % and allergens', inputSchema: object({}), run: () => recipes().map(({ lines, method, ...r }) => r) },
    { name: 'recipe', description: 'One recipe with its costed lines', inputSchema: object({ recipeId: s }, ['recipeId']), run: (a) => shape(recipe(a.recipeId)) },
    { name: 'ingredients', description: 'Ingredients with pack price and cost per usable unit', inputSchema: object({}), run: () => all('SELECT * FROM ingredients ORDER BY name') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Menucost is running: http://localhost:${await build().listen()}`)
