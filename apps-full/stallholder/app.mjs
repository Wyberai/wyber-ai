// Stallholder: a market. Pitches on a map for each market date, applications
// with insurance and category limits, fees, and an attendance register.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pitches(id TEXT PRIMARY KEY, label TEXT UNIQUE NOT NULL, row INTEGER NOT NULL, col INTEGER NOT NULL, fee INTEGER NOT NULL, power INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS markets(id TEXT PRIMARY KEY, date TEXT UNIQUE NOT NULL, note TEXT NOT NULL DEFAULT '', cancelled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS traders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, sells TEXT NOT NULL, category TEXT NOT NULL, power INTEGER NOT NULL DEFAULT 0, insured_to TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, market_id TEXT NOT NULL REFERENCES markets(id), trader_id TEXT NOT NULL REFERENCES traders(id), pitch_id TEXT REFERENCES pitches(id), state TEXT NOT NULL DEFAULT 'requested', fee INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, attended INTEGER, UNIQUE(market_id, trader_id));
CREATE UNIQUE INDEX IF NOT EXISTS one_per_pitch ON bookings(market_id, pitch_id) WHERE pitch_id IS NOT NULL;
`
export const CATEGORIES = ['food', 'drink', 'craft', 'produce', 'vintage']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stallholder', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3034), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { market: 'Saturday Yard Market', currency: 'USD', limit: '4' })
      if (process.env.SAMPLE === 'off') return
      for (let r = 1; r <= 3; r++) for (let c = 1; c <= 6; c++) run('INSERT OR IGNORE INTO pitches VALUES(?,?,?,?,?,?)', `p${r}${c}`, 'ABC'[r - 1] + c, r, c, r === 1 ? 4500 : 3000, c <= 2 ? 1 : 0)
      const d = new Date()
      for (let i = 0; i < 4; i++) run('INSERT OR IGNORE INTO markets(id,date) VALUES(?,?)', 'm' + (i + 1), addDays(isoDay(d), ((6 - d.getDay() + 7) % 7 || 7) + i * 7))
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['market', 'currency', 'limit'] })
  const today = () => isoDay(now())

  const market = (mid) => { const m = get('SELECT * FROM markets WHERE id=?', String(mid)); must(m, 'Market not found', 404); return m }
  const trader = (tid) => { const t = get('SELECT * FROM traders WHERE id=?', String(tid)); must(t, 'Trader not found', 404); return t }
  const booking = (bid) => { const b = get('SELECT * FROM bookings WHERE id=?', String(bid)); must(b, 'Booking not found', 404); return b }
  const layout = (mid) => ({ ...market(mid),
    pitches: all('SELECT p.*, b.id bookingId, b.paid, b.fee booked, b.attended, t.name trader, t.category FROM pitches p LEFT JOIN bookings b ON b.pitch_id=p.id AND b.market_id=? LEFT JOIN traders t ON t.id=b.trader_id ORDER BY p.row, p.col', mid),
    requests: all("SELECT b.id, t.name, t.category, t.sells, t.power, t.insured_to FROM bookings b JOIN traders t ON t.id=b.trader_id WHERE b.market_id=? AND b.state='requested' ORDER BY b.rowid", mid) })

  function apply(body) {
    const to = email(body.email)
    must(!get('SELECT 1 FROM traders WHERE email=?', to), 'That address is already registered', 409)
    must(CATEGORIES.includes(body.category), 'Choose a category')
    const insured = day(body.insuredTo)
    must(insured > today(), 'Your insurance must still be in date')
    const token = id() + id()
    run('INSERT INTO traders(id,token,name,email,sells,category,power,insured_to) VALUES(?,?,?,?,?,?,?,?)', id(), token, str(body.name, 'Stall name', 100), to, str(body.sells, 'What you sell', 300), body.category, body.power && body.power !== 'false' ? 1 : 0, insured)
    notify(to, `Application received by ${setting('market')}`, `Your page: /?trader=${token}`)
    emit('trader.applied', { category: body.category })
  }
  function request(mid, tid) {
    const m = market(mid), t = trader(tid)
    must(t.approved, 'The application has not been approved yet', 409)
    must(!m.cancelled && m.date > today(), 'That market is closed', 409)
    must(t.insured_to >= m.date, `Insurance runs out ${t.insured_to}, before the market`, 409)
    must(!get('SELECT 1 FROM bookings WHERE market_id=? AND trader_id=?', m.id, t.id), 'Already on the list for that date', 409)
    run('INSERT INTO bookings(id,market_id,trader_id) VALUES(?,?,?)', id(), m.id, t.id)
  }
  // A pitch goes to one trader, power to those who need it, and no category crowds the market.
  const allocate = (bid, pid, user) => tx(() => {
    const b = booking(bid), t = trader(b.trader_id), m = market(b.market_id)
    must(!m.cancelled, 'That market is cancelled', 409)
    if (!pid) { must(!b.paid, 'Refund the fee first', 409); return void run("UPDATE bookings SET pitch_id=NULL, state='requested', fee=0 WHERE id=?", b.id) }
    const p = get('SELECT * FROM pitches WHERE id=?', String(pid))
    must(p, 'Pitch not found', 404)
    must(!get('SELECT 1 FROM bookings WHERE market_id=? AND pitch_id=? AND id<>?', m.id, p.id, b.id), `${p.label} is taken`, 409)
    must(!t.power || p.power, `${t.name} needs power; ${p.label} has none`, 409)
    const same = get('SELECT COUNT(*) n FROM bookings x JOIN traders y ON y.id=x.trader_id WHERE x.market_id=? AND x.pitch_id IS NOT NULL AND y.category=? AND x.id<>?', m.id, t.category, b.id).n
    must(same < Number(setting('limit')), `There are already ${same} ${t.category} stalls that day`, 409)
    run("UPDATE bookings SET pitch_id=?, state='allocated', fee=? WHERE id=?", p.id, b.paid || p.fee, b.id)
    notify(t.email, `Pitch ${p.label} on ${m.date}`, `Fee ${(p.fee / 100).toFixed(2)}. Your page: /?trader=${t.token}`)
    audit(user.name, `${t.name} to ${p.label} on ${m.date}`)
  })
  const pay = (bid, user) => tx(() => { const b = booking(bid); must(b.state === 'allocated' && !b.paid, 'Nothing to pay', 409); run('UPDATE bookings SET paid=fee WHERE id=?', b.id); audit(user.name, 'pitch fee received') })
  // Cancelling a date frees every pitch and shows what must be refunded.
  const cancelMarket = (mid, user) => tx(() => {
    const m = market(mid)
    must(!m.cancelled, 'Already cancelled', 409)
    run('UPDATE markets SET cancelled=1 WHERE id=?', m.id)
    for (const b of all('SELECT b.*, t.email FROM bookings b JOIN traders t ON t.id=b.trader_id WHERE market_id=?', m.id)) notify(b.email, `${setting('market')} on ${m.date} is cancelled`, b.paid ? 'Your fee will be refunded.' : 'No fee is due.')
    audit(user.name, `cancelled ${m.date}`)
    emit('market.cancelled', { date: m.date })
    return { refunds: get('SELECT COALESCE(SUM(paid),0) n FROM bookings WHERE market_id=?', m.id).n }
  })
  const traders = () => all('SELECT t.id, t.name, t.email, t.sells, t.category, t.power, t.insured_to, t.approved, (SELECT COUNT(*) FROM bookings b WHERE b.trader_id=t.id AND b.attended=1) attended, (SELECT COUNT(*) FROM bookings b WHERE b.trader_id=t.id AND b.attended=0) missed FROM traders t ORDER BY t.approved, t.name').map((t) => ({ ...t, insured: t.insured_to >= today() }))
  const markets = () => all("SELECT m.*, (SELECT COUNT(*) FROM bookings b WHERE b.market_id=m.id AND b.state='allocated') allocated, (SELECT COUNT(*) FROM bookings b WHERE b.market_id=m.id AND b.state='requested') waiting, (SELECT COALESCE(SUM(paid),0) FROM bookings b WHERE b.market_id=m.id) paid FROM markets m ORDER BY date")

  route('GET', '/api/markets', 'staff', markets)
  route('POST', '/api/markets', 'owner', ({ body }) => { const date = day(body.date); must(date > today(), 'Choose a future date'); must(!get('SELECT 1 FROM markets WHERE date=?', date), 'There is already a market that day', 409); run('INSERT INTO markets(id,date,note) VALUES(?,?,?)', id(), date, text(body.note, 200)) })
  route('GET', '/api/markets/:id', 'staff', ({ params }) => layout(params.id))
  route('POST', '/api/markets/:id/cancel', 'owner', ({ params, user }) => cancelMarket(params.id, user))
  route('POST', '/api/markets/:id/request', 'staff', ({ params, body }) => request(params.id, body.traderId))
  route('POST', '/api/bookings/:id/allocate', 'staff', ({ params, body, user }) => allocate(params.id, body.pitchId, user))
  route('POST', '/api/bookings/:id/pay', 'owner', ({ params, user }) => pay(params.id, user))
  route('POST', '/api/bookings/:id/attended', 'staff', ({ params, body }) => { const b = booking(params.id); must(b.state === 'allocated' && market(b.market_id).date <= today(), 'Attendance is taken on the day', 409); run('UPDATE bookings SET attended=? WHERE id=?', body.here ? 1 : 0, b.id) })
  route('GET', '/api/traders', 'staff', traders)
  route('POST', '/api/traders/:id/approve', 'owner', ({ params, user }) => { const t = trader(params.id); must(t.insured_to >= today(), 'Their insurance has run out', 409); run('UPDATE traders SET approved=1 WHERE id=?', t.id); notify(t.email, `You can trade at ${setting('market')}`, `Ask for dates: /?trader=${t.token}`); audit(user.name, `approved ${t.name}`) })
  route('POST', '/api/public/apply', 'anyone', ({ body, req }) => { limit('apply:' + req.socket.remoteAddress, 6); apply(body); return { ok: true } })
  route('GET', '/api/public/info', 'anyone', () => ({ market: setting('market'), categories: CATEGORIES }))
  const byToken = (tok) => { const t = get('SELECT * FROM traders WHERE token=?', tok); must(t, 'That link does not work', 404); return t }
  const page = (t) => ({ market: setting('market'), currency: setting('currency'), name: t.name, approved: !!t.approved, insuredTo: t.insured_to,
    dates: all('SELECT m.id, m.date, m.cancelled, b.state, b.fee, b.paid, p.label FROM markets m LEFT JOIN bookings b ON b.market_id=m.id AND b.trader_id=? LEFT JOIN pitches p ON p.id=b.pitch_id WHERE m.date>=? ORDER BY m.date', t.id, today()) })
  route('GET', '/api/public/trader/:token', 'anyone', ({ params }) => page(byToken(params.token)))
  route('POST', '/api/public/trader/:token', 'anyone', ({ params, body, req }) => { limit('dates:' + req.socket.remoteAddress, 30); const t = byToken(params.token); if (body.insuredTo) { const d = day(body.insuredTo); must(d > today(), 'That date has passed'); run('UPDATE traders SET insured_to=? WHERE id=?', d, t.id) } else request(body.marketId, t.id); return page(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'markets', description: 'Market dates with pitches allocated and requests waiting', inputSchema: object({}), run: () => markets() },
    { name: 'market_layout', description: 'Pitches and requests for one date', inputSchema: object({ marketId: s }, ['marketId']), run: (a) => layout(a.marketId) },
    { name: 'traders', description: 'Traders with insurance and attendance', inputSchema: object({}), run: () => traders() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stallholder is running: http://localhost:${await build().listen()}`)
