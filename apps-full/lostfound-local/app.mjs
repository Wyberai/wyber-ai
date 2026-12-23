// Lost & Found Local: found it on the pavement. Anyone posts a lost or found
// thing, likely matches are suggested, owners prove it by a detail the finder
// keeps hidden, and nobody's contact details are ever shown.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, what TEXT NOT NULL, category TEXT NOT NULL, colour TEXT NOT NULL, area TEXT NOT NULL, date TEXT NOT NULL, secret TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', photo TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS claims(id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, proof TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'new');
`
const CATEGORIES = ['keys', 'phone', 'wallet', 'bag', 'clothing', 'pet', 'glasses', 'toy', 'other']
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
const words = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lostfound-local', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 600_000, port: options.port ?? Number(process.env.PORT || 3272), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { town: 'Lost & Found Local' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['town'] })
  const today = () => isoDay(now())
  const listed = () => all("SELECT id,kind,what,category,colour,area,date,state,photo FROM items WHERE state<>'returned' AND date>=? ORDER BY date DESC, rowid DESC", addDays(today(), -90)).map((i) => ({ ...i, stage: i.state === 'waiting' ? 'reported' : i.state }))
  // Same category, opposite kind, found no earlier than a day before it was lost;
  // colour, area and shared words add to the score.
  const matches = (item) => all("SELECT id,kind,what,category,colour,area,date FROM items WHERE kind<>? AND category=? AND state<>'returned'", item.kind, item.category).filter((o) => (item.kind === 'lost' ? o.date >= addDays(item.date, -1) : item.date >= addDays(o.date, -1))).map((o) => ({ ...o, score: (o.colour === item.colour && item.colour ? 2 : 0) + (o.area.toLowerCase() === item.area.toLowerCase() ? 2 : 0) + [...words(item.what)].filter((w) => words(o.what).has(w)).length })).filter((o) => o.score >= 2).sort((a, b) => b.score - a.score).slice(0, 5)
  const report = (b) => tx(() => { must(b.kind === 'lost' || b.kind === 'found', 'Lost or found?'); must(CATEGORIES.includes(b.category), 'Pick a category'); const date = b.date ? day(b.date) : today(); must(date <= today() && date >= addDays(today(), -90), 'Within the last 90 days'); const item = { id: id(), token: id() + id(), kind: b.kind, what: str(b.what, 'What it is', 100), category: b.category, colour: text(b.colour, 20).toLowerCase(), area: str(b.area, 'Where', 60), date, secret: str(b.secret, 'A detail only the owner would know', 200), email: email(b.email) }; run('INSERT INTO items(id,token,kind,what,category,colour,area,date,secret,email,photo) VALUES(?,?,?,?,?,?,?,?,?,?,?)', item.id, item.token, item.kind, item.what, item.category, item.colour, item.area, item.date, item.secret, item.email, picture(b.photo)); for (const m of matches(item)) { const other = get('SELECT email, token, what FROM items WHERE id=?', m.id); notify(other.email, 'A possible match', `Someone posted "${item.what}" near ${item.area}. It may match your "${other.what}".`) } return { token: item.token } })
  const claim = (b) => tx(() => { const i = get("SELECT * FROM items WHERE id=? AND state<>'returned'", String(b.item)); must(i, 'No longer listed', 404); const from = email(b.email); must(get('SELECT COUNT(*) n FROM claims WHERE item=? AND email=?', i.id, from).n < 2, 'You have already asked about this', 409); run('INSERT INTO claims(id,item,proof,email,date) VALUES(?,?,?,?,?)', id(), i.id, str(b.proof, 'How you know it is yours', 300), from, today()); notify(i.email, 'Someone asked about your post', `About "${i.what}". Open your private link to read it.`) })
  const mine = (token) => { const i = get('SELECT * FROM items WHERE token=?', token); must(i, 'Not found', 404); const { email: _, token: __, ...rest } = i; return { ...rest, claims: all('SELECT id, proof, date, state FROM claims WHERE item=? ORDER BY rowid DESC', i.id), matches: matches(i) } }
  // Accepting a claim is the only moment either side learns the other's email.
  const decide = (token, b) => tx(() => { const i = get('SELECT * FROM items WHERE token=?', token); must(i, 'Not found', 404); if (b.what === 'returned') return run("UPDATE items SET state='returned' WHERE id=?", i.id) && undefined; const c = get("SELECT * FROM claims WHERE id=? AND item=? AND state='new'", String(b.claim), i.id); must(c, 'Not found', 404); if (b.what !== 'accept') return run("UPDATE claims SET state='declined' WHERE id=?", c.id) && undefined; run("UPDATE claims SET state='accepted' WHERE id=?", c.id); run("UPDATE items SET state='matched' WHERE id=?", i.id); notify(c.email, 'They think it is yours', `Write to ${i.email} to arrange "${i.what}". Meet somewhere public.`); notify(i.email, 'Arrange the handover', `Write to ${c.email}. Meet somewhere public.`) })

  route('GET', '/api/public/board', 'anyone', ({ req }) => { limit('board:' + req.socket.remoteAddress, 120); return { town: setting('town'), today: today(), categories: CATEGORIES, items: listed() } })
  route('POST', '/api/public/report', 'anyone', ({ body, req }) => { limit('report:' + req.socket.remoteAddress, 8); return report(body) })
  route('POST', '/api/public/claim', 'anyone', ({ body, req }) => { limit('claim:' + req.socket.remoteAddress, 8); claim(body) })
  route('GET', '/api/public/mine/:token', 'anyone', ({ params, req }) => { limit('mine:' + req.socket.remoteAddress, 60); return mine(params.token) })
  route('POST', '/api/public/mine/:token', 'anyone', ({ params, body, req }) => { limit('minew:' + req.socket.remoteAddress, 30); decide(params.token, body); return mine(params.token) })
  route('GET', '/api/moderate', 'staff', () => ({ items: all('SELECT id,kind,what,area,date,state FROM items ORDER BY rowid DESC LIMIT 100'), outbox: all('SELECT * FROM outbox ORDER BY rowid DESC LIMIT 20') }))
  route('DELETE', '/api/items/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM items WHERE id=?', params.id).changes, 'Not found', 404); audit(user.name, 'removed a post') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'search_lost_and_found', description: 'Search current posts by word', inputSchema: object({ q: { type: 'string' } }, ['q']), run: (a) => listed().filter((i) => `${i.what} ${i.area} ${i.category} ${i.colour}`.toLowerCase().includes(String(a.q).toLowerCase())).map(({ photo, state, ...i }) => i) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lost & Found Local is running: http://localhost:${await build().listen()}`)
