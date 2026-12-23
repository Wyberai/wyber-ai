// Tastebook: meals out worth repeating. Places and dishes with a score and a
// photo, a want-to-try list, search by dish or area, a "where shall we go" pick
// and a shareable list of favourites.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT NOT NULL, cuisine TEXT NOT NULL, price INTEGER NOT NULL, UNIQUE(name, area));
CREATE TABLE IF NOT EXISTS meals(id TEXT PRIMARY KEY, place TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE, date TEXT NOT NULL, dish TEXT NOT NULL, score INTEGER NOT NULL, again INTEGER NOT NULL, note TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '', who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS share(token TEXT PRIMARY KEY);
`
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tastebook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 600_000, port: options.port ?? Number(process.env.PORT || 3287), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { book: 'Tastebook' }) })
  const { route, all, get, run, tx, now, limit } = app
  const { setting } = common(app, { editable: ['book'] })
  const today = () => isoDay(now())
  // A place is tried once it has a meal; loved when it averages four or better
  // and someone would go again.
  const places = () => all('SELECT * FROM places ORDER BY name').map((p) => { const meals = all('SELECT * FROM meals WHERE place=? ORDER BY date DESC, rowid DESC', p.id); const score = meals.length ? Math.round((meals.reduce((t, m) => t + m.score, 0) / meals.length) * 10) / 10 : null; return { ...p, meals, score, stage: !meals.length ? 'want' : score >= 4 && meals.some((m) => m.again) ? 'loved' : 'tried', last: meals[0]?.date ?? null } })
  const addPlace = (b) => { const name = str(b.name, 'Place', 80), area = text(b.area, 60); const have = get('SELECT id FROM places WHERE name=? AND area=?', name, area); if (have) return { id: have.id }; const pid = id(); run('INSERT INTO places VALUES(?,?,?,?,?)', pid, name, area, text(b.cuisine, 40).toLowerCase(), int(b.price || 2, 'Price', 1, 4)); return { id: pid } }
  const addMeal = (b, user) => tx(() => { const p = get('SELECT id FROM places WHERE id=?', String(b.place)); must(p, 'Place not found', 404); const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not come'); run('INSERT INTO meals VALUES(?,?,?,?,?,?,?,?,?)', id(), p.id, date, str(b.dish, 'What you had', 80), int(b.score, 'Score', 1, 5), b.again ? 1 : 0, text(b.note, 300), picture(b.photo), user.name) })
  // Somewhere good you have not been to lately, or something on the want list.
  const pick = (cuisine) => { const list = places().filter((p) => (!cuisine || p.cuisine === cuisine) && p.stage !== 'tried').sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '')); return list[0] ?? null }

  route('GET', '/api/book', 'staff', () => ({ today: today(), places: places(), share: get('SELECT token FROM share')?.token ?? null }))
  route('POST', '/api/places', 'staff', ({ body }) => addPlace(body))
  route('POST', '/api/meals', 'staff', ({ body, user }) => addMeal(body, user))
  route('DELETE', '/api/meals/:id', 'staff', ({ params }) => { must(run('DELETE FROM meals WHERE id=?', params.id).changes, 'Not found', 404) })
  route('DELETE', '/api/places/:id', 'staff', ({ params }) => { must(run('DELETE FROM places WHERE id=?', params.id).changes, 'Not found', 404) })
  route('GET', '/api/pick', 'staff', ({ query }) => ({ place: pick(query.cuisine) }))
  route('POST', '/api/share', 'owner', ({ body }) => tx(() => { run('DELETE FROM share'); if (!body.off) run('INSERT INTO share VALUES(?)', id() + id()) }))
  // Friends see names, areas and best dishes of loved places, never notes,
  // photos or who ate there.
  route('GET', '/api/public/favourites/:token', 'anyone', ({ params, req }) => { limit('fav:' + req.socket.remoteAddress, 60); must(get('SELECT 1 FROM share WHERE token=?', params.token), 'This list is no longer shared', 404); return { book: setting('book'), places: places().filter((p) => p.stage === 'loved').map((p) => ({ name: p.name, area: p.area, cuisine: p.cuisine, price: p.price, order: [...p.meals].sort((a, b) => b.score - a.score)[0].dish })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'where_to_eat', description: 'Loved places and places still wanted, optionally by cuisine or area', inputSchema: object({ q: { type: 'string' } }), run: (a) => places().filter((p) => p.stage !== 'tried' && (!a.q || `${p.cuisine} ${p.area} ${p.name}`.toLowerCase().includes(String(a.q).toLowerCase()))).map((p) => ({ name: p.name, area: p.area, cuisine: p.cuisine, stage: p.stage, score: p.score, had: p.meals[0]?.dish ?? null })) },
    { name: 'add_to_try', description: 'Put a restaurant on the want-to-try list', inputSchema: object({ name: { type: 'string' }, area: { type: 'string' }, cuisine: { type: 'string' } }, ['name']), run: (a) => addPlace(a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tastebook is running: http://localhost:${await build().listen()}`)
