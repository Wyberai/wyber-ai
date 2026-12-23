// Bakeplan: a bakery. Recipes in grams, orders for a date within the cut-off,
// a production sheet scaled from orders, ingredient totals and allergens.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, allergens TEXT NOT NULL, per INTEGER NOT NULL, recipe TEXT NOT NULL, lead INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'ordered', paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS batches(date TEXT NOT NULL, product TEXT NOT NULL, stage TEXT NOT NULL, extra INTEGER NOT NULL DEFAULT 0, made INTEGER, PRIMARY KEY(date, product));
`
export const STAGES = ['ordered', 'mixing', 'proving', 'baked']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'bakeplan', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3088), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { bakery: 'Morning Stone Bakery', currency: 'USD', cutoff: '15' })
      if (process.env.SAMPLE === 'off') return
      const add = (name, price, allergens, per, recipe) => run('INSERT OR IGNORE INTO products(id,name,price,allergens,per,recipe,lead) VALUES(?,?,?,?,?,?,1)', id(), name, price, allergens, per, JSON.stringify(recipe))
      add('Country sourdough', 650, 'wheat', 10, [['Strong flour', 5000], ['Water', 3600], ['Levain', 1000], ['Salt', 100]])
      add('Butter croissant', 320, 'wheat, milk, egg', 24, [['Flour', 1000], ['Butter', 560], ['Milk', 400], ['Sugar', 100], ['Yeast', 20], ['Salt', 20]])
      add('Rye loaf', 700, 'rye', 8, [['Rye flour', 3200], ['Water', 2700], ['Rye sour', 900], ['Salt', 70]])
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['bakery', 'currency', 'cutoff'] })
  const today = () => isoDay(now())

  const product = (p) => { const x = get('SELECT * FROM products WHERE id=?', String(p)); must(x, 'Product not found', 404); return { ...x, recipe: JSON.parse(x.recipe) } }
  const products = () => all('SELECT id FROM products WHERE active=1 ORDER BY name').map((x) => product(x.id))
  // Orders close at the cut-off hour, the product's lead days before collection.
  const earliest = (lead) => addDays(today(), lead + (now().getHours() >= Number(setting('cutoff')) ? 1 : 0))
  const place = (b, staff) => tx(() => {
    const date = day(b.date), to = email(b.email)
    must(Array.isArray(b.items) && b.items.length, 'Add something to the order')
    let total = 0
    const items = b.items.filter((i) => Number(i.qty) > 0).map((i) => { const p = product(i.product); must(p.active, `${p.name} is no longer sold`, 409); const qty = int(i.qty, 'Quantity', 1, 500); const first = earliest(p.lead); must(date >= (staff ? today() : first), `${p.name} can be ordered from ${first}`, 409); total += p.price * qty; return { product: p.id, name: p.name, price: p.price, qty } })
    must(items.length, 'Add something to the order')
    must(date <= addDays(today(), 60), 'No more than two months ahead')
    const token = id() + id()
    run('INSERT INTO orders(id,token,customer,email,date,items,total,note) VALUES(?,?,?,?,?,?,?,?)', id(), token, str(b.customer, 'Name', 80), to, date, JSON.stringify(items), total, text(b.note, 300))
    notify(to, `Your order for ${date}`, `/?order=${token}`); emit('order.placed', { date, total })
    return { token, total }
  })
  const orderShape = (o) => ({ ...o, items: JSON.parse(o.items) })
  const cancel = (o) => { must(o.state === 'ordered', 'Already collected or cancelled', 409); must(JSON.parse(o.items).every((i) => o.date >= earliest(product(i.product).lead)), 'Too late to cancel: baking has been planned', 409); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) }
  // The sheet: ordered quantity plus shop extra, scaled from the recipe's batch size.
  const sheet = (date) => {
    const wanted = new Map()
    for (const o of all("SELECT items FROM orders WHERE date=? AND state<>'cancelled'", date)) for (const i of JSON.parse(o.items)) wanted.set(i.product, (wanted.get(i.product) ?? 0) + i.qty)
    const plan = new Map(all('SELECT * FROM batches WHERE date=?', date).map((b) => [b.product, b]))
    const rows = [...new Set([...wanted.keys(), ...plan.keys()])].map((pid) => { const p = product(pid); const b = plan.get(pid); const qty = (wanted.get(pid) ?? 0) + (b?.extra ?? 0); return { product: pid, name: p.name, allergens: p.allergens, ordered: wanted.get(pid) ?? 0, extra: b?.extra ?? 0, total: qty, stage: b?.stage ?? 'ordered', made: b?.made ?? null, ingredients: p.recipe.map(([n, g]) => [n, Math.ceil(g * qty / p.per)]) } }).filter((r) => r.total > 0).sort((a, b) => a.name.localeCompare(b.name))
    const totals = new Map()
    for (const r of rows) for (const [n, g] of r.ingredients) totals.set(n, (totals.get(n) ?? 0) + g)
    return { date, rows, ingredients: [...totals].sort((a, b) => b[1] - a[1]) }
  }
  const upsert = (date, pid) => run("INSERT OR IGNORE INTO batches(date,product,stage) VALUES(?,?,'ordered')", date, pid)
  const extra = (date, b) => tx(() => { const p = product(b.product); upsert(date, p.id); const row = get('SELECT stage FROM batches WHERE date=? AND product=?', date, p.id); must(row.stage === 'ordered', 'Mixing has started', 409); run('UPDATE batches SET extra=? WHERE date=? AND product=?', int(b.extra, 'Extra for the shop', 0, 2000), date, p.id) })
  const advance = (date, b, user) => tx(() => { must(date <= today() || date === addDays(today(), 1), 'Too early to start that day', 409); const r = sheet(date).rows.find((x) => x.product === b.product); must(r, 'Nothing to make', 404); const next = STAGES[STAGES.indexOf(r.stage) + 1]; must(next, 'Already baked', 409); upsert(date, r.product); run('UPDATE batches SET stage=?, made=? WHERE date=? AND product=?', next, next === 'baked' ? int(b.made ?? r.total, 'How many came out', 0, 5000) : null, date, r.product); audit(user.name, `${r.name} ${date}: ${next}`) })
  const late = (date) => sheet(date).rows.filter((r) => r.stage === 'baked' && r.made < r.ordered).map((r) => ({ name: r.name, short: r.ordered - r.made }))

  route('GET', '/api/day', 'staff', ({ query }) => { const date = query.date ? day(query.date) : addDays(today(), 1); return { today: today(), currency: setting('currency'), ...sheet(date), short: late(date), orders: all('SELECT * FROM orders WHERE date=? ORDER BY customer', date).map(orderShape), products: products() } })
  route('POST', '/api/orders', 'staff', ({ body }) => place(body, true))
  route('POST', '/api/orders/:id/collect', 'staff', ({ params }) => { const r = run("UPDATE orders SET state='collected', paid=1 WHERE id=? AND state='ordered'", params.id); must(r.changes, 'Already collected or cancelled', 409) })
  route('POST', '/api/days/:date/extra', 'staff', ({ params, body }) => extra(day(params.date), body))
  route('POST', '/api/days/:date/advance', 'staff', ({ params, body, user }) => advance(day(params.date), body, user))
  route('POST', '/api/products', 'owner', ({ body }) => { const recipe = (Array.isArray(body.recipe) ? body.recipe : []).map(([n, g]) => [str(n, 'Ingredient', 60), int(g, 'Grams', 1, 1e6)]); must(recipe.length, 'Add the recipe'); run('INSERT INTO products(id,name,price,allergens,per,recipe,lead) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, allergens=excluded.allergens, per=excluded.per, recipe=excluded.recipe, lead=excluded.lead, active=1', id(), str(body.name, 'Name', 80), int(body.price, 'Price', 0, 1e8), str(body.allergens, 'Allergens (write none if none)', 200), int(body.per, 'Batch makes', 1, 1000), JSON.stringify(recipe), int(body.lead ?? 1, 'Lead days', 0, 14)) })
  route('POST', '/api/products/:id/retire', 'owner', ({ params }) => { run('UPDATE products SET active=0 WHERE id=?', product(params.id).id) })

  route('GET', '/api/public/menu', 'anyone', () => ({ bakery: setting('bakery'), currency: setting('currency'), today: today(), products: products().map((p) => ({ id: p.id, name: p.name, price: p.price, allergens: p.allergens, from: earliest(p.lead) })) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('order:' + req.socket.remoteAddress, 8); return place(body, false) })
  const byToken = (t) => { const o = get('SELECT * FROM orders WHERE token=?', t); must(o, 'Order not found', 404); return o }
  const view = (o) => ({ bakery: setting('bakery'), currency: setting('currency'), customer: o.customer, date: o.date, total: o.total, state: o.state, items: JSON.parse(o.items).map((i) => ({ name: i.name, qty: i.qty, price: i.price, allergens: product(i.product).allergens })) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/order/:token/cancel', 'anyone', ({ params, req }) => { limit('cancel:' + req.socket.remoteAddress, 8); cancel(byToken(params.token)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push({ name: 'bake_sheet', description: 'What to make on a date (YYYY-MM-DD) with ingredient grams', inputSchema: object({ date: s }, ['date']), run: (a) => sheet(day(a.date)) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Bakeplan is running: http://localhost:${await build().listen()}`)
