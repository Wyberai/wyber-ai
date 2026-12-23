// Hosepipe Log: garden jobs by season. Jobs tied to months that come round each
// year, beds they belong to, what is due now, and a watering log with rain so
// you know which beds are actually thirsty.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS beds(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, title TEXT NOT NULL, bed TEXT REFERENCES beds(id) ON DELETE SET NULL, months TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS doing(job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, month TEXT NOT NULL, state TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY(job, month));
CREATE TABLE IF NOT EXISTS water(bed TEXT NOT NULL REFERENCES beds(id) ON DELETE CASCADE, date TEXT NOT NULL, rain INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(bed, date));
`
const STARTER = [['Prune roses', [2, 3]], ['Sow hardy annuals', [3, 4]], ['Mow the lawn', [4, 5, 6, 7, 8, 9]], ['Feed tomatoes', [6, 7, 8]], ['Plant spring bulbs', [9, 10, 11]], ['Clear leaves', [10, 11]], ['Clean and oil tools', [12, 1]]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'hosepipe-log', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3280), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { garden: 'Hosepipe Log' }); if (!get('SELECT 1 FROM jobs LIMIT 1')) for (const [title, months] of STARTER) run('INSERT INTO jobs(id,title,months) VALUES(?,?,?)', id(), title, JSON.stringify(months)) } })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['garden'] })
  const today = () => isoDay(now())
  const thisMonth = () => Number(today().slice(5, 7))
  const jobs = () => all('SELECT j.*, b.name bed_name FROM jobs j LEFT JOIN beds b ON b.id=j.bed ORDER BY j.title').map((j) => { const months = JSON.parse(j.months); const d = get('SELECT * FROM doing WHERE job=? AND month=?', j.id, today().slice(0, 7)); return { ...j, months, now: months.includes(thisMonth()), last: months.includes(thisMonth()) && !months.includes((thisMonth() % 12) + 1), stage: d?.state ?? 'planned', note: d?.note ?? '', who: d?.who ?? '' } })
  // A bed is thirsty when neither rain nor you have watered it for its interval.
  const beds = () => all('SELECT * FROM beds ORDER BY name').map((b) => { const last = get('SELECT date, rain FROM water WHERE bed=? ORDER BY date DESC LIMIT 1', b.id) ?? null; const since = last ? Math.round((Date.parse(today()) - Date.parse(last.date)) / 86400000) : null; return { ...b, last: last?.date ?? null, rain: !!last?.rain, since, thirsty: since === null || since >= b.days, week: Array.from({ length: 7 }, (_, i) => { const d = addDays(today(), i - 6); const w = get('SELECT rain FROM water WHERE bed=? AND date=?', b.id, d); return { date: d, wet: w ? (w.rain ? 'rain' : 'hose') : '' } }) } })
  const set = (jid, b, user) => tx(() => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); must(JSON.parse(j.months).includes(thisMonth()), 'Not a job for this month', 409); if (b.state === 'planned') return run('DELETE FROM doing WHERE job=? AND month=?', j.id, today().slice(0, 7)) && undefined; must(b.state === 'started' || b.state === 'done', 'Started or done?'); run('INSERT INTO doing VALUES(?,?,?,?,?,?) ON CONFLICT(job,month) DO UPDATE SET state=excluded.state, date=excluded.date, note=excluded.note, who=excluded.who', j.id, today().slice(0, 7), b.state, today(), text(b.note, 150), user.name) })
  const months = (v) => { const m = [...new Set((Array.isArray(v) ? v : []).map(Number))].filter((x) => Number.isInteger(x) && x >= 1 && x <= 12).sort((a, b) => a - b); must(m.length, 'Pick at least one month'); return m }
  const water = (bid, rain) => { must(get('SELECT 1 FROM beds WHERE id=?', bid), 'Bed not found', 404); run('INSERT INTO water VALUES(?,?,?) ON CONFLICT(bed,date) DO UPDATE SET rain=excluded.rain', bid, today(), rain ? 1 : 0) }

  route('GET', '/api/garden', 'staff', () => ({ today: today(), month: thisMonth(), jobs: jobs(), beds: beds() }))
  route('POST', '/api/jobs', 'staff', ({ body }) => { const bed = body.bed ? String(body.bed) : null; must(!bed || get('SELECT 1 FROM beds WHERE id=?', bed), 'Bed not found', 404); run('INSERT INTO jobs VALUES(?,?,?,?)', id(), str(body.title, 'Job', 80), bed, JSON.stringify(months(body.months))) })
  route('POST', '/api/jobs/:id/state', 'staff', ({ params, body, user }) => set(params.id, body, user))
  route('DELETE', '/api/jobs/:id', 'staff', ({ params }) => { must(run('DELETE FROM jobs WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/beds', 'staff', ({ body }) => { const name = str(body.name, 'Bed', 40); must(!get('SELECT 1 FROM beds WHERE name=?', name), 'Already there', 409); run('INSERT INTO beds VALUES(?,?,?)', id(), name, int(body.days || 3, 'Water every, days', 1, 30)) })
  route('POST', '/api/beds/:id/water', 'staff', ({ params, body }) => water(params.id, body.rain))
  route('POST', '/api/rain', 'staff', () => tx(() => { for (const b of all('SELECT id FROM beds')) water(b.id, true) }))
  route('DELETE', '/api/beds/:id', 'staff', ({ params }) => { must(run('DELETE FROM beds WHERE id=?', params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'garden_today', description: 'Jobs still to do this month and beds that need water', inputSchema: object({}), run: () => ({ jobs: jobs().filter((j) => j.now && j.stage !== 'done').map((j) => ({ job: j.title, bed: j.bed_name, state: j.stage, last_month_for_it: j.last })), thirsty_beds: beds().filter((b) => b.thirsty).map((b) => ({ bed: b.name, days_since_water: b.since })) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Hosepipe Log is running: http://localhost:${await build().listen()}`)
