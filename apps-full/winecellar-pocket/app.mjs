// Winecellar Pocket: what to open tonight. Bottles with where they are and
// their drinking window, ready or resting worked out from the year, a pick to
// suit the meal, and a note when a bottle is opened.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS wines(id TEXT PRIMARY KEY, name TEXT NOT NULL, maker TEXT NOT NULL, vintage INTEGER, colour TEXT NOT NULL, from_ INTEGER NOT NULL, to_ INTEGER NOT NULL, rack TEXT NOT NULL, count INTEGER NOT NULL, price INTEGER NOT NULL, goes TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS opened(id TEXT PRIMARY KEY, wine TEXT NOT NULL, date TEXT NOT NULL, score INTEGER, words TEXT NOT NULL DEFAULT '', who TEXT NOT NULL);
`
const COLOURS = ['red', 'white', 'rosé', 'sparkling', 'sweet']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'winecellar-pocket', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3242), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { cellar: 'The cellar', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['cellar', 'currency'] })
  const year = () => Number(isoDay(now()).slice(0, 4))
  const view = (w) => ({ ...w, stage: w.count === 0 ? 'opened' : year() < w.from_ ? 'resting' : 'ready', urgent: w.count > 0 && year() >= w.to_, past: w.count > 0 && year() > w.to_ })
  const wines = () => all('SELECT * FROM wines ORDER BY name').map(view)
  const wine = (wid) => { const w = get('SELECT * FROM wines WHERE id=?', String(wid)); must(w, 'Bottle not found', 404); return w }
  // Drink what is closest to the end of its window first, matching the meal if asked.
  const pick = (meal, colour) => { const words = String(meal ?? '').toLowerCase().split(/\W+/).filter((x) => x.length > 2); return wines().filter((w) => w.stage === 'ready' && (!colour || w.colour === colour)).map((w) => ({ ...w, match: words.filter((x) => w.goes.toLowerCase().includes(x)).length })).filter((w) => !words.length || w.match).sort((a, b) => b.match - a.match || a.to_ - b.to_ || a.price - b.price).slice(0, 3) }
  const add = (b) => { must(COLOURS.includes(b.colour), 'Pick a colour'); const vintage = b.vintage ? int(b.vintage, 'Vintage', 1900, year()) : null; const from = int(b.from || year(), 'Drink from', 1900, 2150), to = int(b.to || from + 3, 'Drink to', 1900, 2150); must(to >= from, 'The window is backwards'); run('INSERT INTO wines VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), str(b.name, 'Wine', 80), text(b.maker, 80), vintage, b.colour, from, to, text(b.rack, 30), int(b.count || 1, 'Bottles', 1, 1000), int(b.price || 0, 'Price', 0, 1e8), text(b.goes, 120)) }
  const open = (wid, b, who) => tx(() => { const w = wine(wid); must(w.count > 0, 'None left', 409); run('UPDATE wines SET count=count-1 WHERE id=?', w.id); run('INSERT INTO opened VALUES(?,?,?,?,?,?)', id(), w.id, isoDay(now()), b.score ? int(b.score, 'Score 1 to 10', 1, 10) : null, text(b.words, 200), who) })
  const totals = () => { const list = wines().filter((w) => w.count > 0); return { bottles: list.reduce((s, w) => s + w.count, 0), value: list.reduce((s, w) => s + w.count * w.price, 0), ready: list.filter((w) => w.stage === 'ready').reduce((s, w) => s + w.count, 0), urgent: list.filter((w) => w.urgent).map((w) => w.id) } }

  route('GET', '/api/cellar', 'staff', () => ({ year: year(), currency: setting('currency'), wines: wines(), totals: totals(), log: all('SELECT o.*, w.name, w.vintage FROM opened o JOIN wines w ON w.id=o.wine ORDER BY o.rowid DESC LIMIT 20') }))
  route('GET', '/api/pick', 'staff', ({ query }) => ({ picks: pick(query.meal, query.colour) }))
  route('POST', '/api/wines', 'staff', ({ body }) => add(body))
  route('POST', '/api/wines/:id/open', 'staff', ({ params, body, user }) => open(params.id, body, user.name))
  route('POST', '/api/wines/:id/more', 'staff', ({ params, body }) => { const w = wine(params.id); run('UPDATE wines SET count=? WHERE id=?', int(w.count + int(body.count, 'Bottles', -1000, 1000), 'Bottles left', 0, 10000), w.id) })
  route('DELETE', '/api/wines/:id', 'staff', ({ params, user }) => { const w = wine(params.id); must(!get('SELECT 1 FROM opened WHERE wine=?', w.id), 'It has tasting notes. Set the count to zero.', 409); run('DELETE FROM wines WHERE id=?', w.id); audit(user.name, `deleted ${w.name}`) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['wine', 'maker', 'vintage', 'colour', 'bottles', 'rack', 'drink from', 'drink to', 'price each', 'goes with'], ...wines().map((w) => [w.name, w.maker, w.vintage ?? '', w.colour, w.count, w.rack, w.from_, w.to_, (w.price / 100).toFixed(2), w.goes])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'what_to_open', description: 'Suggest ready bottles from the cellar for a meal', inputSchema: object({ meal: { type: 'string' }, colour: { type: 'string', enum: COLOURS } }), run: (a) => pick(a.meal, a.colour).map(({ name, maker, vintage, colour, rack, to_ }) => ({ name, maker, vintage, colour, rack, drink_by: to_ })) },
    { name: 'cellar_summary', description: 'Bottle counts and what needs drinking', inputSchema: object({}), run: () => { const t = totals(); return { bottles: t.bottles, ready: t.ready, drink_soon: wines().filter((w) => w.urgent).map((w) => `${w.name} ${w.vintage ?? ''}`.trim()) } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Winecellar Pocket is running: http://localhost:${await build().listen()}`)
