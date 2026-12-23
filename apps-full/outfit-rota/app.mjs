// Outfit Rota: wear what you own. Clothes with photos or colours, outfits made
// of them, a plan for the week that avoids repeats and dirty items, and what
// has not been worn in ages.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, colour TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '', wash_after INTEGER NOT NULL, wears INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS outfits(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, weather TEXT NOT NULL, items TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS plan(person TEXT NOT NULL, date TEXT NOT NULL, outfit TEXT NOT NULL REFERENCES outfits(id) ON DELETE CASCADE, state TEXT NOT NULL DEFAULT 'laid out', PRIMARY KEY(person, date));
`
const KINDS = { top: 2, bottom: 4, dress: 2, layer: 8, shoes: 30, extra: 20 }
const WEATHER = ['any', 'warm', 'cold', 'wet']
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'outfit-rota', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 600_000, port: options.port ?? Number(process.env.PORT || 3266), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { wardrobe: 'Outfit Rota' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['wardrobe'], onRemove: (pid) => { run('DELETE FROM plan WHERE person=?', pid); run('DELETE FROM outfits WHERE person=?', pid); run('DELETE FROM items WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const items = (pid) => all('SELECT * FROM items WHERE person=? ORDER BY kind, name', pid).map((i) => ({ ...i, dirty: i.wears >= i.wash_after, lastWorn: get("SELECT MAX(p.date) d FROM plan p JOIN outfits o ON o.id=p.outfit WHERE p.person=? AND p.state='worn' AND instr(o.items, ?)>0", pid, i.id)?.d ?? null }))
  const outfits = (pid) => { const list = items(pid); return all('SELECT * FROM outfits WHERE person=? ORDER BY rowid', pid).map((o) => { const parts = JSON.parse(o.items).map((x) => list.find((i) => i.id === x)).filter(Boolean); const last = get("SELECT MAX(date) d FROM plan WHERE outfit=? AND state='worn'", o.id).d; return { ...o, items: parts, last, stage: last ? 'worn' : get('SELECT 1 FROM plan WHERE outfit=? AND date>=?', o.id, today()) ? 'laid out' : 'idea', ready: parts.length > 0 && parts.every((i) => !i.dirty) } }) }
  const week = (pid) => { const list = outfits(pid); return Array.from({ length: 7 }, (_, i) => { const date = addDays(today(), i); const p = get('SELECT * FROM plan WHERE person=? AND date=?', pid, date); return { date, outfit: p ? list.find((o) => o.id === p.outfit) ?? null : null, state: p?.state ?? null } }) }
  // Fill empty days with clean outfits for the weather, longest unworn first,
  // never the same one twice in the week.
  const fill = (pid, weather) => tx(() => { const used = new Set(week(pid).map((d) => d.outfit?.id).filter(Boolean)); const pool = outfits(pid).filter((o) => o.ready && (weather === 'any' || o.weather === 'any' || o.weather === weather)).sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '')); let n = 0; for (const d of week(pid)) { if (d.outfit) continue; const next = pool.find((o) => !used.has(o.id)); if (!next) break; used.add(next.id); run("INSERT INTO plan VALUES(?,?,?,'laid out')", pid, d.date, next.id); n++ } must(n, 'No clean outfit left to add', 409); return { added: n } })
  const myOutfit = (oid, pid) => { const o = get('SELECT * FROM outfits WHERE id=? AND person=?', String(oid), pid); must(o, 'Outfit not found', 404); return o }
  const myItem = (iid, pid) => { const i = get('SELECT * FROM items WHERE id=? AND person=?', String(iid), pid); must(i, 'Not in your wardrobe', 404); return i }
  const wear = (date, pid) => tx(() => { const d = day(date); must(d <= today(), 'Not that day yet'); const p = get('SELECT * FROM plan WHERE person=? AND date=?', pid, d); must(p && p.state !== 'worn', 'Nothing to mark', 409); run("UPDATE plan SET state='worn' WHERE person=? AND date=?", pid, d); for (const i of JSON.parse(myOutfit(p.outfit, pid).items)) run('UPDATE items SET wears=wears+1 WHERE id=?', i) })

  route('GET', '/api/wardrobe', 'staff', ({ user }) => ({ today: today(), kinds: Object.keys(KINDS), weather: WEATHER, items: items(user.id), outfits: outfits(user.id), week: week(user.id) }))
  route('POST', '/api/items', 'staff', ({ body, user }) => { must(Object.hasOwn(KINDS, body.kind), 'Pick a kind'); run('INSERT INTO items(id,person,name,kind,colour,photo,wash_after) VALUES(?,?,?,?,?,?,?)', id(), user.id, str(body.name, 'Item', 60), body.kind, /^#[0-9a-f]{6}$/i.test(body.colour) ? body.colour : '#888888', picture(body.photo), body.wash_after ? int(body.wash_after, 'Wears before washing', 1, 100) : KINDS[body.kind]) })
  route('POST', '/api/outfits', 'staff', ({ body, user }) => { const ids = [...new Set(Array.isArray(body.items) ? body.items.map(String) : [])]; must(ids.length >= 1 && ids.length <= 10, 'Pick the pieces'); ids.forEach((i) => myItem(i, user.id)); run('INSERT INTO outfits VALUES(?,?,?,?,?)', id(), user.id, str(body.name, 'Name', 60), WEATHER.includes(body.weather) ? body.weather : 'any', JSON.stringify(ids)) })
  route('POST', '/api/plan', 'staff', ({ body, user }) => { const d = day(body.date); must(d >= today(), 'That day has gone'); if (!body.outfit) return run('DELETE FROM plan WHERE person=? AND date=?', user.id, d) && undefined; run("INSERT INTO plan VALUES(?,?,?,'laid out') ON CONFLICT(person,date) DO UPDATE SET outfit=excluded.outfit, state='laid out'", user.id, d, myOutfit(body.outfit, user.id).id) })
  route('POST', '/api/fill', 'staff', ({ body, user }) => fill(user.id, WEATHER.includes(body.weather) ? body.weather : 'any'))
  route('POST', '/api/wear', 'staff', ({ body, user }) => wear(body.date, user.id))
  route('POST', '/api/wash', 'staff', ({ body, user }) => { if (body.item) run('UPDATE items SET wears=0 WHERE id=?', myItem(body.item, user.id).id); else run('UPDATE items SET wears=0 WHERE person=? AND wears>=wash_after', user.id) })
  route('DELETE', '/api/items/:id', 'staff', ({ params, user }) => { run('DELETE FROM items WHERE id=?', myItem(params.id, user.id).id) })
  route('DELETE', '/api/outfits/:id', 'staff', ({ params, user }) => { run('DELETE FROM outfits WHERE id=?', myOutfit(params.id, user.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'this_week_outfits', description: 'What is laid out for the next seven days', inputSchema: object({}), run: () => week(owner()).map((d) => ({ date: d.date, outfit: d.outfit?.name ?? null, pieces: d.outfit?.items.map((i) => i.name) ?? [] })) },
    { name: 'neglected_clothes', description: 'Clothes never worn or not worn for 60 days', inputSchema: object({}), run: () => items(owner()).filter((i) => !i.lastWorn || i.lastWorn < addDays(today(), -60)).map(({ name, kind, lastWorn }) => ({ name, kind, last_worn: lastWorn })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Outfit Rota is running: http://localhost:${await build().listen()}`)
