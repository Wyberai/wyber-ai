// Bluebell Laundry House: linen back folded like new. Collection rounds with a
// limited number of stops, every account washed separately, pieces counted in
// and counted back, weekly repeats, and a monthly invoice from what was done.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS prices(item TEXT PRIMARY KEY, pence INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, kind TEXT NOT NULL, round INTEGER NOT NULL, weekly INTEGER NOT NULL, stopped INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bags(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, collect TEXT NOT NULL, back TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'due', counted TEXT, returned TEXT, note TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL DEFAULT 0, invoice TEXT, UNIQUE(account, collect));
CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), ref TEXT NOT NULL, total INTEGER NOT NULL, date TEXT NOT NULL, paid TEXT);
`
export const KINDS = ['Homes', 'Holiday lets', 'Restaurants']
const PRICES = [['Bed linen set', 850], ['Table cloth', 400], ['Napkin', 40], ['Towel', 120], ['Duvet', 1600], ['Uniform', 320], ['Ironing bag', 1800]]
// Van days: 1 is Monday.
export const ROUNDS = { 1: 'Monday round', 3: 'Wednesday round', 5: 'Friday round' }
const STOPS = 8
const weekday = (d) => new Date(d + 'T12:00:00').getDay()
// Two working days after collection.
export const backOn = (collect) => { let d = collect, left = 2; while (left) { d = addDays(d, 1); if (![0, 6].includes(weekday(d))) left-- } return d }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'bluebell-laundry-house', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3372), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { laundry: 'Bluebell Laundry House', currency: 'GBP', phone: '01234 000000', sequence: '200' }); if (!get('SELECT 1 FROM prices LIMIT 1')) for (const p of PRICES) run('INSERT INTO prices VALUES(?,?)', ...p) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['laundry', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const stops = (date) => get('SELECT COUNT(*) n FROM bags WHERE collect=?', date).n
  const dates = (round) => { const out = []; for (let i = 1; out.length < 6 && i < 70; i++) { const d = addDays(today(), i); if (weekday(d) === round && stops(d) < STOPS) out.push(d) } return out }
  const account = (aid) => { const a = get('SELECT * FROM accounts WHERE id=?', String(aid)); must(a, 'Not found', 404); return a }
  const add = (aid, date) => run('INSERT OR IGNORE INTO bags(id,account,collect,back) VALUES(?,?,?,?)', id(), aid, date, backOn(date))
  const join_ = (b) => tx(() => { must(KINDS.includes(b.kind), 'Homes, holiday lets or restaurants'); const round = Number(b.round); must(Object.hasOwn(ROUNDS, round), 'Choose a round'); const date = day(b.date); must(dates(round).includes(date), 'That van is full, choose another date', 409); const token = id() + id(), mail = email(b.email), aid = id(); run('INSERT INTO accounts(id,token,name,email,phone,address,kind,round,weekly) VALUES(?,?,?,?,?,?,?,?,?)', aid, token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.kind, round, b.weekly ? 1 : 0); add(aid, date); notify(mail, `We collect on ${date}`, `Your page: /?linen=${token}`); emit('collection.booked', { date }); return { token } })
  const lines = (o) => { const out = {}; for (const { item, pence } of all('SELECT * FROM prices')) { const n = int(o?.[item] || 0, item, 0, 2000); if (n) out[item] = n } must(Object.keys(out).length, 'Count at least one piece'); return out }
  const move = (bid, b, user) => tx(() => {
    const bag = get('SELECT * FROM bags WHERE id=?', String(bid)); must(bag, 'Not found', 404)
    const a = account(bag.account)
    if (b.what === 'collect') { must(bag.state === 'due', 'Already collected', 409); must(bag.collect <= today(), 'Not collection day yet', 409); const c = lines(b.counts); run("UPDATE bags SET state='washing', counted=? WHERE id=?", JSON.stringify(c), bag.id); notify(a.email, 'Collected', Object.entries(c).map(([k, n]) => `${n} ${k}`).join(', ')) }
    else if (b.what === 'pack') { must(bag.state === 'washing', 'Not in the wash', 409); const inn = JSON.parse(bag.counted), back = {}; for (const k of Object.keys(inn)) back[k] = int(b.counts?.[k] ?? inn[k], k, 0, inn[k]); const short = Object.keys(inn).filter((k) => back[k] < inn[k]); const note = text(b.note, 600); must(!short.length || note, `Explain what is missing: ${short.join(', ')}`, 409); const price = new Map(all('SELECT * FROM prices').map((p) => [p.item, p.pence])); const total = Object.entries(back).reduce((n, [k, q]) => n + q * price.get(k), 0); run("UPDATE bags SET state='packed', returned=?, note=?, total=? WHERE id=?", JSON.stringify(back), note, total, bag.id) }
    else if (b.what === 'deliver') { must(bag.state === 'packed', 'Pack it first', 409); run("UPDATE bags SET state='delivered' WHERE id=?", bag.id); if (a.weekly && !a.stopped) { const next = addDays(bag.collect, 7); add(a.id, next > today() ? next : dates(a.round)[0]) } notify(a.email, 'Delivered', bag.note || 'Folded and back with you.') }
    else { must(b.what === 'miss' && bag.state === 'due', 'Unknown action', 409); run('DELETE FROM bags WHERE id=?', bag.id); const next = dates(a.round).find((d) => d > bag.collect); if (next) add(a.id, next); notify(a.email, 'We missed you', `We will call on ${next}.`) }
    audit(user.name, `${b.what} ${a.address}`)
  })
  const own = (token) => { const a = get('SELECT * FROM accounts WHERE token=?', token); must(a, 'Not found', 404); return a }
  const bagsOf = (a) => all('SELECT id, collect, back, state, counted, returned, note, total, invoice FROM bags WHERE account=? ORDER BY collect DESC LIMIT 12', a.id).map((b) => ({ ...b, counted: b.counted && JSON.parse(b.counted), returned: b.returned && JSON.parse(b.returned) }))
  const theirs = (a) => ({ laundry: setting('laundry'), phone: setting('phone'), currency: setting('currency'), name: a.name, address: a.address, weekly: !!a.weekly, stopped: !!a.stopped, round: ROUNDS[a.round], dates: dates(a.round), bags: bagsOf(a).map(({ id: _, invoice, ...b }) => b), invoices: all('SELECT ref, total, date, paid FROM invoices WHERE account=? ORDER BY rowid DESC', a.id) })

  route('GET', '/api/public/laundry', 'anyone', () => ({ laundry: setting('laundry'), phone: setting('phone'), currency: setting('currency'), kinds: KINDS, prices: all('SELECT * FROM prices'), rounds: Object.entries(ROUNDS).map(([r, label]) => ({ round: Number(r), label, dates: dates(Number(r)) })) }))
  route('POST', '/api/public/accounts', 'anyone', ({ body, req }) => { limit('a:' + req.socket.remoteAddress, 20); return join_(body) })
  route('GET', '/api/public/linen/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/linen/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const a = own(params.token); tx(() => { if (body.what === 'book') { must(dates(a.round).includes(body.date), 'Not available', 409); must(!get('SELECT 1 FROM bags WHERE account=? AND collect=?', a.id, body.date), 'Already booked', 409); add(a.id, body.date) } else { must(body.what === 'stop', 'Unknown action'); run('UPDATE accounts SET stopped=1, weekly=0 WHERE id=?', a.id); run("DELETE FROM bags WHERE account=? AND state='due' AND collect>?", a.id, today()) } }); return theirs(own(params.token)) })
  route('GET', '/api/house', 'staff', () => ({ today: today(), currency: setting('currency'), items: all('SELECT item FROM prices').map((p) => p.item), bags: all("SELECT b.*, a.name, a.address, a.phone, a.kind FROM bags b JOIN accounts a ON a.id=b.account WHERE b.state<>'delivered' ORDER BY b.collect, a.address").map((b) => ({ ...b, counted: b.counted && JSON.parse(b.counted) })), unbilled: all("SELECT a.id, a.name, a.address, SUM(b.total) total, COUNT(*) bags FROM bags b JOIN accounts a ON a.id=b.account WHERE b.state='delivered' AND b.invoice IS NULL GROUP BY a.id"), invoices: all('SELECT i.*, a.name FROM invoices i JOIN accounts a ON a.id=i.account ORDER BY i.paid IS NOT NULL, i.rowid DESC LIMIT 30') }))
  route('POST', '/api/bags/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/invoices', 'staff', ({ body }) => tx(() => { const a = account(body.account); const due = get("SELECT COALESCE(SUM(total),0) n, COUNT(*) c FROM bags WHERE account=? AND state='delivered' AND invoice IS NULL", a.id); must(due.c, 'Nothing to invoice', 409); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const iid = id(); run('INSERT INTO invoices(id,account,ref,total,date) VALUES(?,?,?,?,?)', iid, a.id, `BL-${seq}`, due.n, today()); run("UPDATE bags SET invoice=? WHERE account=? AND state='delivered' AND invoice IS NULL", iid, a.id); notify(a.email, `Invoice BL-${seq}`, `${(due.n / 100).toFixed(2)} ${setting('currency')}`); return { ref: `BL-${seq}` } }))
  route('POST', '/api/invoices/:id/paid', 'staff', ({ params }) => { must(run('UPDATE invoices SET paid=? WHERE id=? AND paid IS NULL', today(), params.id).changes, 'Nothing to record', 409) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'van_dates', description: 'Collection dates with room on each round', inputSchema: object({}), run: () => Object.entries(ROUNDS).map(([r, label]) => ({ round: label, dates: dates(Number(r)) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Bluebell Laundry House is running: http://localhost:${await build().listen()}`)
