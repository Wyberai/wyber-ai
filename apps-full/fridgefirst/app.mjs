// Fridgefirst: eat it before it turns. What is in the fridge, freezer and
// cupboard with a use-by date, what to eat first, what got eaten and what got
// thrown, and a shopping list from what ran out.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS food(id TEXT PRIMARY KEY, name TEXT NOT NULL, where_ TEXT NOT NULL, amount TEXT NOT NULL, use_by TEXT NOT NULL, cost INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'in', gone TEXT);
CREATE TABLE IF NOT EXISTS shopping(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, ticked INTEGER NOT NULL DEFAULT 0);
`
// Days things usually keep, used when no date is given. A guide only: the date
// on the packet comes first.
export const KEEPS = { milk: 7, cream: 5, yoghurt: 14, cheese: 21, eggs: 21, ham: 4, chicken: 2, mince: 2, fish: 2, leftovers: 3, salad: 4, spinach: 4, berries: 4, bread: 4, carrots: 21, peppers: 8 }
const PLACES = ['Fridge', 'Freezer', 'Cupboard']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fridgefirst', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3263), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { kitchen: 'Fridgefirst', currency: 'USD' }) })
  const { route, all, get, run, tx, now } = app
  const { setting } = common(app, { editable: ['kitchen', 'currency'] })
  const today = () => isoDay(now())
  const keeps = (name, where) => { const hit = Object.entries(KEEPS).find(([k]) => name.toLowerCase().includes(k)); return where === 'Freezer' ? 90 : where === 'Cupboard' ? 180 : hit ? hit[1] : 5 }
  const view = (f) => { const days = Math.round((Date.parse(f.use_by) - Date.parse(today())) / 86400000); return { ...f, days, stage: f.state === 'eaten' ? 'eaten' : days <= 2 ? 'use soon' : 'fresh' } }
  const inStock = () => all("SELECT * FROM food WHERE state='in' ORDER BY use_by, name").map(view)
  const add = (b) => { const name = str(b.name, 'Food', 60); const where = PLACES.includes(b.where_) ? b.where_ : 'Fridge'; run('INSERT INTO food(id,name,where_,amount,use_by,cost) VALUES(?,?,?,?,?,?)', id(), name, where, text(b.amount, 30), b.use_by ? day(b.use_by) : addDays(today(), keeps(name, where)), int(b.cost || 0, 'Cost', 0, 1e7)); run('DELETE FROM shopping WHERE name=?', name.toLowerCase()) }
  const one = (fid) => { const f = get("SELECT * FROM food WHERE id=? AND state='in'", String(fid)); must(f, 'Not in the kitchen', 404); return f }
  const gone = (fid, b) => tx(() => { const f = one(fid); must(b.how === 'eaten' || b.how === 'binned', 'Eaten or binned?'); run('UPDATE food SET state=?, gone=? WHERE id=?', b.how, today(), f.id); if (b.again) run('INSERT OR IGNORE INTO shopping(id,name) VALUES(?,?)', id(), f.name.toLowerCase()) })
  // Moving to the freezer restarts the clock.
  const freeze = (fid) => { const f = one(fid); must(f.where_ !== 'Freezer', 'Already frozen', 409); run("UPDATE food SET where_='Freezer', use_by=? WHERE id=?", addDays(today(), 90), f.id) }
  const waste = () => { const since = addDays(today(), -30); const n = (state) => get('SELECT COUNT(*) n, COALESCE(SUM(cost),0) c FROM food WHERE state=? AND gone>=?', state, since); const eaten = n('eaten'), binned = n('binned'); return { eaten: eaten.n, binned: binned.n, lost: binned.c, saved: eaten.n + binned.n ? Math.round((eaten.n / (eaten.n + binned.n)) * 100) : null, worst: all("SELECT lower(name) name, COUNT(*) value FROM food WHERE state='binned' AND gone>=? GROUP BY lower(name) ORDER BY value DESC LIMIT 5", since) } }

  route('GET', '/api/kitchen', 'staff', () => ({ today: today(), currency: setting('currency'), places: PLACES, food: inStock(), shopping: all('SELECT * FROM shopping ORDER BY ticked, name'), waste: waste() }))
  route('POST', '/api/food', 'staff', ({ body }) => add(body))
  route('POST', '/api/food/:id/gone', 'staff', ({ params, body }) => gone(params.id, body))
  route('POST', '/api/food/:id/freeze', 'staff', ({ params }) => freeze(params.id))
  route('POST', '/api/shopping', 'staff', ({ body }) => { run('INSERT OR IGNORE INTO shopping(id,name) VALUES(?,?)', id(), str(body.name, 'Item', 60).toLowerCase()) })
  route('POST', '/api/shopping/:id/tick', 'staff', ({ params }) => { run('UPDATE shopping SET ticked=1-ticked WHERE id=?', params.id) })
  route('POST', '/api/shopping/clear', 'staff', () => { run('DELETE FROM shopping WHERE ticked=1') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'eat_first', description: 'Food closest to or past its use-by date. Check the packet and smell before trusting these dates.', inputSchema: object({}), run: () => inStock().slice(0, 12).map(({ name, where_, use_by, days }) => ({ name, where: where_, use_by, days_left: days })) },
    { name: 'add_to_shopping', description: 'Add an item to the shopping list', inputSchema: object({ name: { type: 'string' } }, ['name']), run: (a) => { run('INSERT OR IGNORE INTO shopping(id,name) VALUES(?,?)', id(), str(a.name, 'Item', 60).toLowerCase()); return { added: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fridgefirst is running: http://localhost:${await build().listen()}`)
