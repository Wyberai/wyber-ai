// Cabcard: fares and tips at day's end. Start a shift, log each fare as it
// happens with how it was paid, mark disputed ones, add fuel and fees, then
// cash up: what should be in the pouch, and what you really earned per hour.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER, float_ INTEGER NOT NULL, counted INTEGER, miles REAL);
CREATE TABLE IF NOT EXISTS fares(id TEXT PRIMARY KEY, shift TEXT NOT NULL REFERENCES shifts(id), at INTEGER NOT NULL, fare INTEGER NOT NULL, tip INTEGER NOT NULL, how TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', dispute TEXT NOT NULL DEFAULT '', logged INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS costs(shift TEXT NOT NULL, what TEXT NOT NULL, cents INTEGER NOT NULL, cash INTEGER NOT NULL);
`
const HOW = ['cash', 'card', 'account']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cabcard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3235), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Cabcard', currency: 'USD', cardFeePercent: '2' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['firm', 'currency', 'cardFeePercent'] })
  const today = () => isoDay(now())
  const current = (pid) => get('SELECT * FROM shifts WHERE person=? AND ended IS NULL', pid)
  const view = (s) => { const fares = all('SELECT * FROM fares WHERE shift=? ORDER BY at DESC, rowid DESC', s.id).map((f) => ({ ...f, stage: f.dispute ? 'disputed' : f.logged ? 'logged' : 'running' })); const costs = all('SELECT * FROM costs WHERE shift=?', s.id); const good = fares.filter((f) => !f.dispute); const by = Object.fromEntries(HOW.map((k) => [k, good.filter((f) => f.how === k).reduce((t, f) => t + f.fare + f.tip, 0)])); const gross = good.reduce((t, f) => t + f.fare + f.tip, 0); const fees = Math.round((by.card * Number(setting('cardFeePercent'))) / 100); const spent = costs.reduce((t, c) => t + c.cents, 0); const hours = Math.max(1 / 12, ((s.ended ?? now().getTime()) - s.started) / 3600000); const cash = s.float_ + by.cash - costs.filter((c) => c.cash).reduce((t, c) => t + c.cents, 0); return { ...s, fares, costs, by, gross, tips: good.reduce((t, f) => t + f.tip, 0), fees, spent, net: gross - fees - spent, hourly: Math.round((gross - fees - spent) / hours), expected: cash, over: s.counted == null ? null : s.counted - cash, disputed: fares.filter((f) => f.dispute).reduce((t, f) => t + f.fare + f.tip, 0) } }
  const mine = (pid) => { const s = current(pid); must(s, 'Start a shift first', 409); return s }
  const start = (pid, b) => tx(() => { must(!current(pid), 'A shift is already running', 409); run('INSERT INTO shifts(id,person,date,started,float_) VALUES(?,?,?,?,?)', id(), pid, today(), now().getTime(), int(b.float || 0, 'Float', 0, 1e7)) })
  const addFare = (pid, b) => { const s = mine(pid); must(HOW.includes(b.how), 'Cash, card or account'); run('INSERT INTO fares(id,shift,at,fare,tip,how,note) VALUES(?,?,?,?,?,?,?)', id(), s.id, now().getTime(), int(b.fare, 'Fare', 1, 1e7), int(b.tip || 0, 'Tip', 0, 1e7), b.how, text(b.note, 100)) }
  const fareOf = (pid, fid) => { const f = get('SELECT f.* FROM fares f JOIN shifts s ON s.id=f.shift WHERE f.id=? AND s.person=?', String(fid), pid); must(f, 'Fare not found', 404); return f }
  // Cashing up fixes the figures; fares can no longer be changed after it.
  const end = (pid, b) => tx(() => { const s = mine(pid); const counted = int(b.counted, 'Cash counted', 0, 1e8), miles = b.miles ? Number(b.miles) : null; must(miles === null || (miles >= 0 && miles < 2000), 'Check the miles'); run('UPDATE shifts SET ended=?, counted=?, miles=? WHERE id=?', now().getTime(), counted, miles, s.id); run('UPDATE fares SET logged=1 WHERE shift=?', s.id); const v = view(get('SELECT * FROM shifts WHERE id=?', s.id)); emit('shift.closed', { date: s.date, net: v.net }); return { over: v.over } })
  const past = (pid, from) => all('SELECT * FROM shifts WHERE person=? AND ended IS NOT NULL AND date>=? ORDER BY started DESC', pid, from).map(view)

  route('GET', '/api/cab', 'staff', ({ user }) => { const s = current(user.id); const month = past(user.id, addDays(today(), -29)); return { currency: setting('currency'), shift: s ? view(s) : null, past: month.slice(0, 20), month: { net: month.reduce((t, x) => t + x.net, 0), tips: month.reduce((t, x) => t + x.tips, 0), shifts: month.length } } })
  route('POST', '/api/shifts', 'staff', ({ user, body }) => start(user.id, body))
  route('POST', '/api/fares', 'staff', ({ user, body }) => addFare(user.id, body))
  route('POST', '/api/fares/:id/dispute', 'staff', ({ user, params, body }) => { const f = fareOf(user.id, params.id); must(!f.logged, 'That shift is cashed up', 409); run('UPDATE fares SET dispute=? WHERE id=?', body.clear ? '' : str(body.why, 'What is disputed', 100), f.id) })
  route('DELETE', '/api/fares/:id', 'staff', ({ user, params }) => { const f = fareOf(user.id, params.id); must(!f.logged, 'That shift is cashed up', 409); run('DELETE FROM fares WHERE id=?', f.id); audit(user.name, 'deleted a fare') })
  route('POST', '/api/costs', 'staff', ({ user, body }) => { run('INSERT INTO costs VALUES(?,?,?,?)', mine(user.id).id, str(body.what, 'What', 40), int(body.cents, 'Amount', 1, 1e7), body.cash ? 1 : 0) })
  route('POST', '/api/cashup', 'staff', ({ user, body }) => end(user.id, body))
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'cash', 'card', 'account', 'tips', 'card fees', 'costs', 'net', 'over or short', 'miles'], ...past(user.id, '0000').reverse().map((s) => [s.date, ...[s.by.cash, s.by.card, s.by.account, s.tips, s.fees, s.spent, s.net, s.over].map((c) => (c / 100).toFixed(2)), s.miles ?? ''])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'shift_so_far', description: 'Takings in the account owner’s running shift', inputSchema: object({}), run: () => { const s = current(owner()); if (!s) return { running: false }; const v = view(s); return { running: true, fares: v.fares.length, gross: v.gross / 100, tips: v.tips / 100, cash_expected: v.expected / 100 } } },
    { name: 'month_earnings', description: 'Net earnings by shift over the last 30 days for the account owner', inputSchema: object({}), run: () => past(owner(), addDays(today(), -29)).map((s) => ({ date: s.date, net: s.net / 100, hourly: s.hourly / 100 })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cabcard is running: http://localhost:${await build().listen()}`)
