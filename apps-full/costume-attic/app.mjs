// Costume Attic: borrow the whole look. A look is made of pieces; each piece is
// tracked so one missing hat does not get hired twice. Hires hold a deposit,
// returns are checked piece by piece, and everything is cleaned before it goes
// out again.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS looks(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, era TEXT NOT NULL, size TEXT NOT NULL, fee INTEGER NOT NULL, deposit INTEGER NOT NULL, about TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, look TEXT NOT NULL REFERENCES looks(id), name TEXT NOT NULL, replace_cost INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'here');
CREATE TABLE IF NOT EXISTS hires(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, look TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, measures TEXT NOT NULL, collect TEXT NOT NULL, back TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', fee INTEGER NOT NULL, deposit INTEGER NOT NULL, withheld INTEGER, returned TEXT, notes TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'costume-attic', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3136), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Costume Attic', currency: 'USD', turnaround: '2', lateDay: '500' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'turnaround', 'lateDay'] })
  const today = () => isoDay(now())

  const look = (l) => { const x = get('SELECT * FROM looks WHERE id=?', String(l)); must(x, 'Costume not found', 404); return x }
  // A look is away until cleaning days after it is due back.
  const busy = (lid, from, to) => { const gap = Number(setting('turnaround')); return all("SELECT collect, back, state FROM hires WHERE look=? AND state IN ('booked','out','cleaning')", lid).some((h) => { const end = h.state === 'out' && h.back < today() ? today() : h.back; return from <= addDays(end, gap) && h.collect <= addDays(to, gap) }) }
  const stage = (l) => { if (get("SELECT 1 FROM hires WHERE look=? AND state='out'", l.id)) return 'hired'; if (get("SELECT 1 FROM hires WHERE look=? AND state='cleaning'", l.id)) return 'cleaning'; return get("SELECT 1 FROM pieces WHERE look=? AND state<>'here'", l.id) ? 'incomplete' : 'hanging' }
  const looks = () => all('SELECT * FROM looks ORDER BY era, name').map((l) => ({ ...l, stage: stage(l), pieces: all('SELECT id, name, replace_cost, state FROM pieces WHERE look=? ORDER BY name', l.id), taken: all("SELECT collect, back FROM hires WHERE look=? AND state IN ('booked','out','cleaning') ORDER BY collect", l.id) }))

  const book = (b) => tx(() => { const l = look(b.look), from = day(b.collect, 'Collect on'), to = day(b.back, 'Bring back'); must(from >= today() && from <= addDays(today(), 180), 'Book up to six months ahead'); must(to >= from && to <= addDays(from, 7), 'Up to a week at a time'); must(!get("SELECT 1 FROM pieces WHERE look=? AND state<>'here'", l.id), 'A piece of this look is missing or being mended', 409); must(!busy(l.id, from, to), 'That look is out around those dates', 409); const token = id() + id(), ref = 'CA' + String(get('SELECT COUNT(*) n FROM hires').n + 201), to_ = email(b.email); run('INSERT INTO hires(id,token,ref,look,name,email,measures,collect,back,fee,deposit) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, l.id, str(b.name, 'Name', 60), to_, str(b.measures, 'Measurements', 120), from, to, l.fee, l.deposit); notify(to_, `${ref}: ${l.name}`, `Collect ${from}. /?hire=${token}`); emit('costume.booked', { ref }); return { token, ref } })
  const hire = (h) => { const x = get('SELECT * FROM hires WHERE id=?', String(h)); must(x, 'Hire not found', 404); return x }
  const out = (hid, user) => { const h = hire(hid); must(h.state === 'booked', 'Not waiting', 409); must(!get("SELECT 1 FROM hires WHERE look=? AND state IN ('out','cleaning')", h.look), 'The last hire is not back and clean', 409); run("UPDATE hires SET state='out' WHERE id=?", h.id); audit(user.name, `${h.ref} collected`) }
  // Every piece is ticked. Missing ones and lateness come out of the deposit.
  const bringBack = (hid, b, user) => tx(() => { const h = hire(hid); must(h.state === 'out', 'Not out', 409); const pieces = all("SELECT * FROM pieces WHERE look=? AND state='here'", h.look); const got = new Set(Array.isArray(b.pieces) ? b.pieces.map(String) : []); const missing = pieces.filter((p) => !got.has(p.id)); const late = Math.max(0, Math.round((new Date(today()) - new Date(h.back)) / 864e5)); const damage = int(b.damage || 0, 'Damage charge', 0, h.deposit); const withheld = Math.min(h.deposit, missing.reduce((s, p) => s + p.replace_cost, 0) + late * Number(setting('lateDay')) + damage); for (const p of missing) run("UPDATE pieces SET state='missing' WHERE id=?", p.id); const notes = [missing.length ? `missing: ${missing.map((p) => p.name).join(', ')}` : '', late ? `${late} day(s) late` : '', text(b.notes, 200)].filter(Boolean).join('; '); run("UPDATE hires SET state='cleaning', withheld=?, returned=?, notes=? WHERE id=?", withheld, today(), notes, h.id); notify(h.email, `${h.ref} returned: ${((h.deposit - withheld) / 100).toFixed(2)} of your deposit comes back`, notes); audit(user.name, `${h.ref} returned`) })
  const clean = (hid, user) => { const r = run("UPDATE hires SET state='done' WHERE id=? AND state='cleaning'", hid); must(r.changes, 'Not being cleaned', 409); audit(user.name, 'cleaned') }

  route('GET', '/api/rail', 'staff', () => ({ today: today(), currency: setting('currency'), looks: looks(), hires: all("SELECT h.*, l.name look_name FROM hires h JOIN looks l ON l.id=h.look WHERE h.state<>'cancelled' ORDER BY h.state='done', h.collect LIMIT 80").map(({ token, ...h }) => ({ ...h, overdue: h.state === 'out' && h.back < today() })) }))
  route('POST', '/api/looks', 'owner', ({ body }) => run('INSERT INTO looks VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET era=excluded.era, size=excluded.size, fee=excluded.fee, deposit=excluded.deposit, about=excluded.about', id(), str(body.name, 'Look', 60), str(body.era, 'Era or theme', 40), str(body.size, 'Size', 20), int(body.fee, 'Hire fee', 0, 1e7), int(body.deposit, 'Deposit', 0, 1e7), str(body.about, 'About', 200)))
  route('POST', '/api/looks/:id/pieces', 'staff', ({ params, body }) => run('INSERT INTO pieces(id,look,name,replace_cost) VALUES(?,?,?,?)', id(), look(params.id).id, str(body.name, 'Piece', 60), int(body.replace_cost, 'Replacement cost', 0, 1e7)))
  route('POST', '/api/pieces/:id/state', 'staff', ({ params, body, user }) => { must(['here', 'mending', 'missing'].includes(body.state), 'Unknown state'); const r = run('UPDATE pieces SET state=? WHERE id=?', body.state, params.id); must(r.changes, 'Piece not found', 404); audit(user.name, `piece ${body.state}`) })
  route('POST', '/api/hires/:id/out', 'staff', ({ params, user }) => out(params.id, user))
  route('POST', '/api/hires/:id/back', 'staff', ({ params, body, user }) => bringBack(params.id, body, user))
  route('POST', '/api/hires/:id/clean', 'staff', ({ params, user }) => clean(params.id, user))

  const publicLooks = () => looks().map((l) => ({ ...l, pieces: l.pieces.map((p) => p.name) }))
  route('GET', '/api/public/looks', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), today: today(), looks: publicLooks() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('hire:' + req.socket.remoteAddress, 12); return book(body) })
  const byToken = (t) => { const h = get('SELECT * FROM hires WHERE token=?', t); must(h, 'Hire not found', 404); return h }
  const view = (h) => ({ shop: setting('shop'), currency: setting('currency'), ref: h.ref, look: look(h.look).name, collect: h.collect, back: h.back, state: h.state, fee: h.fee, deposit: h.deposit, withheld: h.withheld, notes: h.notes, pieces: all('SELECT name FROM pieces WHERE look=?', h.look).map((p) => p.name) })
  route('GET', '/api/public/hire/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/hire/:token/cancel', 'anyone', ({ params }) => { const h = byToken(params.token); must(h.state === 'booked' && h.collect > today(), 'Ring us to change this', 409); run("UPDATE hires SET state='cancelled' WHERE id=?", h.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'rail', description: 'Each look, its state and booked dates', inputSchema: object({}), run: () => looks().map((l) => ({ name: l.name, era: l.era, size: l.size, state: l.stage, taken: l.taken })) },
    { name: 'attention', description: 'Overdue hires and missing or mending pieces', inputSchema: object({}), run: () => ({ overdue: all("SELECT ref, back FROM hires WHERE state='out' AND back<?", today()), pieces: all("SELECT l.name look, p.name piece, p.state FROM pieces p JOIN looks l ON l.id=p.look WHERE p.state<>'here'") }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Costume Attic is running: http://localhost:${await build().listen()}`)
