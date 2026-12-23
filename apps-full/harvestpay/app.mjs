// Harvestpay: piece-rate pay. Pickers, crop rates, weighed trays, rejects, hours,
// a top-up to minimum wage, approval that locks the period, and payslips.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pickers(no INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS crops(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, rate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tallies(id TEXT PRIMARY KEY, picker INTEGER NOT NULL REFERENCES pickers(no), crop TEXT NOT NULL, grams INTEGER NOT NULL, rate INTEGER NOT NULL, date TEXT NOT NULL, rejected TEXT, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hours(picker INTEGER NOT NULL REFERENCES pickers(no), date TEXT NOT NULL, minutes INTEGER NOT NULL, PRIMARY KEY(picker, date));
CREATE TABLE IF NOT EXISTS periods(id TEXT PRIMARY KEY, start TEXT NOT NULL, end TEXT NOT NULL, approved_by TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0, slips TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'harvestpay', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3056), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { farm: 'Long Acre Fruit', currency: 'USD', minimum: '1200' })
      if (process.env.SAMPLE !== 'off') for (const [n, r] of [['Strawberries', 95], ['Raspberries', 180], ['Apples', 22]]) run('INSERT OR IGNORE INTO crops VALUES(?,?,?)', n.toLowerCase(), n, r)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['farm', 'currency', 'minimum'] })
  const today = () => isoDay(now())

  const picker = (no) => { const p = get('SELECT * FROM pickers WHERE no=?', Number(no)); must(p, `No picker number ${no}`, 404); return p }
  // A date inside an approved period cannot change.
  const unlocked = (date) => must(!get('SELECT 1 FROM periods WHERE ? BETWEEN start AND end', date), 'That day has been approved for pay', 409)
  const weigh = (b, user) => tx(() => {
    const p = picker(b.picker)
    must(p.active, `${p.name} is marked as left`, 409)
    const c = get('SELECT * FROM crops WHERE id=?', String(b.crop))
    must(c, 'Choose a crop')
    const grams = int(b.grams, 'Weight in grams', 1, 1_000_000)
    unlocked(today())
    const tid = id()
    run('INSERT INTO tallies(id,picker,crop,grams,rate,date,who,at) VALUES(?,?,?,?,?,?,?,?)', tid, p.no, c.name, grams, c.rate, today(), user.name, now().getTime())
    return { id: tid, name: p.name, today: get('SELECT SUM(grams) g FROM tallies WHERE picker=? AND date=? AND rejected IS NULL', p.no, today()).g }
  })
  const reject = (tid, reason, user) => tx(() => { const t = get('SELECT * FROM tallies WHERE id=?', String(tid)); must(t, 'Tally not found', 404); unlocked(t.date); must(!t.rejected, 'Already rejected', 409); run('UPDATE tallies SET rejected=? WHERE id=?', str(reason, 'Why', 200), t.id); audit(user.name, `rejected a tray for picker ${t.picker}`) })
  const clock = (b) => { const p = picker(b.picker); const d = day(b.date); unlocked(d); must(d <= today(), 'That day has not happened'); run('INSERT INTO hours VALUES(?,?,?) ON CONFLICT(picker,date) DO UPDATE SET minutes=excluded.minutes', p.no, d, int(Math.round(Number(b.hours) * 60), 'Hours', 0, 16 * 60)) }
  // Piece earnings, topped up so nobody falls below the hourly minimum.
  const slips = (start, end) => all('SELECT no, name FROM pickers ORDER BY no').map((p) => {
    const rows = all('SELECT crop, rate, SUM(grams) grams, COUNT(*) trays FROM tallies WHERE picker=? AND date BETWEEN ? AND ? AND rejected IS NULL GROUP BY crop, rate ORDER BY crop', p.no, start, end)
    const lines = rows.map((r) => ({ ...r, pay: Math.round(r.grams * r.rate / 1000) }))
    const minutes = get('SELECT COALESCE(SUM(minutes),0) m FROM hours WHERE picker=? AND date BETWEEN ? AND ?', p.no, start, end).m
    const piece = lines.reduce((n, l) => n + l.pay, 0), floor = Math.round(minutes / 60 * Number(setting('minimum')))
    const noHours = !!get('SELECT 1 FROM tallies t WHERE picker=? AND date BETWEEN ? AND ? AND rejected IS NULL AND NOT EXISTS(SELECT 1 FROM hours h WHERE h.picker=t.picker AND h.date=t.date AND h.minutes>0)', p.no, start, end)
    return { no: p.no, name: p.name, lines, hours: Math.round(minutes / 6) / 10, piece, topUp: Math.max(0, floor - piece), total: Math.max(piece, floor), noHours }
  }).filter((s) => s.total > 0 || s.noHours)
  const approve = (b, user) => tx(() => {
    const start = day(b.start), end = day(b.end)
    must(end >= start && end <= today(), 'Choose a period that has ended')
    must(!get('SELECT 1 FROM periods WHERE start<=? AND end>=?', end, start), 'This overlaps an approved period', 409)
    const s = slips(start, end)
    must(s.length, 'Nothing to pay in that period', 409)
    const missing = s.filter((x) => x.noHours).map((x) => x.name)
    must(!missing.length, 'Hours are missing for: ' + missing.join(', '), 409)
    const pid = id()
    run('INSERT INTO periods(id,start,end,approved_by,slips) VALUES(?,?,?,?,?)', pid, start, end, user.name, JSON.stringify(s))
    audit(user.name, `approved pay ${start} to ${end}`)
    emit('pay.approved', { start, end, total: s.reduce((n, x) => n + x.total, 0) })
    return { id: pid }
  })
  const periods = () => all('SELECT * FROM periods ORDER BY end DESC').map((p) => { const s = JSON.parse(p.slips); return { id: p.id, start: p.start, end: p.end, approvedBy: p.approved_by, paid: !!p.paid, people: s.length, total: s.reduce((n, x) => n + x.total, 0), topUp: s.reduce((n, x) => n + x.topUp, 0), slips: s } })

  route('GET', '/api/day', 'staff', () => ({ crops: all('SELECT * FROM crops ORDER BY name'), tallies: all('SELECT t.id, t.picker, p.name, t.crop, t.grams, t.rejected, t.at FROM tallies t JOIN pickers p ON p.no=t.picker WHERE date=? ORDER BY at DESC, t.rowid DESC', today()), leaders: all('SELECT p.no, p.name, SUM(grams) grams FROM tallies t JOIN pickers p ON p.no=t.picker WHERE date=? AND rejected IS NULL GROUP BY p.no ORDER BY grams DESC LIMIT 8', today()) }))
  route('POST', '/api/tallies', 'staff', ({ body, user }) => weigh(body, user))
  route('POST', '/api/tallies/:id/reject', 'staff', ({ params, body, user }) => reject(params.id, body.reason, user))
  route('GET', '/api/hours', 'staff', ({ query }) => all('SELECT p.no, p.name, h.minutes FROM pickers p LEFT JOIN hours h ON h.picker=p.no AND h.date=? WHERE p.active=1 ORDER BY p.no', day(query.date || today())))
  route('POST', '/api/hours', 'staff', ({ body }) => clock(body))
  route('GET', '/api/pickers', 'staff', () => all('SELECT * FROM pickers ORDER BY no'))
  route('POST', '/api/pickers', 'staff', ({ body }) => { const no = get('SELECT COALESCE(MAX(no),100)+1 n FROM pickers').n; run('INSERT INTO pickers(no,token,name) VALUES(?,?,?)', no, id() + id(), str(body.name, 'Name', 120)); return { no } })
  route('POST', '/api/pickers/:no/left', 'staff', ({ params, body }) => { run('UPDATE pickers SET active=? WHERE no=?', body.left ? 0 : 1, picker(params.no).no) })
  route('POST', '/api/crops', 'owner', ({ body }) => { const name = str(body.name, 'Crop', 60); run('INSERT INTO crops VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET rate=excluded.rate', name.toLowerCase(), name, int(body.rate, 'Rate a kilo', 1, 1e7)) })
  route('GET', '/api/pay', 'owner', ({ query }) => { const end = day(query.end || today()), start = day(query.start || addDays(end, -6)); return { start, end, preview: slips(start, end), periods: periods() } })
  route('POST', '/api/pay', 'owner', ({ body, user }) => { must(!user.viaKey, 'A person approves pay', 403); return approve(body, user) })
  route('POST', '/api/pay/:id/paid', 'owner', ({ params }) => { const r = run('UPDATE periods SET paid=1 WHERE id=? AND paid=0', params.id); must(r.changes, 'Nothing to mark', 409) })

  // A picker sees their own trays and payslips on their phone.
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => {
    const p = get('SELECT * FROM pickers WHERE token=?', params.token)
    must(p, 'That link does not work', 404)
    return { farm: setting('farm'), currency: setting('currency'), name: p.name, no: p.no, week: all('SELECT date, crop, COUNT(*) trays, SUM(grams) grams FROM tallies WHERE picker=? AND date>=? AND rejected IS NULL GROUP BY date, crop ORDER BY date DESC', p.no, addDays(today(), -6)), rejected: all('SELECT date, crop, rejected FROM tallies WHERE picker=? AND date>=? AND rejected IS NOT NULL', p.no, addDays(today(), -6)), slips: periods().map((x) => ({ start: x.start, end: x.end, paid: x.paid, slip: x.slips.find((s) => s.no === p.no) })).filter((x) => x.slip) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'pay_preview', description: 'What each picker would be paid between two dates (cents)', inputSchema: object({ start: s, end: s }, ['start', 'end']), run: (a) => slips(day(a.start), day(a.end)) },
    { name: 'approved_periods', description: 'Approved pay periods with totals', inputSchema: object({}), run: () => periods().map(({ slips: _s, ...p }) => p) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Harvestpay is running: http://localhost:${await build().listen()}`)
