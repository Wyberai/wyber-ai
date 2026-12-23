// Harvest Hours: pickers clock their rows. Crates tipped and weighed by row,
// hours clocked, piece pay topped up to the hourly minimum, and the week's pay
// sheet.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pickers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, token TEXT UNIQUE NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, picker TEXT NOT NULL, date TEXT NOT NULL, on_ INTEGER NOT NULL, off_ INTEGER, rest INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS rows_(id TEXT PRIMARY KEY, picker TEXT NOT NULL, date TEXT NOT NULL, block TEXT NOT NULL, row INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'picking', grams INTEGER, rate INTEGER);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'harvest-hours', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3253), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { farm: 'Harvest Hours', currency: 'USD', rate: '40', minimum: '1250' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['farm', 'currency'] })
  const today = () => isoDay(now())
  const mondayOf = (date) => addDays(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7))
  const picker = (pid) => { const p = get('SELECT * FROM pickers WHERE id=? AND off=0', String(pid)); must(p, 'Picker not found', 404); return p }
  const openShift = (pid) => get('SELECT * FROM shifts WHERE picker=? AND off_ IS NULL', pid)
  const clockOn = (pid) => tx(() => { const p = picker(pid); must(!openShift(p.id), 'Already clocked on', 409); run('INSERT INTO shifts(id,picker,date,on_) VALUES(?,?,?,?)', id(), p.id, today(), now().getTime()) })
  const clockOff = (pid, b) => tx(() => { const p = picker(pid); const s = openShift(p.id); must(s, 'Not clocked on', 409); must(!get("SELECT 1 FROM rows_ WHERE picker=? AND state='picking'", p.id), 'Tip your row first', 409); const rest = int(b.rest || 0, 'Break minutes', 0, 240); must(rest * 60000 <= now().getTime() - s.on_, 'The break is longer than the shift'); run('UPDATE shifts SET off_=?, rest=? WHERE id=?', now().getTime(), rest, s.id) })
  const startRow = (pid, b) => tx(() => { const p = picker(pid); must(openShift(p.id), 'Clock on first', 409); must(!get("SELECT 1 FROM rows_ WHERE picker=? AND state='picking'", p.id), 'Finish the row you are on', 409); const block = str(b.block, 'Block', 30), row = int(b.row, 'Row', 1, 2000); must(!get("SELECT 1 FROM rows_ WHERE date=? AND block=? AND row=? AND state='picking'", today(), block, row), 'Someone is on that row', 409); run('INSERT INTO rows_(id,picker,date,block,row) VALUES(?,?,?,?,?)', id(), p.id, today(), block, row) })
  const tip = (rid, pid) => { const r = get('SELECT * FROM rows_ WHERE id=?', String(rid)); must(r && (!pid || r.picker === pid), 'Row not found', 404); must(r.state === 'picking', 'Already tipped', 409); run("UPDATE rows_ SET state='tipped' WHERE id=?", r.id) }
  // The rate in force when a row is weighed is kept with it.
  const weigh = (rid, b, user) => tx(() => { const r = get('SELECT * FROM rows_ WHERE id=?', String(rid)); must(r, 'Row not found', 404); must(r.state !== 'picking', 'Not tipped yet', 409); const grams = int(b.grams, 'Weight', 1, 2_000_000); run("UPDATE rows_ SET state='weighed', grams=?, rate=? WHERE id=?", grams, r.rate ?? Number(setting('rate')), r.id); if (r.state === 'weighed') audit(user.name, `reweighed row ${r.row} from ${r.grams}g to ${grams}g`) })
  // Pay per week: piece earnings per kilo, topped up if the hours at the minimum
  // come to more.
  const sheet = (monday) => { const end = addDays(monday, 6); return all('SELECT * FROM pickers ORDER BY name').map((p) => { const minutes = all('SELECT * FROM shifts WHERE picker=? AND date BETWEEN ? AND ? AND off_ IS NOT NULL', p.id, monday, end).reduce((t, s) => t + Math.round((s.off_ - s.on_) / 60000) - s.rest, 0); const done = all("SELECT * FROM rows_ WHERE picker=? AND date BETWEEN ? AND ? AND state='weighed'", p.id, monday, end); const grams = done.reduce((t, r) => t + r.grams, 0); const piece = done.reduce((t, r) => t + Math.round((r.grams * r.rate) / 1000), 0); const floor = Math.round((minutes * Number(setting('minimum'))) / 60); return { id: p.id, name: p.name, minutes, grams, rows: done.length, piece, topUp: Math.max(0, floor - piece), pay: Math.max(piece, floor) } }).filter((r) => r.minutes || r.rows) }
  const board = () => ({ pickers: all('SELECT * FROM pickers WHERE off=0 ORDER BY name').map((p) => ({ id: p.id, name: p.name, token: p.token, on: openShift(p.id)?.on_ ?? null, picking: get("SELECT * FROM rows_ WHERE picker=? AND state='picking'", p.id) ?? null })), rows: all('SELECT r.*, p.name picker_name FROM rows_ r JOIN pickers p ON p.id=r.picker WHERE r.date>=? ORDER BY r.rowid DESC', addDays(today(), -1)) })

  route('GET', '/api/farm', 'staff', () => ({ farm: setting('farm'), currency: setting('currency'), rate: Number(setting('rate')), minimum: Number(setting('minimum')), week: mondayOf(today()), sheet: sheet(mondayOf(today())), ...board() }))
  route('POST', '/api/pickers', 'staff', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM pickers WHERE name=?', name), 'Already there', 409); run('INSERT INTO pickers(id,name,token) VALUES(?,?,?)', id(), name, id() + id()) })
  route('POST', '/api/pickers/:id/on', 'staff', ({ params }) => clockOn(params.id))
  route('POST', '/api/pickers/:id/off', 'staff', ({ params, body }) => clockOff(params.id, body))
  route('POST', '/api/pickers/:id/row', 'staff', ({ params, body }) => startRow(params.id, body))
  route('POST', '/api/rows_/:id/tip', 'staff', ({ params }) => tip(params.id))
  route('POST', '/api/rows_/:id/weigh', 'staff', ({ params, body, user }) => weigh(params.id, body, user))
  route('POST', '/api/rates', 'owner', ({ body, user }) => { const rate = int(body.rate, 'Rate per kilo', 0, 100000), minimum = int(body.minimum, 'Hourly minimum', 0, 100000); run('UPDATE settings SET value=? WHERE key=?', String(rate), 'rate'); run('UPDATE settings SET value=? WHERE key=?', String(minimum), 'minimum'); audit(user.name, 'changed pay rates') })
  route('GET', '/api/export/:monday', 'owner', ({ params }) => ({ rows: [['picker', 'hours', 'rows', 'kilos', 'piece pay', 'top up', 'pay'], ...sheet(params.monday).map((r) => [r.name, (r.minutes / 60).toFixed(2), r.rows, (r.grams / 1000).toFixed(1), (r.piece / 100).toFixed(2), (r.topUp / 100).toFixed(2), (r.pay / 100).toFixed(2)])] }))

  const byToken = (token) => { const p = get('SELECT * FROM pickers WHERE token=? AND off=0', token); must(p, 'Not found', 404); return p }
  const mine = (p) => ({ farm: setting('farm'), currency: setting('currency'), name: p.name, on: openShift(p.id)?.on_ ?? null, picking: get("SELECT id, block, row FROM rows_ WHERE picker=? AND state='picking'", p.id) ?? null, rows: all('SELECT date, block, row, state, grams FROM rows_ WHERE picker=? AND date>=? ORDER BY rowid DESC', p.id, mondayOf(today())), week: sheet(mondayOf(today())).find((r) => r.id === p.id) ?? null })
  route('GET', '/api/public/picker/:token', 'anyone', ({ params, req }) => { limit('pick:' + req.socket.remoteAddress, 120); return mine(byToken(params.token)) })
  route('POST', '/api/public/picker/:token', 'anyone', ({ params, body, req }) => { limit('pickw:' + req.socket.remoteAddress, 60); const p = byToken(params.token); if (body.what === 'on') clockOn(p.id); else if (body.what === 'off') clockOff(p.id, body); else if (body.what === 'row') startRow(p.id, body); else { must(body.what === 'tip', 'Unknown action'); tip(body.row, p.id) } return mine(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'picking_now', description: 'Who is clocked on and on which row', inputSchema: object({}), run: () => board().pickers.filter((p) => p.on).map((p) => ({ name: p.name, block: p.picking?.block ?? null, row: p.picking?.row ?? null })) },
    { name: 'week_pay', description: 'This week’s hours, kilos and pay per picker', inputSchema: object({}), run: () => sheet(mondayOf(today())).map((r) => ({ name: r.name, hours: r.minutes / 60, kilos: r.grams / 1000, pay: r.pay / 100, top_up: r.topUp / 100 })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Harvest Hours is running: http://localhost:${await build().listen()}`)
