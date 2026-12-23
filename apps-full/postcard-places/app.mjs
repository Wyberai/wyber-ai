// Postcard Places: keep where you want to go. Places with notes, photos and the
// best months, trips built from them, visits with a memory, and a postcard page
// you can send to someone.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL, why TEXT NOT NULL, months TEXT NOT NULL, days INTEGER NOT NULL, cost INTEGER NOT NULL, photo TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'dreaming', go_on TEXT, visited TEXT, memory TEXT NOT NULL DEFAULT '', share TEXT UNIQUE, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS votes(place TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE, person TEXT NOT NULL, PRIMARY KEY(place, person));
`
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'postcard-places', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 600_000, port: options.port ?? Number(process.env.PORT || 3269), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { collection: 'Postcard Places', currency: 'USD' }) })
  const { route, all, get, run, now, limit } = app
  const { setting } = common(app, { editable: ['collection', 'currency'] })
  const today = () => isoDay(now())
  const view = (p, uid) => ({ ...p, share: p.share, stage: p.state, months: JSON.parse(p.months), votes: get('SELECT COUNT(*) n FROM votes WHERE place=?', p.id).n, mine: !!get('SELECT 1 FROM votes WHERE place=? AND person=?', p.id, uid) })
  const places = (uid) => all('SELECT * FROM places').map((p) => view(p, uid)).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name))
  const one = (pid) => { const p = get('SELECT * FROM places WHERE id=?', String(pid)); must(p, 'Place not found', 404); return p }
  const months = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number))].filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).sort((a, b) => a - b)
  const add = (b, user) => run('INSERT INTO places(id,name,country,why,months,days,cost,photo,who) VALUES(?,?,?,?,?,?,?,?,?)', id(), str(b.name, 'Place', 80), text(b.country, 60), text(b.why, 300), JSON.stringify(months(b.months)), int(b.days || 3, 'Days', 1, 365), int(b.cost || 0, 'Rough cost', 0, 1e9), picture(b.photo), user.name)
  // Places worth going to in a month: in season or any time, most wanted first.
  const inMonth = (uid, m) => places(uid).filter((p) => p.state !== 'visited' && (!p.months.length || p.months.includes(m)))

  route('GET', '/api/places', 'staff', ({ user }) => ({ today: today(), currency: setting('currency'), places: places(user.id) }))
  route('POST', '/api/places', 'staff', ({ body, user }) => add(body, user))
  route('POST', '/api/places/:id/vote', 'staff', ({ params, user }) => { const p = one(params.id); if (!run('DELETE FROM votes WHERE place=? AND person=?', p.id, user.id).changes) run('INSERT INTO votes VALUES(?,?)', p.id, user.id) })
  route('POST', '/api/places/:id/book', 'staff', ({ params, body }) => { const p = one(params.id); must(p.state !== 'visited', 'Already visited', 409); if (!body.date) return run("UPDATE places SET state='dreaming', go_on=NULL WHERE id=?", p.id) && undefined; const d = day(body.date); must(d >= today(), 'That date has gone'); run("UPDATE places SET state='booked', go_on=? WHERE id=?", d, p.id) })
  route('POST', '/api/places/:id/visited', 'staff', ({ params, body }) => { const p = one(params.id); const d = body.date ? day(body.date) : today(); must(d <= today(), 'That day has not come'); run("UPDATE places SET state='visited', visited=?, memory=?, go_on=NULL WHERE id=?", d, text(body.memory, 400), p.id) })
  // A postcard link shows one place only, and can be taken back.
  route('POST', '/api/places/:id/share', 'staff', ({ params, body }) => { const p = one(params.id); run('UPDATE places SET share=? WHERE id=?', body.off ? null : p.share ?? id() + id(), p.id) })
  route('DELETE', '/api/places/:id', 'staff', ({ params }) => { run('DELETE FROM places WHERE id=?', one(params.id).id) })
  route('GET', '/api/public/postcard/:token', 'anyone', ({ params, req }) => { limit('card:' + req.socket.remoteAddress, 60); const p = get('SELECT name,country,why,photo,state,go_on,visited,memory,who FROM places WHERE share=?', params.token); must(p, 'This postcard is no longer shared', 404); return p })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'where_to_go', description: 'Places on the list that suit a month (1-12), most wanted first', inputSchema: object({ month: { type: 'integer' } }, ['month']), run: (a) => inMonth(owner(), int(a.month, 'Month', 1, 12)).map(({ name, country, days, cost, state, votes }) => ({ name, country, days, rough_cost: cost / 100, state, votes })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Postcard Places is running: http://localhost:${await build().listen()}`)
