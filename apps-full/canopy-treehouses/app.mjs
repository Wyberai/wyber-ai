// Canopy Treehouses: sleep where the owls are. Six individual houses, seasonal
// and weekend rates with a two night weekend minimum, breakfast baskets, a
// changeover list and a door code released on the day.
import { randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS trees(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, sleeps INTEGER NOT NULL, stairs INTEGER NOT NULL, night INTEGER NOT NULL, about TEXT NOT NULL, closed TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, tree TEXT NOT NULL REFERENCES trees(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, guests INTEGER NOT NULL, arrive TEXT NOT NULL, leave_ TEXT NOT NULL, total INTEGER NOT NULL, baskets INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', code TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held', paid INTEGER NOT NULL DEFAULT 0, cleaned TEXT);
`
const TREES = [['Beech Loft', 2, 14, 18000, 'A high room among copper leaves.'], ['Oak Nest', 4, 18, 24000, 'Two sleeping decks round an old oak.'], ['Pine Perch', 2, 22, 16000, 'Small, warm and the highest of all.'], ['Owl Box', 2, 9, 15000, 'Low and quiet at the edge of the wood.'], ['Rope Bridge House', 4, 16, 28000, 'Reached over a slung bridge.'], ['Family Platform', 6, 12, 32000, 'Room for six and a long table outside.']]
const BASKET = 1400
export const nights = (a, b) => { const out = []; for (let d = a; d < b; d = addDays(d, 1)) out.push(d); return out }
const weekendNight = (d) => [5, 6].includes(new Date(d + 'T12:00:00').getDay())
const high = (d) => [6, 7, 8, 12].includes(Number(d.slice(5, 7)))
export const rate = (base, d) => Math.round(base * (high(d) ? 1.25 : 1) * (weekendNight(d) ? 1.2 : 1))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'canopy-treehouses', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3364), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { wood: 'Canopy Treehouses', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM trees LIMIT 1')) for (const t of TREES) run('INSERT INTO trees(id,name,sleeps,stairs,night,about) VALUES(?,?,?,?,?,?)', id(), ...t) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['wood', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const taken = (tree, arrive, leave) => !!get("SELECT 1 FROM stays WHERE tree=? AND state IN ('held','booked') AND arrive<? AND leave_>?", tree, leave, arrive)
  const check = (q) => { const arrive = day(q.arrive), leave = day(q.leave); must(arrive > today(), 'Choose a future date'); const n = nights(arrive, leave); must(n.length >= 1 && n.length <= 14, 'One to fourteen nights'); must(!(n.length === 1 && weekendNight(arrive)), 'Weekends are two nights or more'); return { arrive, leave, n, guests: int(q.guests || 2, 'Guests', 1, 6) } }
  const free = (q) => { const { arrive, leave, n, guests } = check(q); return all("SELECT * FROM trees WHERE closed='' AND sleeps>=? ORDER BY night", guests).filter((t) => !taken(t.id, arrive, leave)).map((t) => ({ id: t.id, name: t.name, about: t.about, sleeps: t.sleeps, stairs: t.stairs, total: n.reduce((s, d) => s + rate(t.night, d), 0) })) }
  const book = (b) => tx(() => { const found = free(b).find((t) => t.id === b.tree); must(found, 'That tree is not free', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO stays(id,token,tree,name,email,phone,guests,arrive,leave_,total,note,code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, found.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), Number(b.guests || 2), b.arrive, b.leave, found.total, text(b.note, 300), String(randomInt(1000, 10000))); notify(mail, `${found.name} is held`, `Pay to confirm. /?tree=${token}`); emit('stay.held', { arrive: b.arrive }); return { token } })
  const stay = (sid) => { const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Not found', 404); return s }
  // Money back on a cancellation: all of it a month out, half a fortnight out, none after.
  const refund = (s) => s.arrive >= addDays(today(), 28) ? s.paid : s.arrive >= addDays(today(), 14) ? Math.round(s.paid / 2) : 0
  const own = (token) => { const s = get('SELECT * FROM stays WHERE token=?', token); must(s, 'Not found', 404); return s }
  const theirs = (s) => { const t = get('SELECT name, stairs FROM trees WHERE id=?', s.tree); return { wood: setting('wood'), phone: setting('phone'), currency: setting('currency'), tree: t.name, stairs: t.stairs, name: s.name, guests: s.guests, arrive: s.arrive, leave: s.leave_, nights: nights(s.arrive, s.leave_).length, total: s.total + s.baskets * BASKET, baskets: s.baskets, basket: BASKET, paid: s.paid, state: s.state, refund: refund(s), canBasket: ['held', 'booked'].includes(s.state) && today() < addDays(s.arrive, -1), code: s.state === 'booked' && today() >= s.arrive && today() <= s.leave_ && s.paid >= s.total + s.baskets * BASKET ? s.code : null } }

  route('GET', '/api/public/wood', 'anyone', () => ({ wood: setting('wood'), phone: setting('phone'), currency: setting('currency'), trees: all('SELECT name, sleeps, stairs, night, about, closed FROM trees ORDER BY night') }))
  route('GET', '/api/public/free', 'anyone', ({ query, req }) => { limit('f:' + req.socket.remoteAddress, 60); return free(query) })
  route('POST', '/api/public/stays', 'anyone', ({ body, req }) => { limit('s:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/stay/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const s = own(params.token); tx(() => { if (body.what === 'baskets') { must(theirs(s).canBasket, 'Too late to change baskets', 409); run('UPDATE stays SET baskets=? WHERE id=?', int(body.baskets, 'Baskets', 0, nights(s.arrive, s.leave_).length * s.guests), s.id) } else { must(body.what === 'cancel' && ['held', 'booked'].includes(s.state) && s.arrive > today(), 'Please ring us', 409); const back = refund(s); run("UPDATE stays SET state='cancelled', paid=? WHERE id=?", s.paid - back, s.id); if (back) notify(s.email, 'Cancelled', `A refund of ${back} pence is due to you.`); emit('stay.cancelled', { refund: back }) } }); return theirs(own(params.token)) })
  route('GET', '/api/lodge', 'staff', () => { const t = today(); const list = all("SELECT s.*, x.name tree_name FROM stays s JOIN trees x ON x.id=s.tree WHERE s.state IN ('held','booked') OR (s.state='gone' AND s.cleaned IS NULL) ORDER BY s.arrive").map(({ token, leave_, ...s }) => ({ ...s, leave: leave_, owing: s.total + s.baskets * BASKET - s.paid })); return { today: t, currency: setting('currency'), stays: list, clean: list.filter((s) => s.leave <= t && !s.cleaned), baskets: list.filter((s) => s.baskets && s.arrive < t && s.leave >= t).map((s) => ({ tree: s.tree_name, note: s.note })), trees: all('SELECT id, name, closed FROM trees ORDER BY name') } })
  route('POST', '/api/stays/:id', 'staff', ({ params, body, user }) => tx(() => { const s = stay(params.id); if (body.what === 'payment') { must(['held', 'booked'].includes(s.state), 'Closed', 409); const owing = s.total + s.baskets * BASKET - s.paid; must(owing > 0, 'Paid in full', 409); const paid = s.paid + int(body.amount, 'Amount', 1, owing); run("UPDATE stays SET paid=?, state='booked' WHERE id=?", paid, s.id) } else if (body.what === 'out') { must(s.state === 'booked' && s.arrive <= today(), 'Not staying yet', 409); run("UPDATE stays SET state='gone', leave_=? WHERE id=?", today() < s.leave_ ? today() : s.leave_, s.id) } else if (body.what === 'cleaned') { must(s.leave_ <= today() && !s.cleaned, 'Not ready to clean', 409); run("UPDATE stays SET cleaned=?, state='gone' WHERE id=?", today(), s.id) } else { must(body.what === 'release' && s.state === 'held' && !s.paid, 'Money taken or confirmed', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id) } audit(user.name, `${body.what} ${s.name}`) }))
  route('POST', '/api/trees/:id', 'staff', ({ params, body, user }) => tx(() => { const t = get('SELECT * FROM trees WHERE id=?', params.id); must(t, 'No such tree', 404); const why = text(body.closed, 200); run('UPDATE trees SET closed=? WHERE id=?', why, t.id); audit(user.name, `${why ? 'closed' : 'opened'} ${t.name}`); return { affected: why ? get("SELECT COUNT(*) n FROM stays WHERE tree=? AND state IN ('held','booked') AND leave_>?", t.id, today()).n : 0 } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'free_trees', description: 'Treehouses free for dates, with total in pence', inputSchema: object({ arrive: { type: 'string' }, leave: { type: 'string' }, guests: { type: 'integer' } }, ['arrive', 'leave']), run: (a) => free(a).map(({ id: _, about, ...t }) => t) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Canopy Treehouses is running: http://localhost:${await build().listen()}`)
