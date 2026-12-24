// Veg Ladder: the week's harvest in one box. Households subscribe to a box
// size, growers list what is coming in, boxes are filled from it, members skip
// or swap before the cut-off, and a waiting list moves up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sizes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, price INTEGER NOT NULL, items INTEGER NOT NULL, places INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS harvest(week TEXT NOT NULL, crop TEXT NOT NULL, grower TEXT NOT NULL, portions INTEGER NOT NULL, PRIMARY KEY(week, crop));
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, size TEXT NOT NULL REFERENCES sizes(id), name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, drop_point TEXT NOT NULL, dislikes TEXT NOT NULL, state TEXT NOT NULL, joined TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS skips(member TEXT NOT NULL, week TEXT NOT NULL, PRIMARY KEY(member, week));
CREATE TABLE IF NOT EXISTS boxes(id TEXT PRIMARY KEY, member TEXT NOT NULL, week TEXT NOT NULL, price INTEGER NOT NULL, contents TEXT NOT NULL, collected TEXT, UNIQUE(member, week));
`
const list = (s) => [...new Set(String(s ?? '').toLowerCase().split(',').map((w) => w.trim()).filter(Boolean))].slice(0, 8)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'veg-ladder', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3127), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { farm: 'Veg Ladder', currency: 'USD', drops: 'Farm gate, Library, Station kiosk' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM sizes').length) for (const [n, p, i, c] of [['Small', 1200, 5, 40], ['Family', 2000, 8, 60], ['Feast', 2800, 11, 15]]) run('INSERT INTO sizes VALUES(?,?,?,?,?)', id(), n, p, i, c)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['farm', 'currency', 'drops'] })
  const today = () => isoDay(now())
  // Boxes go out on Fridays; changes close at the end of the Tuesday before.
  const friday = () => { const d = new Date(today() + 'T12:00:00Z').getUTCDay(); let f = addDays(today(), (5 - d + 7) % 7); if (today() > addDays(f, -3)) f = addDays(f, 7); return f }
  const drops = () => setting('drops').split(',').map((s) => s.trim()).filter(Boolean)

  const size = (s) => { const x = get('SELECT * FROM sizes WHERE id=?', String(s)); must(x, 'Box size not found', 404); return x }
  const active = (sid) => get("SELECT COUNT(*) n FROM members WHERE size=? AND state='active'", sid).n
  const sizes = () => all('SELECT * FROM sizes ORDER BY price').map((s) => ({ ...s, members: active(s.id), stage: active(s.id) >= s.places ? 'waitlist' : 'open' }))
  const harvest = (week) => all('SELECT crop, grower, portions FROM harvest WHERE week=? ORDER BY portions DESC, crop', week)
  const moveUp = (sid) => { const s = size(sid); while (active(sid) < s.places) { const w = get("SELECT * FROM members WHERE size=? AND state='waiting' ORDER BY rowid", sid); if (!w) return; run("UPDATE members SET state='active' WHERE id=?", w.id); notify(w.email, `A ${s.name} box is yours`, `/?me=${w.token}`) } }

  const join_ = (b) => tx(() => { const s = size(b.size), to = email(b.email); must(!get("SELECT 1 FROM members WHERE email=?", to), 'You already have a subscription: use your link', 409); must(drops().includes(b.drop_point), 'Choose a collection point'); const state = active(s.id) < s.places ? 'active' : 'waiting', token = id() + id(); run('INSERT INTO members VALUES(?,?,?,?,?,?,?,?,?)', id(), token, s.id, str(b.name, 'Name', 60), to, b.drop_point, JSON.stringify(list(b.dislikes)), state, today()); notify(to, state === 'active' ? `Your ${s.name} box` : `You are on the waiting list`, `/?me=${token}`); emit('member.joined', { size: s.name, state }); return { token, state } })
  // One portion of as many different crops as the size holds, avoiding
  // dislikes; the most plentiful crops go first so nothing is left to spoil.
  const pack = (week, user) => tx(() => { const stock = new Map(harvest(week).map((h) => [h.crop, h.portions])); must(stock.size, 'List the harvest first', 409); for (const b of all('SELECT contents FROM boxes WHERE week=?', week)) for (const c of JSON.parse(b.contents)) if (stock.has(c)) stock.set(c, stock.get(c) - 1); let made = 0, short = 0; const due = all("SELECT m.*, s.price, s.items FROM members m JOIN sizes s ON s.id=m.size WHERE m.state='active' AND m.id NOT IN (SELECT member FROM skips WHERE week=?) AND m.id NOT IN (SELECT member FROM boxes WHERE week=?) ORDER BY s.items, m.rowid", week, week); for (const m of due) { const no = JSON.parse(m.dislikes); const picks = [...stock].filter(([c, n]) => n > 0 && !no.some((d) => c.toLowerCase().includes(d))).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, m.items).map(([c]) => c); for (const c of picks) stock.set(c, stock.get(c) - 1); if (picks.length < m.items) short++; run('INSERT INTO boxes(id,member,week,price,contents) VALUES(?,?,?,?,?)', id(), m.id, week, m.price, JSON.stringify(picks)); made++ } audit(user.name, `packed ${made} boxes for ${week}`); return { made, short } })
  const boxes = (week) => all('SELECT b.id, b.contents, b.collected, b.price, m.name, m.drop_point, m.dislikes, s.name size, s.items wanted FROM boxes b JOIN members m ON m.id=b.member JOIN sizes s ON s.id=m.size WHERE b.week=? ORDER BY m.drop_point, m.name', week).map((b) => ({ ...b, contents: JSON.parse(b.contents), dislikes: JSON.parse(b.dislikes) }))

  route('GET', '/api/farm', 'staff', ({ query }) => { const week = query.week ? day(query.week) : friday(); const bx = boxes(week); return { week, currency: setting('currency'), sizes: sizes(), harvest: harvest(week).map((h) => ({ ...h, packed: bx.filter((b) => b.contents.includes(h.crop)).length })), boxes: bx, skipping: get('SELECT COUNT(*) n FROM skips WHERE week=?', week).n, members: all('SELECT m.id, m.name, m.email, m.drop_point, m.state, m.joined, s.name size FROM members m JOIN sizes s ON s.id=m.size ORDER BY m.state, m.name') } })
  route('POST', '/api/harvest', 'staff', ({ body }) => { const week = day(body.week); const n = int(body.portions, 'Portions', 0, 100000); const crop = str(body.crop, 'Crop', 40); if (!n) run('DELETE FROM harvest WHERE week=? AND crop=?', week, crop); else run('INSERT INTO harvest VALUES(?,?,?,?) ON CONFLICT(week,crop) DO UPDATE SET grower=excluded.grower, portions=excluded.portions', week, crop, str(body.grower, 'Grower', 60), n) })
  route('POST', '/api/pack', 'staff', ({ body, user }) => pack(day(body.week), user))
  route('POST', '/api/boxes/:id/collected', 'staff', ({ params }) => { const r = run('UPDATE boxes SET collected=? WHERE id=? AND collected IS NULL', today(), params.id); must(r.changes, 'Already collected', 409) })
  route('POST', '/api/sizes', 'owner', ({ body }) => tx(() => { run('INSERT INTO sizes VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, items=excluded.items, places=excluded.places', id(), str(body.name, 'Size', 30), int(body.price, 'Price', 0, 1e7), int(body.items, 'Items', 1, 30), int(body.places, 'Places', 0, 100000)); moveUp(get('SELECT id FROM sizes WHERE name=?', body.name).id) }))

  route('GET', '/api/public/boxes', 'anyone', () => ({ farm: setting('farm'), currency: setting('currency'), week: friday(), drops: drops(), sizes: sizes().map(({ places, members, ...s }) => s), coming: harvest(friday()).map(({ crop, grower }) => ({ crop, grower })) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('veg:' + req.socket.remoteAddress, 10); return join_(body) })
  const byToken = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const view = (m) => ({ farm: setting('farm'), currency: setting('currency'), name: m.name, state: m.state, size: size(m.size).name, drop_point: m.drop_point, drops: drops(), dislikes: JSON.parse(m.dislikes), week: friday(), skipping: !!get('SELECT 1 FROM skips WHERE member=? AND week=?', m.id, friday()), coming: harvest(friday()).map((h) => h.crop), boxes: all('SELECT week, price, contents, collected FROM boxes WHERE member=? ORDER BY week DESC LIMIT 8', m.id).map((b) => ({ ...b, contents: JSON.parse(b.contents) })) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 30); const m = byToken(params.token); must(m.state !== 'left', 'This subscription has ended', 409); tx(() => { if (body.action === 'skip' || body.action === 'unskip') { must(!get('SELECT 1 FROM boxes WHERE member=? AND week=?', m.id, friday()), 'That box is already packed', 409); if (body.action === 'skip') run('INSERT OR IGNORE INTO skips VALUES(?,?)', m.id, friday()); else run('DELETE FROM skips WHERE member=? AND week=?', m.id, friday()) } else if (body.action === 'save') { must(drops().includes(body.drop_point), 'Choose a collection point'); run('UPDATE members SET drop_point=?, dislikes=? WHERE id=?', body.drop_point, JSON.stringify(list(body.dislikes)), m.id) } else { must(body.action === 'leave', 'Unknown action'); run("UPDATE members SET state='left' WHERE id=?", m.id); moveUp(m.size) } }); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'packing_needs', description: 'Members due a box this week and the harvest listed', inputSchema: object({}), run: () => ({ week: friday(), members: sizes().map((s) => ({ size: s.name, members: s.members })), skipping: get('SELECT COUNT(*) n FROM skips WHERE week=?', friday()).n, harvest: harvest(friday()) }) },
    { name: 'dislikes_summary', description: 'How many active households dislike each crop', inputSchema: object({}), run: () => { const n = {}; for (const m of all("SELECT dislikes FROM members WHERE state='active'")) for (const d of JSON.parse(m.dislikes)) n[d] = (n[d] ?? 0) + 1; return n } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Veg Ladder is running: http://localhost:${await build().listen()}`)
