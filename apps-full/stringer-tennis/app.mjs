// Stringer Tennis: racquets strung overnight. Strings in stock by the set,
// tension recorded per racquet and remembered for next time, a bench limit per
// night, drop off and ready messages, and a restring reminder.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS strings_(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, type TEXT NOT NULL, price INTEGER NOT NULL, sets INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, racquet TEXT NOT NULL, string TEXT NOT NULL, mains INTEGER NOT NULL, crosses INTEGER NOT NULL, drop_date TEXT NOT NULL, ready_date TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', paid INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', reminded INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stringer-tennis', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3198), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Stringer Tennis', currency: 'USD', perNight: '8', labour: '1800', lowSets: '3', remindDays: '90' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM strings_').length) for (const [n, t, p, s] of [['Natural gut 1.30', 'Gut', 4200, 3], ['Poly spin 1.25', 'Polyester', 1400, 24], ['Soft multi 1.30', 'Multifilament', 1800, 12], ['Club synthetic 1.32', 'Synthetic', 800, 40]]) run('INSERT INTO strings_ VALUES(?,?,?,?,?)', id(), n, t, p, s)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'perNight', 'labour', 'lowSets', 'remindDays'] })
  const today = () => isoDay(now())
  const stage = (s) => (s.sets <= 0 ? 'out' : s.sets <= Number(setting('lowSets')) ? 'low' : 'in stock')
  const strings = () => all('SELECT * FROM strings_ ORDER BY type, price').map((s) => ({ id: s.id, name: s.name, type: s.type, price: s.price + Number(setting('labour')), sets: s.sets, stage: stage(s) }))
  const booked = (date) => get("SELECT COUNT(*) n FROM jobs WHERE drop_date=? AND state<>'cancelled'", date).n
  const nights = () => Array.from({ length: 10 }, (_, i) => addDays(today(), i)).map((d) => ({ date: d, left: Math.max(0, Number(setting('perNight')) - booked(d)) }))

  const book = (b) => tx(() => { const s = get('SELECT * FROM strings_ WHERE id=?', String(b.string)); must(s, 'Pick a string'); must(s.sets > 0, `${s.name} is out of stock`, 409); const drop = day(b.drop_date, 'Drop-off day'); must(drop >= today() && drop <= addDays(today(), 30), 'Within the next month'); must(booked(drop) < Number(setting('perNight')), 'The bench is full that night', 409); const mains = int(b.mains, 'Tension, mains (lb)', 30, 75), crosses = int(b.crosses || mains, 'Tension, crosses (lb)', 30, 75), to = email(b.email), racquet = str(b.racquet, 'Racquet', 60); const seq = get('SELECT COALESCE(MAX(seq),0)+1 n FROM jobs').n, ref = 'ST' + (100 + seq); const known = get('SELECT token FROM jobs WHERE email=?', to); const token = known?.token ?? id() + id(); const price = s.price + Number(setting('labour')); run('INSERT INTO jobs(id,token,ref,name,email,racquet,string,mains,crosses,drop_date,ready_date,price,note,seq) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, str(b.name, 'Name', 60), to, racquet, s.id, mains, crosses, drop, addDays(drop, 1), price, text(b.note, 200), seq); run('UPDATE strings_ SET sets=sets-1 WHERE id=?', s.id); notify(to, `${ref}: drop your racquet on ${drop}`, `/?mine=${token}`); emit('job.booked', { ref, drop }); return known ? { ref, price, emailed: true } : { token, ref, price } })
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const cancel = (j, who) => tx(() => { must(j.state === 'booked', 'We already have the racquet', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id); run('UPDATE strings_ SET sets=sets+1 WHERE id=?', j.string); audit(who, `${j.ref} cancelled`) })
  const STEPS = { received: ['booked', 'received'], strung: ['received', 'ready'], collected: ['ready', 'collected'] }
  const step = (jid, name, user) => tx(() => { const j = job(jid); if (name === 'paid') { must(!j.paid && j.state !== 'cancelled', 'Nothing to take', 409); run('UPDATE jobs SET paid=1 WHERE id=?', j.id) } else { const s = STEPS[name]; must(s && j.state === s[0], 'Not the next step', 409); if (name === 'collected') must(j.paid, 'Take payment first', 409); run('UPDATE jobs SET state=?, ready_date=? WHERE id=?', s[1], name === 'strung' ? today() : j.ready_date, j.id); if (name === 'strung') notify(j.email, `${j.ref}: your racquet is ready`, `${j.racquet} at ${j.mains}/${j.crosses} lb.`) } audit(user.name, `${j.ref} ${name}`) })
  // One gentle reminder once a racquet has been back long enough.
  const remind = () => { let n = 0; for (const j of all("SELECT * FROM jobs WHERE state='collected' AND reminded=0 AND ready_date<=?", addDays(today(), -Number(setting('remindDays'))))) { run('UPDATE jobs SET reminded=1 WHERE id=?', j.id); if (get("SELECT 1 FROM jobs WHERE email=? AND racquet=? AND seq>? AND state<>'cancelled'", j.email, j.racquet, j.seq)) continue; notify(j.email, `Time to restring your ${j.racquet}?`, `Last time ${j.mains}/${j.crosses} lb. /?mine=${j.token}`); n++ } return n }
  const full = ({ token, ...j }) => ({ ...j, string_name: get('SELECT name FROM strings_ WHERE id=?', j.string)?.name, late: ['booked', 'received'].includes(j.state) && j.ready_date < today() })

  route('GET', '/api/bench', 'staff', () => { remind(); return { today: today(), currency: setting('currency'), labour: Number(setting('labour')), jobs: all("SELECT * FROM jobs WHERE state<>'cancelled' ORDER BY state='collected', drop_date, seq LIMIT 300").map(full), strings: all('SELECT * FROM strings_ ORDER BY type, price').map((s) => ({ ...s, stage: stage(s) })), nights: nights(), takings: get('SELECT COALESCE(SUM(price),0) n FROM jobs WHERE paid=1').n } })
  route('POST', '/api/jobs/:id/:step', 'staff', ({ params, user }) => (params.step === 'cancel' ? cancel(job(params.id), user.name) : step(params.id, params.step, user)))
  route('POST', '/api/strings_', 'staff', ({ body }) => { run('INSERT INTO strings_ VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET type=excluded.type, price=excluded.price, sets=excluded.sets', id(), str(body.name, 'String', 60), str(body.type, 'Type', 30), int(body.price, 'Price', 0, 1e6), int(body.sets, 'Sets', 0, 1e5)) })

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), today: today(), strings: strings(), nights: nights() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('string:' + req.socket.remoteAddress, 10); return book(body) })
  const mine = (t) => { const rows = all('SELECT * FROM jobs WHERE token=? ORDER BY seq DESC', t); must(rows.length, 'Not found', 404); return { shop: setting('shop'), currency: setting('currency'), name: rows[0].name, jobs: rows.map(full).map((j) => ({ id: j.id, ref: j.ref, racquet: j.racquet, string: j.string_name, stringId: j.string, mains: j.mains, crosses: j.crosses, drop_date: j.drop_date, ready_date: j.ready_date, price: j.price, state: j.state })) } }
  route('GET', '/api/public/mine/:token', 'anyone', ({ params }) => mine(params.token))
  route('POST', '/api/public/mine/:token', 'anyone', ({ params, body, req }) => { limit('mine:' + req.socket.remoteAddress, 30); mine(params.token); const j = get('SELECT * FROM jobs WHERE id=? AND token=?', String(body.job), params.token); must(j, 'Not found', 404); if (body.action === 'cancel') cancel(j, 'customer'); else { must(body.action === 'again', 'Unknown action'); book({ ...j, drop_date: body.drop_date }) } return mine(params.token) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'strings_and_nights', description: 'Tennis strings with fitted price and bench space by night', inputSchema: object({}), run: () => ({ strings: strings().map(({ id: _, ...s }) => s), nights: nights() }) },
    { name: 'racquets_due', description: 'Racquets not yet strung that are due or late', inputSchema: object({}), run: () => all("SELECT ref, racquet, state, ready_date FROM jobs WHERE state IN ('booked','received') AND ready_date<=?", addDays(today(), 1)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stringer Tennis is running: http://localhost:${await build().listen()}`)
