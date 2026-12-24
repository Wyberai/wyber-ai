// Waste Route: collection rounds. Customers on a weekday round in stop order,
// a day sheet, a driver's phone view, proof with weight or a reason, and reports.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, weekday INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, round TEXT NOT NULL REFERENCES rounds(id), seq INTEGER NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, email TEXT NOT NULL, bins INTEGER NOT NULL, waste TEXT NOT NULL, weeks INTEGER NOT NULL, start TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS pickups(id TEXT PRIMARY KEY, site TEXT NOT NULL REFERENCES sites(id), date TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'scheduled', kg INTEGER, reason TEXT NOT NULL DEFAULT '', at INTEGER, extra INTEGER NOT NULL DEFAULT 0, UNIQUE(site, date));
`
export const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
export const dueOn = (site, date) => date >= site.start && Math.round((new Date(date) - new Date(site.start)) / 864e5 / 7) % site.weeks === 0
const REASONS = ['Not put out', 'No access', 'Contaminated', 'Vehicle full', 'Other']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'waste-route', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3079), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Greenline Collections' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company'] })
  const today = () => isoDay(now())

  const roundOf = (r) => { const x = get('SELECT * FROM rounds WHERE id=?', String(r)); must(x, 'Choose a round'); return x }
  const site = (s) => { const x = get('SELECT * FROM sites WHERE id=?', String(s)); must(x, 'Site not found', 404); return x }
  const pickup = (p) => { const x = get('SELECT * FROM pickups WHERE id=?', String(p)); must(x, 'Stop not found', 404); return x }
  // The day sheet is made from the standing round the first time it is opened.
  const sheet = (rid, date) => tx(() => {
    const r = roundOf(rid)
    if (date >= today() && weekday(date) === r.weekday) for (const s of all('SELECT * FROM sites WHERE round=? AND active=1', r.id)) if (dueOn(s, date)) run('INSERT OR IGNORE INTO pickups(id,site,date) VALUES(?,?,?)', id(), s.id, date)
    return all('SELECT p.*, s.name, s.address, s.bins, s.waste, s.seq FROM pickups p JOIN sites s ON s.id=p.site WHERE s.round=? AND p.date=? ORDER BY s.seq', r.id, date)
  })
  const mark = (pid, b, who) => tx(() => {
    const p = pickup(pid), s = site(p.site)
    must(p.date === today() || who.office, 'Only today’s stops can be changed', 409)
    if (b.stage === 'en route') { must(p.stage === 'scheduled', 'Already done', 409); run("UPDATE pickups SET stage='en route' WHERE id=?", p.id); return }
    must(['scheduled', 'en route'].includes(p.stage), 'Already recorded', 409)
    if (b.stage === 'collected') run("UPDATE pickups SET stage='collected', kg=?, at=? WHERE id=?", int(b.kg, 'Weight in kg', 0, 30000), now().getTime(), p.id)
    else { must(b.stage === 'missed', 'Collected or missed'); must(REASONS.includes(b.reason), 'Say why it was missed'); run("UPDATE pickups SET stage='missed', reason=?, at=? WHERE id=?", b.reason + (b.note ? ': ' + text(b.note, 200) : ''), now().getTime(), p.id); notify(s.email, `We could not collect today`, `${b.reason}. Ask for a return visit: /?site=${s.token}`); emit('pickup.missed', { site: s.name, reason: b.reason }) }
    audit(who.name, `${s.name}: ${b.stage}`)
  })
  const addExtra = (sid, date) => tx(() => { const s = site(sid), d = day(date); must(d > today() || d === today(), 'Choose a date from today'); must(!get('SELECT 1 FROM pickups WHERE site=? AND date=?', s.id, d), 'They already have a visit that day', 409); run('INSERT INTO pickups(id,site,date,extra) VALUES(?,?,?,1)', id(), s.id, d) })
  const report = () => { const from = addDays(today(), -28); const t = get("SELECT COALESCE(SUM(stage='collected'),0) collected, COALESCE(SUM(stage='missed'),0) missed, COALESCE(SUM(kg),0) kg FROM pickups WHERE date>=?", from); return { ...t, rate: t.collected + t.missed ? Math.round(t.collected / (t.collected + t.missed) * 100) : null, reasons: all("SELECT CASE WHEN instr(reason,':')>0 THEN substr(reason,1,instr(reason,':')-1) ELSE reason END why, COUNT(*) n FROM pickups WHERE stage='missed' AND date>=? GROUP BY why ORDER BY n DESC", from), waste: all("SELECT s.waste, SUM(p.kg) kg FROM pickups p JOIN sites s ON s.id=p.site WHERE p.stage='collected' AND p.date>=? GROUP BY s.waste ORDER BY kg DESC", from) } }

  route('GET', '/api/rounds', 'staff', () => ({ today: today(), reasons: REASONS, rounds: all('SELECT * FROM rounds ORDER BY weekday, name'), sites: all('SELECT s.*, r.name round_name FROM sites s JOIN rounds r ON r.id=s.round WHERE s.active=1 ORDER BY r.name, s.seq') }))
  route('GET', '/api/sheet', 'staff', ({ query }) => sheet(query.round, query.date ? day(query.date) : today()))
  route('POST', '/api/rounds', 'owner', ({ body }) => { const name = str(body.name, 'Name', 60); must(!get('SELECT 1 FROM rounds WHERE name=?', name), 'That round exists', 409); run('INSERT INTO rounds VALUES(?,?,?,?)', id(), id() + id(), name, int(body.weekday, 'Weekday', 0, 6)) })
  route('POST', '/api/sites', 'staff', ({ body }) => tx(() => { const r = roundOf(body.round), start = day(body.start); must(weekday(start) === r.weekday, 'The first date must fall on the round’s weekday'); const seq = get('SELECT COALESCE(MAX(seq),0)+1 n FROM sites WHERE round=?', r.id).n; run('INSERT INTO sites(id,token,round,seq,name,address,email,bins,waste,weeks,start) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), id() + id(), r.id, seq, str(body.name, 'Customer', 120), str(body.address, 'Address', 200), email(body.email), int(body.bins, 'Bins', 1, 200), str(body.waste, 'Waste type', 40), int(body.weeks, 'Every how many weeks', 1, 8), start) }))
  route('POST', '/api/sites/:id/up', 'staff', ({ params }) => tx(() => { const s = site(params.id); const prev = get('SELECT * FROM sites WHERE round=? AND seq<? AND active=1 ORDER BY seq DESC', s.round, s.seq); must(prev, 'Already first', 409); run('UPDATE sites SET seq=? WHERE id=?', prev.seq, s.id); run('UPDATE sites SET seq=? WHERE id=?', s.seq, prev.id) }))
  route('POST', '/api/sites/:id/stop', 'owner', ({ params, user }) => tx(() => { const s = site(params.id); run('UPDATE sites SET active=0 WHERE id=?', s.id); run("DELETE FROM pickups WHERE site=? AND date>=? AND stage='scheduled'", s.id, today()); audit(user.name, `stopped service to ${s.name}`) }))
  route('POST', '/api/sites/:id/extra', 'staff', ({ params, body }) => addExtra(params.id, body.date))
  route('POST', '/api/pickups/:id', 'staff', ({ params, body, user }) => mark(params.id, body, { name: user.name, office: true }))
  route('GET', '/api/report', 'staff', report)

  const byRound = (t) => { const r = get('SELECT * FROM rounds WHERE token=?', t); must(r, 'That link does not work', 404); return r }
  const driver = (r) => ({ round: r.name, date: today(), reasons: REASONS, stops: sheet(r.id, today()).map((p) => ({ id: p.id, name: p.name, address: p.address, bins: p.bins, waste: p.waste, stage: p.stage, kg: p.kg, reason: p.reason })) })
  route('GET', '/api/public/driver/:token', 'anyone', ({ params }) => driver(byRound(params.token)))
  route('POST', '/api/public/driver/:token', 'anyone', ({ params, body, req }) => { limit('driver:' + req.socket.remoteAddress, 300); const r = byRound(params.token); must(site(pickup(body.id).site).round === r.id, 'Not on this round', 404); mark(body.id, body, { name: `${r.name} driver`, office: false }); return driver(r) })
  const bySite = (t) => { const s = get('SELECT * FROM sites WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  route('GET', '/api/public/site/:token', 'anyone', ({ params }) => { const s = bySite(params.token); const r = roundOf(s.round); let next = null; for (let i = 0; i < 70 && !next && s.active; i++) { const d = addDays(today(), i); if (weekday(d) === r.weekday && dueOn(s, d)) next = d } return { company: setting('company'), name: s.name, address: s.address, waste: s.waste, bins: s.bins, next, history: all('SELECT date, stage, kg, reason FROM pickups WHERE site=? ORDER BY date DESC LIMIT 12', s.id) } })
  route('POST', '/api/public/site/:token', 'anyone', ({ params, req }) => { limit('site:' + req.socket.remoteAddress, 5); const s = bySite(params.token); must(get("SELECT 1 FROM pickups WHERE site=? AND stage='missed' AND date>=?", s.id, addDays(today(), -7)), 'There is no recent missed collection', 409); addExtra(s.id, addDays(today(), 1)); emit('return.requested', { site: s.name }); return { ok: true, date: addDays(today(), 1) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'today_progress', description: 'Stops today by round and stage', inputSchema: object({}), run: () => all('SELECT r.name round, p.stage, COUNT(*) n FROM pickups p JOIN sites s ON s.id=p.site JOIN rounds r ON r.id=s.round WHERE p.date=? GROUP BY r.name, p.stage', today()) },
    { name: 'month_report', description: 'Last 28 days: collected, missed, reasons and weight', inputSchema: object({}), run: () => report() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Waste Route is running: http://localhost:${await build().listen()}`)
