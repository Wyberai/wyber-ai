// Reuse Timber: salvaged boards with a history. Every stack records where it
// came from, sizes and nails, boards are sold by the piece or cut list, holds
// lapse, and a cut list is matched against what is in the yard.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stacks(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, species TEXT NOT NULL, from_ TEXT NOT NULL, year INTEGER NOT NULL, width INTEGER NOT NULL, thick INTEGER NOT NULL, length INTEGER NOT NULL, count INTEGER NOT NULL, per_metre INTEGER NOT NULL, nails INTEGER NOT NULL DEFAULT 0, treated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held', until TEXT NOT NULL, total INTEGER NOT NULL, delivery TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS lines(hold TEXT NOT NULL, stack TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'reuse-timber', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3192), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { yard: 'Reuse Timber', currency: 'USD', holdDays: '4' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM stacks').length) { let n = 0; for (const [s, f, y, w, t, l, c, p, nails, tr] of [['Oak', 'A chapel floor, taken up in one day', 1891, 140, 22, 2400, 60, 1400, 1, 'Untreated'], ['Pitch pine', 'Roof joists from a mill', 1874, 225, 75, 3600, 14, 2600, 1, 'Untreated'], ['Scaffold board', 'Local builder, end of life', 2019, 225, 38, 2400, 40, 350, 0, 'Untreated'], ['Iroko', 'School laboratory benches', 1962, 190, 40, 1800, 9, 3100, 0, 'Oiled']]) run('INSERT INTO stacks VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), 'RT' + (101 + n++), s, f, y, w, t, l, c, p, nails, tr) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['yard', 'currency', 'holdDays'] })
  const today = () => isoDay(now())
  const sweep = () => run("UPDATE holds SET state='lapsed' WHERE state='held' AND until<?", now().toISOString())
  const heldCount = (sid) => get("SELECT COALESCE(SUM(l.qty),0) n FROM lines l JOIN holds h ON h.id=l.hold WHERE l.stack=? AND h.state='held'", sid).n
  const free = (s) => s.count - heldCount(s.id)
  const stage = (s) => (s.count === 0 ? 'gone' : free(s) <= 0 ? 'held' : 'stacked')
  const each = (s) => Math.round((s.per_metre * s.length) / 1000)
  const card = (s) => ({ id: s.id, code: s.code, species: s.species, from: s.from_, year: s.year, width: s.width, thick: s.thick, length: s.length, free: Math.max(0, free(s)), each: each(s), per_metre: s.per_metre, nails: !!s.nails, treated: s.treated, stage: stage(s) })
  const yard = ({ species } = {}) => { sweep(); return all('SELECT * FROM stacks WHERE count>0 ORDER BY species, length DESC').filter((s) => !species || s.species === species).map(card) }
  const stack = (sid) => { const s = get('SELECT * FROM stacks WHERE id=?', String(sid)); must(s, 'Stack not found', 404); return s }

  // For each wanted cut, the boards that can give it, fitting several cuts from one board (4 mm saw kerf).
  const plan = (cuts) => { must(Array.isArray(cuts) && cuts.length > 0 && cuts.length <= 30, 'List your cuts'); const wanted = []; for (const c of cuts) { const length = int(c.length, 'Cut length mm', 50, 8000), width = int(c.width, 'Width mm', 10, 600), thick = int(c.thick, 'Thickness mm', 5, 300), qty = int(c.qty, 'How many', 1, 100); for (let i = 0; i < qty; i++) wanted.push({ length, width, thick }) } wanted.sort((a, b) => b.length - a.length); const stacks = yard(), boards = [], missing = []; const used = {}; for (const cut of wanted) { let board = boards.find((b) => b.left >= cut.length && b.s.width >= cut.width && b.s.thick >= cut.thick); if (!board) { const s = stacks.filter((x) => x.length >= cut.length && x.width >= cut.width && x.thick >= cut.thick && x.free - (used[x.id] ?? 0) > 0).sort((a, b) => a.each - b.each)[0]; if (s) { used[s.id] = (used[s.id] ?? 0) + 1; board = { s, left: s.length, cuts: [] }; boards.push(board) } } if (board) { board.cuts.push(cut.length); board.left -= cut.length + 4 } else missing.push(cut) } return { boards: boards.map((b) => ({ stack: b.s.id, code: b.s.code, species: b.s.species, cuts: b.cuts, offcut: Math.max(0, b.left), price: b.s.each })), total: boards.reduce((n, b) => n + b.s.each, 0), missing } }

  const hold = (b) => tx(() => { sweep(); must(Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 20, 'Pick some boards'); const wanted = new Map(); for (const x of b.items) { const s = stack(x.stack); wanted.set(s.id, (wanted.get(s.id) ?? 0) + int(x.qty, 'How many', 1, 500)) } let total = 0; const rows = [...wanted].map(([sid, qty]) => { const s = stack(sid); must(free(s) >= qty, `Only ${Math.max(0, free(s))} of ${s.code} free`, 409); total += each(s) * qty; return { sid, qty, price: each(s) } }); const hid = id(), token = id() + id(), ref = 'H' + (1001 + get('SELECT COUNT(*) n FROM holds').n), to = email(b.email); run('INSERT INTO holds(id,token,ref,name,email,until,total,delivery) VALUES(?,?,?,?,?,?,?,?)', hid, token, ref, str(b.name, 'Name', 60), to, new Date(now().getTime() + Number(setting('holdDays')) * 864e5).toISOString(), total, text(b.delivery, 200)); for (const r of rows) run('INSERT INTO lines VALUES(?,?,?,?)', hid, r.sid, r.qty, r.price); notify(to, `${ref}: boards held`, `/?hold=${token}`); emit('boards.held', { ref, total }); return { token, ref, total } })
  const holding = (hid) => { const x = get('SELECT * FROM holds WHERE id=?', String(hid)); must(x, 'Hold not found', 404); return x }
  const linesOf = (hid) => all('SELECT l.qty, l.price, s.code, s.species, s.length, s.width, s.thick, s.from_, s.nails FROM lines l JOIN stacks s ON s.id=l.stack WHERE l.hold=?', hid)
  const collect = (hid, user) => tx(() => { sweep(); const x = holding(hid); must(x.state === 'held', `It is ${x.state}`, 409); for (const l of all('SELECT * FROM lines WHERE hold=?', x.id)) run('UPDATE stacks SET count=count-? WHERE id=?', l.qty, l.stack); run("UPDATE holds SET state='collected' WHERE id=?", x.id); audit(user.name, `${x.ref} collected ${x.total}`); emit('boards.sold', { ref: x.ref }) })

  route('GET', '/api/yard', 'staff', () => { sweep(); return { currency: setting('currency'), stacks: all('SELECT * FROM stacks ORDER BY count=0, code').map((s) => ({ ...card(s), count: s.count, held: heldCount(s.id) })), holds: all("SELECT * FROM holds ORDER BY state<>'held', until LIMIT 100").map(({ token, ...x }) => ({ ...x, lines: linesOf(x.id) })), takings: get("SELECT COALESCE(SUM(total),0) n FROM holds WHERE state='collected'").n } })
  route('POST', '/api/holds/:id/collected', 'staff', ({ params, user }) => collect(params.id, user))
  route('POST', '/api/holds/:id/release', 'staff', ({ params, user }) => { const x = holding(params.id); must(x.state === 'held', 'Nothing to release', 409); run("UPDATE holds SET state='released' WHERE id=?", x.id); audit(user.name, `${x.ref} released`) })
  route('POST', '/api/stacks', 'staff', ({ body, user }) => { const code = 'RT' + (101 + get('SELECT COUNT(*) n FROM stacks').n); run('INSERT INTO stacks VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), code, str(body.species, 'Species', 40), str(body.from, 'Where it came from', 200), int(body.year, 'Year', 1500, 2100), int(body.width, 'Width mm', 10, 600), int(body.thick, 'Thickness mm', 5, 300), int(body.length, 'Length mm', 100, 8000), int(body.count, 'How many', 1, 100000), int(body.per_metre, 'Price per metre', 0, 1e6), body.nails ? 1 : 0, str(body.treated, 'Treatment', 60)); audit(user.name, `${code} stacked`); return { code } })
  route('POST', '/api/stacks/:id/count', 'staff', ({ params, body, user }) => { const s = stack(params.id), count = int(body.count, 'Count', 0, 100000); must(count >= heldCount(s.id), 'More than that are on hold', 409); run('UPDATE stacks SET count=? WHERE id=?', count, s.id); audit(user.name, `${s.code} counted ${count}`) })

  route('GET', '/api/public/yard', 'anyone', ({ query }) => ({ yard: setting('yard'), currency: setting('currency'), holdDays: Number(setting('holdDays')), species: all('SELECT DISTINCT species FROM stacks WHERE count>0 ORDER BY species').map((r) => r.species), stacks: yard(query) }))
  route('POST', '/api/public/plan', 'anyone', ({ body, req }) => { limit('plan:' + req.socket.remoteAddress, 40); return plan(body.cuts) })
  route('POST', '/api/public/hold', 'anyone', ({ body, req }) => { limit('wood:' + req.socket.remoteAddress, 10); return hold(body) })
  const byToken = (t) => { sweep(); const x = get('SELECT * FROM holds WHERE token=?', t); must(x, 'Not found', 404); return x }
  const view = (x) => ({ yard: setting('yard'), currency: setting('currency'), ref: x.ref, state: x.state, until: x.until, total: x.total, lines: linesOf(x.id) })
  route('GET', '/api/public/hold/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/hold/:token/release', 'anyone', ({ params }) => { const x = byToken(params.token); must(x.state === 'held', 'Nothing to release', 409); run("UPDATE holds SET state='released' WHERE id=?", x.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'timber_in_yard', description: 'Salvaged boards in stock with sizes, history and price', inputSchema: object({ species: { type: 'string' } }), run: (a) => yard(a).map(({ id: _, ...s }) => s) },
    { name: 'plan_cuts', description: 'Which boards would cover a cut list, and what it costs', inputSchema: object({ cuts: { type: 'array', items: object({ length: { type: 'number' }, width: { type: 'number' }, thick: { type: 'number' }, qty: { type: 'number' } }) } }, ['cuts']), run: ({ cuts }) => plan(cuts) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Reuse Timber is running: http://localhost:${await build().listen()}`)
