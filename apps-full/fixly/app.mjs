// Fixly: a small handyman firm. Requests come in with a description, get a
// written quote the customer accepts, go into a tradesperson's diary without
// clashes, and end with time, parts and an invoice.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS hands(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, trades TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, trade TEXT NOT NULL, what TEXT NOT NULL, asked TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'new', quote INTEGER, quote_note TEXT NOT NULL DEFAULT '', quote_until TEXT, hand TEXT, date TEXT, half TEXT, hours REAL, parts INTEGER NOT NULL DEFAULT 0, work_note TEXT NOT NULL DEFAULT '', total INTEGER, paid TEXT);
`
export const HALVES = ['morning', 'afternoon']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fixly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3112), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { firm: 'Fixly', currency: 'USD', quoteDays: '14', trades: 'plumbing, electrics, carpentry, painting, odd jobs' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM hands').length) for (const [n, t] of [['Sam', 'plumbing, odd jobs'], ['Devi', 'electrics'], ['Marek', 'carpentry, painting, odd jobs']]) run('INSERT INTO hands VALUES(?,?,?)', id(), n, t)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'quoteDays', 'trades'] })
  const today = () => isoDay(now())
  const trades = () => setting('trades').split(',').map((t) => t.trim()).filter(Boolean)

  const job = (j) => { const x = get('SELECT * FROM jobs WHERE id=?', String(j)); must(x, 'Job not found', 404); return x }
  const stale = (j) => j.state === 'quoted' && j.quote_until < today()
  const shape = (j) => ({ ...j, token: undefined, expired: stale(j), handName: j.hand ? get('SELECT name FROM hands WHERE id=?', j.hand)?.name : null })
  const request = (b) => tx(() => { must(trades().includes(b.trade), 'Choose the kind of work'); const to = email(b.email); must(get("SELECT COUNT(*) n FROM jobs WHERE email=? AND state='new'", to).n < 3, 'We already have your requests: we will be in touch', 409); const token = id() + id(), ref = 'J' + String(get('SELECT COUNT(*) n FROM jobs').n + 401); run('INSERT INTO jobs(id,token,ref,name,email,phone,address,trade,what,asked) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, ref, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.trade, str(b.what, 'What needs doing', 1000), today()); notify(to, `We have your request ${ref}`, `/?job=${token}`); emit('job.requested', { ref, trade: b.trade }); return { token, ref } })
  const quote = (jid, b, user) => { const j = job(jid); must(['new', 'quoted', 'declined'].includes(j.state), 'Already agreed', 409); const amount = int(b.amount, 'Quote', 1, 1e8); const until = addDays(today(), Number(setting('quoteDays'))); run("UPDATE jobs SET state='quoted', quote=?, quote_note=?, quote_until=? WHERE id=?", amount, str(b.note, 'What the price covers', 500), until, j.id); notify(j.email, `Your quote for ${j.ref}`, `Valid until ${until}\n/?job=${j.token}`); audit(user.name, `quoted ${j.ref}`) }
  // One job per person per half day, and only work they do.
  const assign = (jid, b, user) => tx(() => { const j = job(jid); must(['accepted', 'booked'].includes(j.state), 'The quote is not accepted yet', 409); const who = get('SELECT * FROM hands WHERE id=?', String(b.hand)); must(who, 'Choose who', 400); must(who.trades.split(',').map((t) => t.trim()).includes(j.trade), `${who.name} does not do ${j.trade}`, 409); const date = day(b.date); must(date >= today(), 'That day has gone'); must(HALVES.includes(b.half), 'Morning or afternoon'); must(!get("SELECT 1 FROM jobs WHERE hand=? AND date=? AND half=? AND state IN ('booked','done') AND id<>?", who.id, date, b.half, j.id), `${who.name} is busy that ${b.half}`, 409); run("UPDATE jobs SET state='booked', hand=?, date=?, half=? WHERE id=?", who.id, date, b.half, j.id); notify(j.email, `${who.name} will come ${date}, ${b.half}`, `/?job=${j.token}`); audit(user.name, `booked ${j.ref}`) })
  // The invoice is the agreed quote plus parts; hours are recorded to check the quote.
  const done = (jid, b, user) => { const j = job(jid); must(j.state === 'booked', 'Not booked', 409); must(j.date <= today(), 'That visit is still to come', 409); const hours = Number(b.hours); must(hours > 0 && hours <= 24, 'Hours worked'); const parts = int(b.parts ?? 0, 'Parts', 0, 1e8); run("UPDATE jobs SET state='done', hours=?, parts=?, work_note=?, total=? WHERE id=?", hours, parts, text(b.note, 500), j.quote + parts, j.id); notify(j.email, `Invoice for ${j.ref}`, `/?job=${j.token}`); audit(user.name, `finished ${j.ref}`) }
  const jobs = () => all("SELECT * FROM jobs WHERE state<>'cancelled' AND (state<>'done' OR paid IS NULL OR date>=?) ORDER BY asked DESC, ref DESC", addDays(today(), -30)).map(shape)
  const numbers = () => { const from = addDays(today(), -90); const quoted = get('SELECT COUNT(*) n FROM jobs WHERE quote IS NOT NULL AND asked>=?', from).n; const won = get("SELECT COUNT(*) n FROM jobs WHERE state IN ('accepted','booked','done') AND asked>=?", from).n; return { quoted, won, owed: get("SELECT COALESCE(SUM(total),0) n FROM jobs WHERE state='done' AND paid IS NULL").n, hands: all("SELECT h.name, COUNT(*) jobs, SUM(j.hours) hours, SUM(j.quote) labour FROM jobs j JOIN hands h ON h.id=j.hand WHERE j.state='done' AND j.date>=? GROUP BY h.name", from) } }

  route('GET', '/api/jobs', 'staff', () => ({ today: today(), currency: setting('currency'), trades: trades(), hands: all('SELECT * FROM hands ORDER BY name'), jobs: jobs() }))
  route('GET', '/api/numbers', 'owner', () => numbers())
  route('POST', '/api/jobs/:id/quote', 'staff', ({ params, body, user }) => quote(params.id, body, user))
  route('POST', '/api/jobs/:id/book', 'staff', ({ params, body, user }) => assign(params.id, body, user))
  route('POST', '/api/jobs/:id/done', 'staff', ({ params, body, user }) => done(params.id, body, user))
  route('POST', '/api/jobs/:id/paid', 'owner', ({ params, user }) => { const r = run("UPDATE jobs SET paid=? WHERE id=? AND state='done' AND paid IS NULL", today(), params.id); must(r.changes, 'Nothing to pay', 409); audit(user.name, 'payment received') })
  route('POST', '/api/jobs/:id/cancel', 'staff', ({ params, user }) => { const j = job(params.id); must(j.state !== 'done', 'It is already done', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id); notify(j.email, `${j.ref} cancelled`, 'Get in touch if this is a mistake.'); audit(user.name, `cancelled ${j.ref}`) })
  route('POST', '/api/hands', 'owner', ({ body }) => run('INSERT INTO hands VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET trades=excluded.trades', id(), str(body.name, 'Name', 60), str(body.trades, 'Trades', 200).toLowerCase()))

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), trades: trades() }))
  route('POST', '/api/public/request', 'anyone', ({ body, req }) => { limit('ask:' + req.socket.remoteAddress, 8); return request(body) })
  const byToken = (t) => { const j = get('SELECT * FROM jobs WHERE token=?', t); must(j, 'Job not found', 404); return j }
  const view = (j) => ({ firm: setting('firm'), currency: setting('currency'), ref: j.ref, what: j.what, state: j.state, quote: j.quote, note: j.quote_note, until: j.quote_until, expired: stale(j), date: j.date, half: j.half, who: j.hand ? get('SELECT name FROM hands WHERE id=?', j.hand)?.name : null, parts: j.parts, total: j.total, paid: !!j.paid })
  route('GET', '/api/public/job/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('job:' + req.socket.remoteAddress, 20); const j = byToken(params.token); must(j.state === 'quoted', 'There is no quote waiting', 409); must(!stale(j), 'That quote has run out: ask us for a new one', 409); run('UPDATE jobs SET state=? WHERE id=?', body.accept ? 'accepted' : 'declined', j.id); emit('quote.answered', { ref: j.ref, accepted: !!body.accept }); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_jobs', description: 'Jobs not yet finished, with state and who is booked', inputSchema: object({}), run: () => jobs().filter((j) => j.state !== 'done').map((j) => ({ ref: j.ref, trade: j.trade, what: j.what, state: j.state, date: j.date, half: j.half, who: j.handName })) },
    { name: 'business_numbers', description: 'Quotes won, money owed and hours per person over 90 days', inputSchema: object({}), run: () => numbers() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fixly is running: http://localhost:${await build().listen()}`)
