// Cuppa Stamps: coffee cards that live on your phone. A cafe owner sets the
// card, staff stamp by the customer's code, the customer watches it fill and
// gets a free cup code that works once.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cafes(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, need INTEGER NOT NULL, reward TEXT NOT NULL, colour TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS holders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS cards(holder TEXT NOT NULL, cafe TEXT NOT NULL, stamps INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(holder, cafe));
CREATE TABLE IF NOT EXISTS cups(code TEXT PRIMARY KEY, holder TEXT NOT NULL, cafe TEXT NOT NULL, won TEXT NOT NULL, used TEXT);
CREATE TABLE IF NOT EXISTS stamps_(n INTEGER PRIMARY KEY AUTOINCREMENT, holder TEXT NOT NULL, cafe TEXT NOT NULL, at INTEGER NOT NULL, by_ TEXT NOT NULL, count INTEGER NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
`
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = (n) => { let s = ''; for (const c of id()) { s += LETTERS[c.charCodeAt(0) % LETTERS.length]; if (s.length === n) break } return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cuppa-stamps', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3216), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => { defaults(run, { brand: 'Cuppa Stamps' }); if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM cafes').length) for (const [n, need, r, c] of [['The Copper Kettle', 9, 'Any coffee free', '#8a4b1f'], ['Harbour Beans', 6, 'Free flat white', '#1f5f7a']]) run('INSERT INTO cafes VALUES(?,?,?,?,?)', id(), n, need, r, c) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['brand'] })
  const today = () => isoDay(now())
  const cafes = () => all('SELECT * FROM cafes ORDER BY name')
  const cafe = (cid) => { const c = get('SELECT * FROM cafes WHERE id=?', String(cid)); must(c, 'Cafe not found', 404); return c }
  const holderBy = (value) => { const h_ = get('SELECT * FROM holders WHERE code=?', String(value ?? '').trim().toUpperCase()); must(h_, 'No card with that code', 404); return h_ }
  const cardsOf = (h_) => cafes().map((c) => { const k = get('SELECT * FROM cards WHERE holder=? AND cafe=?', h_.id, c.id); const stamps = k?.stamps ?? 0; return { cafe: c.name, id: c.id, colour: c.colour, reward: c.reward, need: c.need, stamps, total: k?.total ?? 0, stage: stamps === c.need - 1 ? 'one to go' : get('SELECT 1 FROM cups WHERE holder=? AND cafe=? AND used IS NULL', h_.id, c.id) ? 'free cup' : 'collecting', free: all('SELECT code, won FROM cups WHERE holder=? AND cafe=? AND used IS NULL', h_.id, c.id) } })
  const view = (h_) => ({ brand: setting('brand'), name: h_.name, code: h_.code, cards: cardsOf(h_) })
  const join_ = (b) => { const to = email(b.email); const had = get('SELECT * FROM holders WHERE email=?', to); if (had) { notify(to, `Your ${setting('brand')} card`, `/?card=${had.token}`); return { emailed: true } } const token = id() + id(); let c; do c = code(6); while (get('SELECT 1 FROM holders WHERE code=?', c)); run('INSERT INTO holders VALUES(?,?,?,?,?)', id(), token, c, str(b.name, 'Name', 60), to); notify(to, `Your ${setting('brand')} card`, `/?card=${token}`); return { token } }
  // Each full card becomes a free cup with its own code; extra stamps carry over.
  const stamp = (b, user) => tx(() => { const c = cafe(b.cafe), h_ = holderBy(b.code), count = int(b.count || 1, 'Cups', 1, 6); const given = get('SELECT COALESCE(SUM(count),0) n FROM stamps_ WHERE holder=? AND cafe=? AND at>? AND undone=0', h_.id, c.id, now().getTime() - 3600000).n; must(given + count <= 8, 'Too many stamps in one hour', 409); run('INSERT INTO cards(holder,cafe,stamps,total) VALUES(?,?,?,?) ON CONFLICT(holder,cafe) DO UPDATE SET stamps=stamps+excluded.stamps, total=total+excluded.total', h_.id, c.id, count, count); run('INSERT INTO stamps_(holder,cafe,at,by_,count) VALUES(?,?,?,?,?)', h_.id, c.id, now().getTime(), user.name, count); let k = get('SELECT stamps FROM cards WHERE holder=? AND cafe=?', h_.id, c.id).stamps, won = 0; while (k >= c.need) { k -= c.need; run('INSERT INTO cups(code,holder,cafe,won) VALUES(?,?,?,?)', code(8), h_.id, c.id, today()); won++ } run('UPDATE cards SET stamps=? WHERE holder=? AND cafe=?', k, h_.id, c.id); if (won) emit('card.filled', { cafe: c.name }); return { name: h_.name, stamps: k, need: c.need, won } })
  const redeem = (b, user) => tx(() => { const cup = get('SELECT * FROM cups WHERE code=?', String(b.code ?? '').trim().toUpperCase()); must(cup, 'No free cup with that code', 404); must(!cup.used, 'Already had', 409); must(cup.cafe === b.cafe, 'That cup is for another cafe', 409); run('UPDATE cups SET used=? WHERE code=?', today(), cup.code); audit(user.name, `redeemed ${cup.code}`); return { reward: cafe(cup.cafe).reward } })
  const report = () => cafes().map((c) => ({ ...c, holders: get('SELECT COUNT(*) n FROM cards WHERE cafe=?', c.id).n, stamps: get('SELECT COALESCE(SUM(total),0) n FROM cards WHERE cafe=?', c.id).n, waiting: get('SELECT COUNT(*) n FROM cups WHERE cafe=? AND used IS NULL', c.id).n, given: get('SELECT COUNT(*) n FROM cups WHERE cafe=? AND used IS NOT NULL', c.id).n }))

  route('GET', '/api/counter', 'staff', () => ({ cafes: report(), recent: all('SELECT s.n, s.at, s.by_, s.count, s.undone, h.name, c.name cafe FROM stamps_ s JOIN holders h ON h.id=s.holder JOIN cafes c ON c.id=s.cafe ORDER BY s.n DESC LIMIT 15') }))
  route('POST', '/api/stamp', 'staff', ({ body, user }) => stamp(body, user))
  route('POST', '/api/redeem', 'staff', ({ body, user }) => redeem(body, user))
  // A wrong stamp can be taken back for ten minutes, unless it has already become a cup.
  route('POST', '/api/stamps/:n/undo', 'staff', ({ params, user }) => tx(() => { const s = get('SELECT * FROM stamps_ WHERE n=? AND undone=0', Number(params.n)); must(s && s.at > now().getTime() - 600000, 'Too late to undo', 409); const k = get('SELECT stamps FROM cards WHERE holder=? AND cafe=?', s.holder, s.cafe); must(k.stamps >= s.count, 'It already made a free cup', 409); run('UPDATE cards SET stamps=stamps-?, total=total-? WHERE holder=? AND cafe=?', s.count, s.count, s.holder, s.cafe); run('UPDATE stamps_ SET undone=1 WHERE n=?', s.n); audit(user.name, 'undid a stamp') }))
  route('POST', '/api/cafes', 'owner', ({ body }) => { const colour = str(body.colour, 'Colour', 7); must(/^#[0-9a-f]{6}$/i.test(colour), 'A colour like #8a4b1f'); run('INSERT INTO cafes VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET need=excluded.need, reward=excluded.reward, colour=excluded.colour', id(), str(body.name, 'Cafe', 60), int(body.need, 'Stamps needed', 3, 20), str(body.reward, 'Reward', 80), colour) })
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('cup:' + req.socket.remoteAddress, 8); return join_(body) })
  route('GET', '/api/public/card/:token', 'anyone', ({ params, req }) => { limit('card:' + req.socket.remoteAddress, 120); const h_ = get('SELECT * FROM holders WHERE token=?', params.token); must(h_, 'Card not found', 404); return view(h_) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'loyalty_report', description: 'Stamps, card holders and free cups by cafe', inputSchema: object({}), run: () => report().map(({ name, holders, stamps, waiting, given }) => ({ cafe: name, holders, stamps, free_cups_waiting: waiting, free_cups_given: given })) },
    { name: 'loyalty_cafes', description: 'The cafes and what a full card earns', inputSchema: object({}), run: () => cafes().map(({ name, need, reward }) => ({ name, stamps_needed: need, reward })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cuppa Stamps is running: http://localhost:${await build().listen()}`)
