// Meterly: sub-metering for a building or estate. Readings checked against past
// use, tiered tariffs, bills that lock their readings, and payments.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tariffs(id TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, standing INTEGER NOT NULL, tiers TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, serial TEXT UNIQUE NOT NULL, place TEXT NOT NULL, holder TEXT NOT NULL, email TEXT NOT NULL, tariff_id TEXT NOT NULL REFERENCES tariffs(id), digits INTEGER NOT NULL DEFAULT 6);
CREATE TABLE IF NOT EXISTS readings(id TEXT PRIMARY KEY, meter_id TEXT NOT NULL REFERENCES meters(id), date TEXT NOT NULL, value INTEGER NOT NULL, used INTEGER NOT NULL, state TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, bill_id TEXT, UNIQUE(meter_id, date));
CREATE TABLE IF NOT EXISTS bills(n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, meter_id TEXT NOT NULL REFERENCES meters(id), from_date TEXT NOT NULL, to_date TEXT NOT NULL, used INTEGER NOT NULL, standing INTEGER NOT NULL, lines TEXT NOT NULL, total INTEGER NOT NULL, due TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0);
`
// tiers: [[upToUnits | null, price in hundredths of a cent], ...]
export function charge(used, tiers) {
  let left = used, floor = 0
  const lines = []
  for (const [upTo, price] of tiers) {
    const size = upTo == null ? left : Math.min(left, upTo - floor)
    if (size > 0) lines.push({ units: size, price, amount: Math.round(size * price / 100) })
    left -= size; floor = upTo ?? floor
    if (left <= 0) break
  }
  return lines
}

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'meterly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3021), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { operator: 'Foundry Yard Estates', currency: 'USD', terms: '14' })
      if (process.env.SAMPLE !== 'off') {
        run("INSERT OR IGNORE INTO tariffs VALUES('t1','Electricity','kWh',1200,?)", JSON.stringify([[200, 1800], [null, 2600]]))
        run("INSERT OR IGNORE INTO tariffs VALUES('t2','Water','m3',600,?)", JSON.stringify([[null, 24000]]))
      }
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['operator', 'currency', 'terms'] })
  const today = () => isoDay(now())

  const tariffs = () => all('SELECT * FROM tariffs ORDER BY name').map((t) => ({ ...t, tiers: JSON.parse(t.tiers) }))
  const meter = (mid) => { const m = get('SELECT m.*, t.name tariff, t.unit FROM meters m JOIN tariffs t ON t.id=m.tariff_id WHERE m.id=?', String(mid)); must(m, 'Meter not found', 404); return m }
  const last = (mid, before) => get("SELECT * FROM readings WHERE meter_id=? AND state<>'rejected' AND date<? ORDER BY date DESC LIMIT 1", mid, before ?? '9999')
  const daily = (mid) => {
    const r = all("SELECT date, used FROM readings WHERE meter_id=? AND state='ok' ORDER BY date DESC LIMIT 7", mid)
    if (r.length < 3) return null
    const days = (new Date(r[0].date) - new Date(r.at(-1).date)) / 864e5
    return r.slice(0, -1).reduce((n, x) => n + x.used, 0) / days
  }
  // Anything far from the usual is held for a person to look at before it can be billed.
  function read(mid, body, who, fromHolder) {
    const m = meter(mid)
    const date = body.date && !fromHolder ? day(body.date) : today()
    must(date <= today(), 'A reading cannot be in the future')
    const value = int(body.value, 'Reading', 0, 10 ** m.digits - 1)
    const prev = last(m.id)
    must(!prev || date > prev.date, `There is already a reading on or after ${date}`, 409)
    let used = prev ? value - prev.value : 0, note = ''
    if (used < 0) {
      // A small wrap past the top of the dial is normal; anything else is a misread.
      const wrapped = used + 10 ** m.digits
      if (prev.value > 10 ** m.digits * 0.9 && value < 10 ** m.digits * 0.1) { used = wrapped; note = 'dial went round' }
      else must(false, `That is lower than the last reading (${prev.value}). Please check the meter.`, 409)
    }
    const usual = daily(m.id)
    let state = 'ok'
    if (prev && usual) {
      const rate = used / Math.max(1, (new Date(date) - new Date(prev.date)) / 864e5)
      if (rate > usual * 2.5 || rate < usual * 0.2) { state = 'check'; note = rate > usual ? 'much higher than usual' : 'much lower than usual' }
    }
    run('INSERT INTO readings(id,meter_id,date,value,used,state,note,who) VALUES(?,?,?,?,?,?,?,?)', id(), m.id, date, value, used, state, note, who)
    if (state === 'check') emit('reading.unusual', { serial: m.serial, used })
    return { used, state, note }
  }
  const review = (rid, ok, user) => {
    const r = get("SELECT * FROM readings WHERE id=? AND state='check'", rid)
    must(r, 'Nothing to check', 404)
    must(ok || last(r.meter_id).id === r.id, 'A later reading depends on this one', 409)
    run('UPDATE readings SET state=? WHERE id=?', ok ? 'ok' : 'rejected', r.id)
    audit(user.name, `${ok ? 'accepted' : 'rejected'} reading ${r.value}`)
  }

  // One bill per meter for everything read and not yet billed.
  const raise = (user) => tx(() => {
    let count = 0, total = 0, held = 0
    for (const { id: mid } of all('SELECT id FROM meters')) {
      if (get("SELECT 1 FROM readings WHERE meter_id=? AND state='check'", mid)) { held++; continue }
      const m = meter(mid)
      const open = all("SELECT * FROM readings WHERE meter_id=? AND state='ok' AND bill_id IS NULL ORDER BY date", mid)
      const used = open.reduce((n, r) => n + r.used, 0)
      if (!used) continue
      const t = tariffs().find((x) => x.id === m.tariff_id)
      const before = get('SELECT to_date FROM bills WHERE meter_id=? ORDER BY n DESC', mid)
      const from = before?.to_date ?? open[0].date
      const lines = charge(used, t.tiers)
      const sum = t.standing + lines.reduce((n, l) => n + l.amount, 0)
      const bid = id(), due = addDays(today(), Number(setting('terms')))
      run('INSERT INTO bills(id,meter_id,from_date,to_date,used,standing,lines,total,due) VALUES(?,?,?,?,?,?,?,?,?)', bid, mid, from, open.at(-1).date, used, t.standing, JSON.stringify(lines), sum, due)
      for (const r of open) run('UPDATE readings SET bill_id=? WHERE id=?', bid, r.id)
      notify(m.email, `${setting('operator')}: your ${t.name.toLowerCase()} bill`, `Due ${due}. See it at /?meter=${m.token}`)
      count++; total += sum
    }
    must(count, held ? `${held} meter(s) have readings to check first` : 'Nothing new to bill', 409)
    audit(user.name, `raised ${count} bills`)
    return { count, total, held }
  })
  const billsFor = (where = '', ...args) => all(`SELECT b.n, b.id, b.from_date fromDate, b.to_date toDate, b.used, b.standing, b.lines, b.total, b.due, b.paid, m.serial, m.place, m.holder, t.unit FROM bills b JOIN meters m ON m.id=b.meter_id JOIN tariffs t ON t.id=m.tariff_id ${where} ORDER BY b.n DESC LIMIT 500`, ...args).map((b) => ({ ...b, lines: JSON.parse(b.lines), owed: b.total - b.paid, late: b.total > b.paid && b.due < today() }))
  const pay = (n, amount, user) => tx(() => { const b = get('SELECT * FROM bills WHERE n=?', Number(n)); must(b, 'Bill not found', 404); const a = int(amount, 'Amount', 1, 1e11); must(a <= b.total - b.paid, 'That is more than is owed'); run('UPDATE bills SET paid=paid+? WHERE n=?', a, b.n); audit(user.name, `payment on bill ${b.n}`); if (a === b.total - b.paid) emit('bill.paid', { number: b.n }) })
  const meters = () => all('SELECT id FROM meters').map((x) => { const m = meter(x.id), r = last(m.id); return { id: m.id, serial: m.serial, place: m.place, holder: m.holder, email: m.email, tariff: m.tariff, unit: m.unit, token: m.token, lastValue: r?.value ?? null, lastDate: r?.date ?? null, owed: get('SELECT COALESCE(SUM(total-paid),0) n FROM bills WHERE meter_id=?', m.id).n } }).sort((a, b) => a.place.localeCompare(b.place))

  route('GET', '/api/meters', 'staff', meters)
  route('POST', '/api/meters', 'owner', ({ body }) => {
    must(get('SELECT 1 FROM tariffs WHERE id=?', String(body.tariffId)), 'Choose a tariff')
    const serial = str(body.serial, 'Serial', 40)
    must(!get('SELECT 1 FROM meters WHERE serial=?', serial), 'That serial is already registered', 409)
    const mid = id()
    run('INSERT INTO meters VALUES(?,?,?,?,?,?,?,?)', mid, id() + id(), serial, str(body.place, 'Place', 120), str(body.holder, 'Account holder', 120), email(body.email), body.tariffId, int(body.digits ?? 6, 'Dial digits', 4, 9))
    return { id: mid }
  })
  route('POST', '/api/meters/:id/readings', 'staff', ({ params, body, user }) => tx(() => read(params.id, body, user.name, false)))
  route('GET', '/api/checks', 'staff', () => all("SELECT r.id, r.date, r.value, r.used, r.note, r.who, m.serial, m.place FROM readings r JOIN meters m ON m.id=r.meter_id WHERE r.state='check' ORDER BY r.date"))
  route('POST', '/api/readings/:id/check', 'owner', ({ params, body, user }) => review(params.id, body.ok === true, user))
  route('GET', '/api/tariffs', 'staff', tariffs)
  route('POST', '/api/tariffs', 'owner', ({ body }) => {
    const tiers = (Array.isArray(body.tiers) ? body.tiers : []).map(([upTo, price]) => [upTo == null ? null : int(upTo, 'Band limit', 1, 1e9), int(price, 'Price', 0, 1e9)])
    must(tiers.length >= 1 && tiers.length <= 6 && tiers.at(-1)[0] === null && tiers.slice(0, -1).every((t, i, a) => t[0] !== null && (i === 0 || t[0] > a[i - 1][0])), 'Bands must rise, and the last has no limit')
    run('INSERT INTO tariffs VALUES(?,?,?,?,?)', id(), str(body.name, 'Name', 60), str(body.unit, 'Unit', 10), int(body.standing, 'Standing charge', 0, 1e9), JSON.stringify(tiers))
  })
  route('GET', '/api/bills', 'staff', () => billsFor())
  route('POST', '/api/bills', 'owner', ({ user }) => raise(user))
  route('POST', '/api/bills/:n/payments', 'owner', ({ params, body, user }) => pay(params.n, body.amount, user))
  route('GET', '/api/public/meter/:token', 'anyone', ({ params }) => portal(params.token))
  route('POST', '/api/public/meter/:token', 'anyone', ({ params, body, req }) => tx(() => { app.limit('read:' + req.socket.remoteAddress, 10); const m = get('SELECT id FROM meters WHERE token=?', params.token); must(m, 'That link does not match a meter', 404); read(m.id, body, 'account holder', true); return portal(params.token) }))
  function portal(token) {
    const x = get('SELECT id FROM meters WHERE token=?', token)
    must(x, 'That link does not match a meter', 404)
    const m = meter(x.id)
    return { operator: setting('operator'), currency: setting('currency'), place: m.place, serial: m.serial, holder: m.holder, unit: m.unit, readings: all("SELECT date, value, used, state FROM readings WHERE meter_id=? AND state<>'rejected' ORDER BY date DESC LIMIT 24", m.id), bills: billsFor('WHERE b.meter_id=?', m.id).map(({ id: _, ...b }) => b) }
  }

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'meters', description: 'Meters with last reading and amount owed in cents', inputSchema: object({}), run: () => meters().map(({ token, ...m }) => m) },
    { name: 'add_reading', description: 'Record a reading for a meter', inputSchema: object({ meterId: s, value: { type: 'integer' }, date: s }, ['meterId', 'value']), run: (a, _, user) => tx(() => read(a.meterId, a, user.name, false)) },
    { name: 'unpaid_bills', description: 'Bills with money still owed', inputSchema: object({}), run: () => billsFor('WHERE b.total>b.paid') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Meterly is running: http://localhost:${await build().listen()}`)
