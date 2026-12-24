// Gigpay: what you earned per shift. Record shifts with hours, pay and tips,
// follow them from worked to pending to paid, see who owes you and for how
// long, the real hourly rate after costs, and export for tax time.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS payers(id TEXT PRIMARY KEY, person TEXT NOT NULL, name TEXT NOT NULL, rate INTEGER NOT NULL, days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, person TEXT NOT NULL, payer TEXT NOT NULL REFERENCES payers(id), date TEXT NOT NULL, minutes INTEGER NOT NULL, pay INTEGER NOT NULL, tips INTEGER NOT NULL, costs INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'worked', sent TEXT, paid TEXT, note TEXT NOT NULL DEFAULT '');
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gigpay', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3214), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { currency: 'USD', taxPercent: '20' }) })
  const { route, all, get, run, tx, now } = app
  const { setting } = common(app, { editable: ['currency', 'taxPercent'] })
  const today = () => isoDay(now())
  const payer = (pid, x) => { const p = get('SELECT * FROM payers WHERE id=? AND person=?', String(x), pid); must(p, 'Payer not found', 404); return p }
  const shifts = (pid) => all('SELECT s.*, p.name payer_name, p.days FROM shifts s JOIN payers p ON p.id=s.payer WHERE s.person=? ORDER BY s.date DESC, s.rowid DESC', pid).map((s) => ({ ...s, late: s.state === 'pending' && addDays(s.sent, s.days) < today() }))
  const sum = (list) => { const gross = list.reduce((t, s) => t + s.pay + s.tips, 0), costs = list.reduce((t, s) => t + s.costs, 0), minutes = list.reduce((t, s) => t + s.minutes, 0); return { gross, costs, net: gross - costs, minutes, hourly: minutes ? Math.round(((gross - costs) * 60) / minutes) : 0 } }
  const overview = (pid) => { const list = shifts(pid), month = today().slice(0, 7); const owed = list.filter((s) => s.state !== 'paid'); const year = sum(list.filter((s) => s.date.startsWith(today().slice(0, 4)))); return { today: today(), currency: setting('currency'), taxPercent: Number(setting('taxPercent')), shifts: list.slice(0, 60), payers: all('SELECT * FROM payers WHERE person=? ORDER BY name', pid).map((p) => { const mine = list.filter((s) => s.payer === p.id); return { ...p, owed: mine.filter((s) => s.state !== 'paid').reduce((t, s) => t + s.pay, 0), late: mine.some((s) => s.late), hourly: sum(mine).hourly } }), month: sum(list.filter((s) => s.date.startsWith(month))), year, setAside: Math.max(0, Math.round((year.net * Number(setting('taxPercent'))) / 100)), owed: owed.reduce((t, s) => t + s.pay, 0) } }
  const log = (pid, b) => { const p = payer(pid, b.payer), date = day(b.date || today()); must(date <= today() && date >= addDays(today(), -400), 'Check the date'); const minutes = int(b.minutes, 'Minutes worked', 15, 1440); const pay = b.pay == null || b.pay === '' ? Math.round((p.rate * minutes) / 60) : int(b.pay, 'Pay', 0, 1e8); run('INSERT INTO shifts(id,person,payer,date,minutes,pay,tips,costs,note) VALUES(?,?,?,?,?,?,?,?,?)', id(), pid, p.id, date, minutes, pay, int(b.tips || 0, 'Tips', 0, 1e8), int(b.costs || 0, 'Costs', 0, 1e8), text(b.note, 200)); return { pay } }
  const move = (pid, sid, to) => { const s = get('SELECT * FROM shifts WHERE id=? AND person=?', String(sid), pid); must(s, 'Shift not found', 404); if (to === 'pending') { must(s.state === 'worked', 'Already sent', 409); run("UPDATE shifts SET state='pending', sent=? WHERE id=?", today(), s.id) } else { must(to === 'paid' && s.state !== 'paid', 'Already paid', 409); run("UPDATE shifts SET state='paid', paid=? WHERE id=?", today(), s.id) } }

  route('GET', '/api/overview', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/payers', 'staff', ({ user, body }) => { run('INSERT INTO payers VALUES(?,?,?,?,?)', id(), user.id, str(body.name, 'Name', 60), int(body.rate, 'Hourly rate', 0, 1e7), int(body.days ?? 14, 'Pays within days', 0, 120)) })
  route('POST', '/api/shifts', 'staff', ({ user, body }) => log(user.id, body))
  route('POST', '/api/shifts/:id/:state', 'staff', ({ user, params }) => move(user.id, params.id, params.state))
  route('DELETE', '/api/shifts/:id', 'staff', ({ user, params }) => { run('DELETE FROM shifts WHERE id=? AND person=?', params.id, user.id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'payer', 'hours', 'pay', 'tips', 'costs', 'state', 'paid on'], ...shifts(user.id).reverse().map((s) => [s.date, s.payer_name, (s.minutes / 60).toFixed(2), (s.pay / 100).toFixed(2), (s.tips / 100).toFixed(2), (s.costs / 100).toFixed(2), s.state, s.paid ?? ''])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'money_owed', description: 'What each payer still owes the owner and whether it is late', inputSchema: object({}), run: () => overview(owner()).payers.filter((p) => p.owed).map((p) => ({ payer: p.name, owed: p.owed / 100, late: p.late })) },
    { name: 'earnings', description: 'The owner’s earnings and real hourly rate this month and year', inputSchema: object({}), run: () => { const o = overview(owner()); const f = (x) => ({ net: x.net / 100, hours: Math.round(x.minutes / 6) / 10, hourly: x.hourly / 100 }); return { month: f(o.month), year: f(o.year), set_aside: o.setAside / 100 } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gigpay is running: http://localhost:${await build().listen()}`)
