// Wrapworks: gifts wrapped and posted. Drop in or send the gift, choose paper
// and ribbon from stock, a queue with a daily capacity and last posting dates,
// gift message, photo-free proof step and tracking.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, colour TEXT NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, size TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, postage INTEGER NOT NULL, units INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, service TEXT NOT NULL, paper TEXT NOT NULL, ribbon TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, to_name TEXT NOT NULL, to_address TEXT NOT NULL, message TEXT NOT NULL DEFAULT '', arrive TEXT NOT NULL, send_by TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'waiting for gift', paid INTEGER NOT NULL DEFAULT 0, tracking TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'wrapworks', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3194), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Wrapworks', currency: 'USD', perDay: '20', postDays: '3', open: '1' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM papers').length) { for (const [n, k, c, s] of [['Kraft and twine', 'paper', '#b98b55', 80], ['Midnight stars', 'paper', '#27386b', 40], ['Poppy field', 'paper', '#c9463c', 25], ['Red satin', 'ribbon', '#b3202c', 60], ['Gold grosgrain', 'ribbon', '#caa23a', 12], ['Green velvet', 'ribbon', '#2e6b45', 30]]) run('INSERT INTO papers VALUES(?,?,?,?,?)', id(), n, k, c, s); for (const [s, a, p, post, u] of [['Small', 'Up to a paperback', 600, 450, 1], ['Medium', 'Up to a shoebox', 900, 750, 2], ['Large', 'Up to a suitcase', 1600, 1500, 4]]) run('INSERT INTO services VALUES(?,?,?,?,?,?)', id(), s, a, p, post, u) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'perDay', 'postDays', 'open'] })
  const today = () => isoDay(now())
  const load = (date) => get("SELECT COALESCE(SUM(s.units),0) n FROM jobs j JOIN services s ON s.id=j.service WHERE j.send_by=? AND j.state<>'cancelled'", date).n
  const stage = () => (setting('open') !== '1' ? 'ended' : load(addDays(today(), 1)) >= Number(setting('perDay')) ? 'busy' : 'available')
  const paper = (pid, kind) => { const p = get('SELECT * FROM papers WHERE id=? AND kind=?', String(pid), kind); must(p, `Choose a ${kind}`); return p }
  // The wrap day: the latest day with room that still lets the post arrive on time.
  const slot = (arrive, units) => { for (let d = addDays(arrive, -Number(setting('postDays'))); d > today(); d = addDays(d, -1)) if (load(d) + units <= Number(setting('perDay'))) return d; return null }

  const order = (b) => tx(() => { must(setting('open') === '1', 'We have closed the book for now', 409); const s = get('SELECT * FROM services WHERE id=?', String(b.service)); must(s, 'Choose a size'); const p = paper(b.paper, 'paper'), r = paper(b.ribbon, 'ribbon'); must(p.stock >= s.units, `${p.name} has run out`, 409); must(r.stock >= 1, `${r.name} has run out`, 409); const arrive = day(b.arrive, 'Arrive by'); must(arrive <= addDays(today(), 180), 'Within six months, please'); const sendBy = slot(arrive, s.units); must(sendBy, 'We cannot get it there by then', 409); const n = get('SELECT COUNT(*) n FROM jobs').n, ref = 'WW' + (101 + n), token = id() + id(), to = email(b.email), total = s.price + s.postage; run('INSERT INTO jobs(id,token,ref,service,paper,ribbon,name,email,to_name,to_address,message,arrive,send_by,total,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, s.id, p.id, r.id, str(b.name, 'Your name', 60), to, str(b.to_name, 'Who is it for', 60), str(b.to_address, 'Their address', 300), text(b.message, 200), arrive, sendBy, total, today()); run('UPDATE papers SET stock=stock-? WHERE id=?', s.units, p.id); run('UPDATE papers SET stock=stock-1 WHERE id=?', r.id); notify(to, `${ref}: bring or send us the gift by ${addDays(sendBy, -1)}`, `/?job=${token}`); emit('job.ordered', { ref, sendBy }); return { token, ref, total, send_by: sendBy } })
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const restock = (j) => { const s = get('SELECT * FROM services WHERE id=?', j.service); run('UPDATE papers SET stock=stock+? WHERE id=?', s.units, j.paper); run('UPDATE papers SET stock=stock+1 WHERE id=?', j.ribbon) }
  const cancel = (j, who) => tx(() => { must(j.state === 'waiting for gift', 'We already have the gift: ring us', 409); restock(j); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id); audit(who, `${j.ref} cancelled`) })
  const STEPS = { received: ['waiting for gift', 'received', 'We have your gift'], wrapped: ['received', 'wrapped', 'It is wrapped'], posted: ['wrapped', 'posted', 'It is in the post'] }
  const step = (jid, name, b, user) => tx(() => { const j = job(jid); if (name === 'paid') { must(!j.paid && j.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE jobs SET paid=1 WHERE id=?', j.id) } else { const s = STEPS[name]; must(s && j.state === s[0], 'Not the next step', 409); if (name === 'posted') { must(j.paid, 'Take payment before posting', 409); run('UPDATE jobs SET tracking=? WHERE id=?', str(b.tracking, 'Tracking number', 60), j.id) } run('UPDATE jobs SET state=? WHERE id=?', s[1], j.id); notify(j.email, `${j.ref}: ${s[2]}`, `/?job=${j.token}`) } audit(user.name, `${j.ref} ${name}`) })
  const full = ({ token, ...j }) => ({ ...j, size: get('SELECT size FROM services WHERE id=?', j.service).size, paper_name: get('SELECT name FROM papers WHERE id=?', j.paper).name, ribbon_name: get('SELECT name FROM papers WHERE id=?', j.ribbon).name, late: !['posted', 'cancelled'].includes(j.state) && j.send_by < today() })

  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), stage: stage(), jobs: all("SELECT * FROM jobs WHERE state<>'cancelled' ORDER BY state='posted', send_by, rowid LIMIT 300").map(full), papers: all('SELECT * FROM papers ORDER BY kind, name'), services: all('SELECT * FROM services ORDER BY units'), due: load(today()), perDay: Number(setting('perDay')) }))
  route('POST', '/api/jobs/:id/:step', 'staff', ({ params, body, user }) => (params.step === 'cancel' ? cancel(job(params.id), user.name) : step(params.id, params.step, body, user)))
  route('POST', '/api/papers', 'staff', ({ body }) => { const colour = str(body.colour, 'Colour', 7); must(/^#[0-9a-f]{6}$/i.test(colour), 'A colour like #b3202c'); must(['paper', 'ribbon'].includes(body.kind), 'Paper or ribbon'); run('INSERT INTO papers VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET kind=excluded.kind, colour=excluded.colour, stock=excluded.stock', id(), str(body.name, 'Name', 60), body.kind, colour, int(body.stock, 'Stock', 0, 1e5)) })
  route('POST', '/api/services', 'owner', ({ body }) => { run('INSERT INTO services VALUES(?,?,?,?,?,?) ON CONFLICT(size) DO UPDATE SET about=excluded.about, price=excluded.price, postage=excluded.postage, units=excluded.units', id(), str(body.size, 'Size', 30), str(body.about, 'About', 100), int(body.price, 'Wrapping', 0, 1e6), int(body.postage, 'Postage', 0, 1e6), int(body.units, 'Paper used', 1, 20)) })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), today: today(), stage: stage(), services: all('SELECT * FROM services ORDER BY units'), papers: all('SELECT id, name, kind, colour, stock > 3 AS plenty, stock > 0 AS has FROM papers ORDER BY kind, name') }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('wrap:' + req.socket.remoteAddress, 10); return order(body) })
  const byToken = (t) => { const j = get('SELECT * FROM jobs WHERE token=?', t); must(j, 'Order not found', 404); return j }
  const view = (j) => { const x = full(j); return { shop: setting('shop'), currency: setting('currency'), ref: x.ref, state: x.state, size: x.size, paper: x.paper_name, ribbon: x.ribbon_name, colours: [get('SELECT colour FROM papers WHERE id=?', j.paper).colour, get('SELECT colour FROM papers WHERE id=?', j.ribbon).colour], to_name: x.to_name, message: x.message, arrive: x.arrive, send_by: x.send_by, total: x.total, paid: !!x.paid, tracking: x.tracking } }
  route('GET', '/api/public/job/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/job/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'wrapping_options', description: 'Gift wrapping sizes, prices, papers and ribbons', inputSchema: object({}), run: () => ({ status: stage(), services: all('SELECT size, about, price, postage FROM services'), papers: all('SELECT name, kind FROM papers WHERE stock>0') }) },
    { name: 'todays_queue', description: 'Gifts that must be wrapped and posted today or are late', inputSchema: object({}), run: () => all("SELECT ref, state, send_by FROM jobs WHERE state NOT IN ('posted','cancelled') AND send_by<=?", today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Wrapworks is running: http://localhost:${await build().listen()}`)
