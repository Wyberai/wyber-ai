// Claystudio Shelf: studio pottery, one of each. Each piece can be reserved by
// one person for a limited time, others queue for it, makers are paid their
// share after the sale, and commissions can be asked for.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS makers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, share INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, no TEXT UNIQUE NOT NULL, maker TEXT NOT NULL REFERENCES makers(id), name TEXT NOT NULL, clay TEXT NOT NULL, glaze TEXT NOT NULL, size TEXT NOT NULL, food_safe INTEGER NOT NULL, price INTEGER NOT NULL, colour TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'available', sold_at TEXT, sold_price INTEGER, maker_paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, piece TEXT NOT NULL REFERENCES pieces(id), name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL, until TEXT, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS commissions(id TEXT PRIMARY KEY, maker TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, brief TEXT NOT NULL, budget INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', reply TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'claystudio-shelf', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3187), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { studio: 'Claystudio Shelf', currency: 'USD', holdHours: '48' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM makers').length) { let n = 0; for (const [m, a, pieces] of [['Hana Oduya', 'Wheel thrown stoneware', [['Moon jar', 'Stoneware', 'White ash', '24 cm', 0, 14000, '#e7e0cf'], ['Breakfast bowl', 'Stoneware', 'Celadon', '14 cm', 1, 3200, '#8fb7a0']]], ['Piet Varga', 'Wood fired pots', [['Storage jar', 'Stoneware', 'Shino', '19 cm', 1, 8500, '#c8784a'], ['Pouring jug', 'Stoneware', 'Tenmoku', '22 cm', 1, 6800, '#4a2c20'], ['Bud vase', 'Porcelain', 'Cobalt wash', '11 cm', 0, 2600, '#3f5f9e']]]]) { const mid = id(); run('INSERT INTO makers VALUES(?,?,?,?)', mid, m, a, 65); for (const [name, clay, glaze, size, safe, price, colour] of pieces) run('INSERT INTO pieces(id,no,maker,name,clay,glaze,size,food_safe,price,colour) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), 'P' + (101 + n++), mid, name, clay, glaze, size, safe, price, colour) } }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'holdHours'] })
  const today = () => isoDay(now())
  const piece = (pid) => { const p = get('SELECT * FROM pieces WHERE id=?', String(pid)); must(p, 'Piece not found', 404); return p }
  const maker = (mid) => { const m = get('SELECT * FROM makers WHERE id=?', String(mid)); must(m, 'Maker not found', 404); return m }
  const until = () => new Date(now().getTime() + Number(setting('holdHours')) * 36e5).toISOString()
  // Pass a piece to the next in the queue, or back to the shelf.
  const next = (pid) => { const h = get("SELECT * FROM holds WHERE piece=? AND state='queued' ORDER BY seq", pid); if (!h) { run("UPDATE pieces SET state='available' WHERE id=?", pid); return } const u = until(); run("UPDATE holds SET state='holding', until=? WHERE id=?", u, h.id); run("UPDATE pieces SET state='reserved' WHERE id=?", pid); notify(h.email, `${piece(pid).name} is yours to collect`, `Held for ${setting('holdHours')} hours: /?hold=${h.token}`) }
  const sweep = () => { for (const h of all("SELECT * FROM holds WHERE state='holding' AND until<?", now().toISOString())) { run("UPDATE holds SET state='lapsed' WHERE id=?", h.id); next(h.piece) } }
  const stage = (p) => p.state
  const card = (p) => ({ id: p.id, no: p.no, name: p.name, maker: maker(p.maker).name, clay: p.clay, glaze: p.glaze, size: p.size, food_safe: !!p.food_safe, price: p.price, colour: p.colour, stage: stage(p), queue: get("SELECT COUNT(*) n FROM holds WHERE piece=? AND state='queued'", p.id).n })
  const shelf = () => { sweep(); return all("SELECT * FROM pieces WHERE state<>'withdrawn' ORDER BY state='sold', no").map(card) }

  const reserve = (b) => tx(() => { sweep(); const p = piece(b.piece); must(['available', 'reserved'].includes(p.state), 'That piece has found a home', 409); const to = email(b.email); must(!get("SELECT 1 FROM holds WHERE piece=? AND email=? AND state IN ('holding','queued')", p.id, to), 'You already asked for this one', 409); must(get("SELECT COUNT(*) n FROM holds WHERE email=? AND state='holding'", to).n < 3, 'Three pieces on hold at most', 409); const state = p.state === 'available' ? 'holding' : 'queued'; const token = id() + id(); run('INSERT INTO holds(id,token,piece,name,email,state,until,seq) VALUES(?,?,?,?,?,?,?,?)', id(), token, p.id, str(b.name, 'Name', 60), to, state, state === 'holding' ? until() : null, get('SELECT COALESCE(MAX(seq),0)+1 n FROM holds').n); if (state === 'holding') run("UPDATE pieces SET state='reserved' WHERE id=?", p.id); notify(to, state === 'holding' ? `${p.name} is on hold for you` : `You are next in line for ${p.name}`, `/?hold=${token}`); emit('piece.reserved', { no: p.no, state }); return { token, state } })
  const release = (h) => tx(() => { must(['holding', 'queued'].includes(h.state), 'Nothing to release', 409); run("UPDATE holds SET state='released' WHERE id=?", h.id); if (h.state === 'holding') next(h.piece) })
  const sell = (pid, b, user) => tx(() => { sweep(); const p = piece(pid); must(['available', 'reserved'].includes(p.state), 'Not for sale', 409); const price = int(b.price ?? p.price, 'Price taken', 0, 1e7); run("UPDATE pieces SET state='sold', sold_at=?, sold_price=? WHERE id=?", today(), price, p.id); run("UPDATE holds SET state='bought' WHERE piece=? AND state='holding'", p.id); for (const h of all("SELECT * FROM holds WHERE piece=? AND state='queued'", p.id)) { run("UPDATE holds SET state='missed' WHERE id=?", h.id); notify(h.email, `${p.name} has been sold`, 'Sorry. It was the only one.') } audit(user.name, `${p.no} sold ${price}`); emit('piece.sold', { no: p.no, price }) })
  const owed = (m) => all("SELECT sold_price FROM pieces WHERE maker=? AND state='sold' AND maker_paid=0", m.id).reduce((s, p) => s + Math.round((p.sold_price * m.share) / 100), 0)

  route('GET', '/api/shelf', 'staff', () => { sweep(); return { currency: setting('currency'), pieces: all('SELECT * FROM pieces ORDER BY state, no').map((p) => ({ ...card(p), sold_price: p.sold_price, sold_at: p.sold_at, holds: all("SELECT name, email, state, until FROM holds WHERE piece=? AND state IN ('holding','queued') ORDER BY seq", p.id) })), makers: all('SELECT * FROM makers ORDER BY name').map((m) => ({ ...m, owed: owed(m), on_shelf: get("SELECT COUNT(*) n FROM pieces WHERE maker=? AND state IN ('available','reserved')", m.id).n })), commissions: all('SELECT c.*, m.name maker_name FROM commissions c JOIN makers m ON m.id=c.maker ORDER BY c.rowid DESC'), takings: get("SELECT COALESCE(SUM(sold_price),0) n FROM pieces WHERE state='sold' AND sold_at>=?", today().slice(0, 7)).n } })
  route('POST', '/api/pieces/:id/sell', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/pieces/:id/withdraw', 'staff', ({ params, user }) => tx(() => { const p = piece(params.id); must(p.state !== 'sold', 'It is sold', 409); run("UPDATE pieces SET state='withdrawn' WHERE id=?", p.id); for (const h of all("SELECT * FROM holds WHERE piece=? AND state IN ('holding','queued')", p.id)) { run("UPDATE holds SET state='missed' WHERE id=?", h.id); notify(h.email, `${p.name} has been withdrawn`, 'Sorry about that.') } audit(user.name, `${p.no} withdrawn`) }))
  route('POST', '/api/pieces', 'staff', ({ body }) => { const m = maker(body.maker), colour = str(body.colour, 'Colour', 7); must(/^#[0-9a-f]{6}$/i.test(colour), 'A colour like #8fb7a0'); const no = 'P' + (101 + get('SELECT COUNT(*) n FROM pieces').n); run('INSERT INTO pieces(id,no,maker,name,clay,glaze,size,food_safe,price,colour) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), no, m.id, str(body.name, 'Piece', 80), str(body.clay, 'Clay', 40), str(body.glaze, 'Glaze', 40), str(body.size, 'Size', 30), body.food_safe ? 1 : 0, int(body.price, 'Price', 100, 1e7), colour); return { no } })
  route('POST', '/api/makers', 'owner', ({ body }) => { run('INSERT INTO makers VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, share=excluded.share', id(), str(body.name, 'Maker', 60), str(body.about, 'About', 200), int(body.share, 'Maker share %', 0, 100)) })
  route('POST', '/api/makers/:id/paid', 'owner', ({ params, user }) => tx(() => { const m = maker(params.id), amount = owed(m); must(amount > 0, 'Nothing owed', 409); run("UPDATE pieces SET maker_paid=1 WHERE maker=? AND state='sold'", m.id); audit(user.name, `paid ${m.name} ${amount}`); return { paid: amount } }))
  route('POST', '/api/commissions/:id', 'staff', ({ params, body, user }) => { const c = get('SELECT * FROM commissions WHERE id=?', params.id); must(c && c.state === 'asked', 'Already answered', 409); const state = body.yes ? 'accepted' : 'declined', reply = str(body.reply, 'Reply', 400); run('UPDATE commissions SET state=?, reply=? WHERE id=?', state, reply, c.id); notify(c.email, `Your commission was ${state}`, reply); audit(user.name, `commission ${state}`) })

  route('GET', '/api/public/shelf', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), holdHours: Number(setting('holdHours')), pieces: shelf(), makers: all('SELECT id, name, about FROM makers ORDER BY name') }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('clay:' + req.socket.remoteAddress, 12); return reserve(body) })
  route('POST', '/api/public/commission', 'anyone', ({ body, req }) => { limit('clayc:' + req.socket.remoteAddress, 5); const m = maker(body.maker); run('INSERT INTO commissions(id,maker,name,email,brief,budget,at) VALUES(?,?,?,?,?,?,?)', id(), m.id, str(body.name, 'Name', 60), email(body.email), str(body.brief, 'What would you like', 600), int(body.budget, 'Budget', 0, 1e7), today()) })
  const byToken = (t) => { sweep(); const h = get('SELECT * FROM holds WHERE token=?', t); must(h, 'Not found', 404); return h }
  const view = (h) => { const p = piece(h.piece); return { studio: setting('studio'), currency: setting('currency'), state: h.state, until: h.until, piece: card(p) } }
  route('GET', '/api/public/hold/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/hold/:token/release', 'anyone', ({ params }) => { release(byToken(params.token)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'pieces', description: 'Pottery on the shelf, optionally only food safe', inputSchema: object({ food_safe: { type: 'boolean' } }), run: ({ food_safe }) => shelf().filter((p) => p.stage !== 'sold' && (!food_safe || p.food_safe)).map(({ id: _, ...p }) => p) },
    { name: 'owed_to_makers', description: 'What each maker is owed from sales', inputSchema: object({}), run: () => all('SELECT * FROM makers').map((m) => ({ maker: m.name, owed: owed(m) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Claystudio Shelf is running: http://localhost:${await build().listen()}`)
