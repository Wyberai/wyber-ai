// Honey Shares: adopt a hive, get the harvest. Each hive is split into shares
// for a season, the beekeeper records visits and harvests by weight, the
// harvest is divided fairly into jars per share, and collection is ticked off.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS hives(id TEXT PRIMARY KEY, name TEXT NOT NULL, apiary TEXT NOT NULL, season INTEGER NOT NULL, shares INTEGER NOT NULL, price INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0, UNIQUE(name, season));
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, hive TEXT NOT NULL REFERENCES hives(id), name TEXT NOT NULL, email TEXT NOT NULL, shares INTEGER NOT NULL, total INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'joined', jars INTEGER NOT NULL DEFAULT 0, collected INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, hive TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL, grams INTEGER NOT NULL DEFAULT 0, private INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'honey-shares', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3197), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { apiary: 'Honey Shares', currency: 'USD', jarGrams: '340', keeperPercent: '20' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM hives').length) { const y = new Date().getFullYear(); for (const [n, a, s, p] of [['Clover', 'Orchard meadow', 8, 4500], ['Bramble', 'Orchard meadow', 8, 4500], ['Heather', 'Moor edge', 6, 5500]]) run('INSERT INTO hives(id,name,apiary,season,shares,price) VALUES(?,?,?,?,?,?)', id(), n, a, y, s, p) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['apiary', 'currency', 'jarGrams', 'keeperPercent'] })
  const today = () => isoDay(now())
  const hive = (hid) => { const x = get('SELECT * FROM hives WHERE id=?', String(hid)); must(x, 'Hive not found', 404); return x }
  const taken = (hid) => get("SELECT COALESCE(SUM(shares),0) n FROM members WHERE hive=? AND state='joined'", hid).n
  const harvest = (hid) => get('SELECT COALESCE(SUM(grams),0) n FROM notes WHERE hive=?', hid).n
  const stage = (x) => { const left = x.shares - taken(x.id); return x.closed || left <= 0 ? 'allocated' : left <= 2 ? 'few left' : 'open' }
  const card = (x) => ({ id: x.id, name: x.name, apiary: x.apiary, season: x.season, price: x.price, shares: x.shares, left: x.closed ? 0 : Math.max(0, x.shares - taken(x.id)), stage: stage(x), grams: harvest(x.id) })
  const open = () => all('SELECT * FROM hives WHERE closed=0 ORDER BY season DESC, name').map(card)
  const diary = (hid, all_) => all(`SELECT date, kind, note, grams FROM notes WHERE hive=?${all_ ? '' : ' AND private=0'} ORDER BY date DESC, rowid DESC`, hid)

  const adopt = (b) => tx(() => { const x = hive(b.hive), shares = int(b.shares, 'Shares', 1, 4), to = email(b.email); must(!x.closed && taken(x.id) + shares <= x.shares, 'Not enough shares left', 409); must(!get("SELECT 1 FROM members WHERE hive=? AND email=? AND state='joined'", x.id, to), 'You already share this hive', 409); const n = get('SELECT COUNT(*) n FROM members').n, ref = 'HS' + (101 + n), token = id() + id(); run('INSERT INTO members(id,token,ref,hive,name,email,shares,total) VALUES(?,?,?,?,?,?,?,?)', id(), token, ref, x.id, str(b.name, 'Name', 60), to, shares, shares * x.price); notify(to, `${ref}: welcome to hive ${x.name}`, `/?share=${token}`); emit('share.taken', { ref, hive: x.name }); return { token, ref, total: shares * x.price } })
  // The keeper takes their part; the rest is split by share, rounding down to whole jars.
  const split = (x) => { const jarG = Number(setting('jarGrams')), jars = Math.floor(harvest(x.id) / jarG), keeper = Math.ceil((jars * Number(setting('keeperPercent'))) / 100), pool = jars - keeper; const members = all("SELECT * FROM members WHERE hive=? AND state='joined' AND paid>=total ORDER BY rowid", x.id); const per = x.shares ? Math.floor(pool / x.shares) : 0; return { jars, keeper, per, spare: pool - members.reduce((s, m) => s + per * m.shares, 0), members } }
  const allocate = (hid, user) => tx(() => { const x = hive(hid); must(!x.closed, 'Already allocated', 409); must(harvest(x.id) > 0, 'Record the harvest first', 409); must(!get("SELECT 1 FROM members WHERE hive=? AND state='joined' AND paid<total", x.id), 'Some shares are not paid: take payment or remove them', 409); const s = split(x); for (const m of s.members) { run('UPDATE members SET jars=? WHERE id=?', s.per * m.shares, m.id); notify(m.email, `Hive ${x.name}: your harvest is ${s.per * m.shares} jars`, `Come and collect. /?share=${m.token}`) } run('UPDATE hives SET closed=1 WHERE id=?', x.id); audit(user.name, `${x.name} allocated ${s.per} jars a share`); emit('harvest.allocated', { hive: x.name, per_share: s.per }); return { per: s.per, spare: s.spare, keeper: s.keeper } })
  const record = (hid, b, user) => { const x = hive(hid); must(['visit', 'harvest'].includes(b.kind), 'Visit or harvest'); const grams = b.kind === 'harvest' ? int(b.grams, 'Weight in grams', 1, 1e6) : 0; must(!(x.closed && b.kind === 'harvest'), 'This season is already shared out', 409); run('INSERT INTO notes VALUES(?,?,?,?,?,?,?)', id(), x.id, today(), b.kind, str(b.note, 'Note', 400), grams, b.private && b.kind === 'visit' ? 1 : 0); audit(user.name, `${x.name} ${b.kind}`) }
  const member = (mid) => { const m = get('SELECT * FROM members WHERE id=?', String(mid)); must(m, 'Not found', 404); return m }

  route('GET', '/api/apiary', 'staff', () => ({ currency: setting('currency'), hives: all('SELECT * FROM hives ORDER BY season DESC, name').map((x) => ({ ...card(x), closed: !!x.closed, split: (({ jars, keeper, per, spare }) => ({ jars, keeper, per, spare }))(split(x)), diary: diary(x.id, true).slice(0, 6), members: all("SELECT id, ref, name, email, shares, total, paid, jars, collected FROM members WHERE hive=? AND state='joined' ORDER BY rowid", x.id) })) }))
  route('POST', '/api/hives/:id/note', 'staff', ({ params, body, user }) => record(params.id, body, user))
  route('POST', '/api/hives/:id/allocate', 'owner', ({ params, user }) => allocate(params.id, user))
  route('POST', '/api/members/:id/paid', 'staff', ({ params, user }) => { const m = member(params.id); must(m.state === 'joined' && m.paid < m.total, 'Nothing to take', 409); run('UPDATE members SET paid=total WHERE id=?', m.id); audit(user.name, `${m.ref} paid`) })
  route('POST', '/api/members/:id/remove', 'owner', ({ params, user }) => { const m = member(params.id); must(m.state === 'joined' && !hive(m.hive).closed, 'Too late', 409); run("UPDATE members SET state='removed' WHERE id=?", m.id); notify(m.email, `${m.ref}: your share has been released`, 'Get in touch if this is a mistake.'); audit(user.name, `${m.ref} removed`) })
  route('POST', '/api/members/:id/collected', 'staff', ({ params, body }) => { const m = member(params.id), left = m.jars - m.collected, n = int(body.jars, 'Jars', 1, 1000); must(n <= left, `Only ${left} to collect`, 409); run('UPDATE members SET collected=collected+? WHERE id=?', n, m.id) })
  route('POST', '/api/hives', 'owner', ({ body }) => { const name = str(body.name, 'Hive', 40), season = int(body.season, 'Season', 2000, 2100); must(!get('SELECT 1 FROM hives WHERE name=? AND season=?', name, season), 'That hive is already listed', 409); run('INSERT INTO hives(id,name,apiary,season,shares,price) VALUES(?,?,?,?,?,?)', id(), name, str(body.apiary, 'Apiary', 60), season, int(body.shares, 'Shares', 1, 100), int(body.price, 'Price', 0, 1e7)) })

  route('GET', '/api/public/hives', 'anyone', () => ({ apiary: setting('apiary'), currency: setting('currency'), jarGrams: Number(setting('jarGrams')), keeperPercent: Number(setting('keeperPercent')), hives: open() }))
  route('POST', '/api/public/adopt', 'anyone', ({ body, req }) => { limit('bee:' + req.socket.remoteAddress, 8); return adopt(body) })
  route('GET', '/api/public/share/:token', 'anyone', ({ params }) => { const m = get('SELECT * FROM members WHERE token=?', params.token); must(m, 'Not found', 404); const x = hive(m.hive); return { apiary: setting('apiary'), currency: setting('currency'), ref: m.ref, name: m.name, state: m.state, hive: x.name, site: x.apiary, season: x.season, shares: m.shares, of: x.shares, total: m.total, paid: m.paid, jars: m.jars, collected: m.collected, allocated: !!x.closed, grams: harvest(x.id), diary: diary(x.id) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'hives', description: 'Hives open for adoption with shares left and harvest so far', inputSchema: object({}), run: () => open().map(({ id: _, ...x }) => x) },
    { name: 'jars_to_collect', description: 'Members with honey still waiting', inputSchema: object({}), run: () => all('SELECT ref, name, jars - collected AS jars FROM members WHERE jars > collected') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Honey Shares is running: http://localhost:${await build().listen()}`)
