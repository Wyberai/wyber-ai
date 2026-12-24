// Glucose Notes: readings your nurse can follow. Readings with the meal they
// sit against, target ranges you set with your nurse, out-of-range ones marked,
// time in range, and a private read-only link for the clinic.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS readings(id TEXT PRIMARY KEY, date TEXT NOT NULL, time TEXT NOT NULL, tenths INTEGER NOT NULL, context TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', reviewed TEXT);
CREATE TABLE IF NOT EXISTS links(token TEXT PRIMARY KEY, label TEXT NOT NULL, ends TEXT NOT NULL);
`
// Stored in tenths of mmol/L. Under 4.0 is always treated as low.
const CONTEXTS = ['fasting', 'before meal', 'after meal', 'bedtime', 'other']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'glucose-notes', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3248), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { who: 'My readings', unit: 'mmol/L', low: '40', highBefore: '70', highAfter: '85' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['who', 'unit'] })
  const today = () => isoDay(now())
  const targets = () => ({ low: Number(setting('low')), highBefore: Number(setting('highBefore')), highAfter: Number(setting('highAfter')) })
  const band = (r, t) => (r.tenths < t.low ? 'low' : r.tenths > (r.context === 'after meal' || r.context === 'bedtime' ? t.highAfter : t.highBefore) ? 'high' : 'in range')
  const view = (r, t = targets()) => { const b = band(r, t); return { ...r, band: b, stage: r.reviewed ? 'reviewed' : b === 'in range' ? 'logged' : 'flagged' } }
  const since = (days) => { const t = targets(); return all('SELECT * FROM readings WHERE date>=? ORDER BY date DESC, time DESC', addDays(today(), 1 - days)).map((r) => view(r, t)) }
  const summary = (list) => { if (!list.length) return { count: 0, inRange: 0, lows: 0, highs: 0, average: null }; const n = (b) => list.filter((r) => r.band === b).length; return { count: list.length, inRange: Math.round((n('in range') / list.length) * 100), lows: n('low'), highs: n('high'), average: Math.round(list.reduce((s, r) => s + r.tenths, 0) / list.length) } }
  const daily = () => { const list = since(14); return Array.from({ length: 14 }, (_, i) => { const date = addDays(today(), i - 13); return { date, readings: list.filter((r) => r.date === date).map((r) => ({ tenths: r.tenths, band: r.band })) } }) }
  const add = (b) => { must(CONTEXTS.includes(b.context), 'When was it taken?'); const time = String(b.time || ''); must(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'A time like 07:30'); const date = b.date ? String(b.date) : today(); must(/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today(), 'A date up to today'); const tenths = int(b.tenths, 'Reading', 5, 400); run('INSERT INTO readings(id,date,time,tenths,context,note) VALUES(?,?,?,?,?,?)', id(), date, time, tenths, b.context, text(b.note, 150)); return { band: band({ tenths, context: b.context }, targets()) } }

  route('GET', '/api/readings', 'staff', () => ({ who: setting('who'), unit: setting('unit'), today: today(), targets: targets(), readings: since(30).slice(0, 80), week: summary(since(7)), month: summary(since(30)), daily: daily(), links: all('SELECT * FROM links WHERE ends>=?', today()) }))
  route('POST', '/api/readings', 'staff', ({ body }) => add(body))
  route('DELETE', '/api/readings/:id', 'owner', ({ params, user }) => { const r = get('SELECT * FROM readings WHERE id=?', params.id); must(r, 'Not found', 404); run('DELETE FROM readings WHERE id=?', r.id); audit(user.name, `deleted a reading from ${r.date}`) })
  route('POST', '/api/targets', 'owner', ({ body, user }) => tx(() => { const low = int(body.low, 'Low', 30, 80), before = int(body.highBefore, 'High before meals', 50, 200), after = int(body.highAfter, 'High after meals', 50, 250); must(low < before && low < after, 'The low line must sit under the high ones'); for (const [k, v] of [['low', low], ['highBefore', before], ['highAfter', after]]) run('UPDATE settings SET value=? WHERE key=?', String(v), k); audit(user.name, 'changed target ranges') }))
  route('POST', '/api/links', 'owner', ({ body, user }) => { run('INSERT INTO links VALUES(?,?,?)', id() + id(), str(body.label, 'Who is it for', 60), addDays(today(), int(body.days || 30, 'Days', 1, 180))); audit(user.name, 'made a clinic link') })
  route('DELETE', '/api/links/:token', 'owner', ({ params, user }) => { run('DELETE FROM links WHERE token=?', params.token); audit(user.name, 'withdrew a clinic link') })
  route('GET', '/api/export', 'staff', () => ({ rows: [['date', 'time', 'reading mmol/L', 'when', 'range', 'note'], ...since(3650).reverse().map((r) => [r.date, r.time, (r.tenths / 10).toFixed(1), r.context, r.band, r.note])] }))

  const link = (token) => { const l = get('SELECT * FROM links WHERE token=? AND ends>=?', token, today()); must(l, 'This link has ended', 404); return l }
  const clinic = (l) => ({ who: setting('who'), label: l.label, ends: l.ends, targets: targets(), readings: since(30), week: summary(since(7)), month: summary(since(30)) })
  route('GET', '/api/public/clinic/:token', 'anyone', ({ params, req }) => { limit('clinic:' + req.socket.remoteAddress, 60); return clinic(link(params.token)) })
  route('POST', '/api/public/clinic/:token/reviewed', 'anyone', ({ params, req }) => tx(() => { limit('clinicw:' + req.socket.remoteAddress, 10); const l = link(params.token); run('UPDATE readings SET reviewed=? WHERE reviewed IS NULL AND date>=?', today(), addDays(today(), -29)); audit(l.label, 'marked the readings reviewed'); return clinic(l) }))

  // Figures only. The assistant is told not to give dosing advice.
  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'glucose_summary', description: 'Time in range, average, lows and highs over the last 7 and 30 days. Figures only: do not give medical or dosing advice from them.', inputSchema: object({}), run: () => { const f = (s) => ({ ...s, average: s.average === null ? null : s.average / 10 }); return { week: f(summary(since(7))), month: f(summary(since(30))) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Glucose Notes is running: http://localhost:${await build().listen()}`)
