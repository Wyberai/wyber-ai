// Seedcalendar: sow at the right week. Your last frost date, crops with when to
// sow them either side of it, the sowings due this week, successions, and what
// came up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS crops(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, weeks INTEGER NOT NULL, place TEXT NOT NULL, days INTEGER NOT NULL, every INTEGER NOT NULL, rounds INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sowings(id TEXT PRIMARY KEY, crop TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE, date TEXT NOT NULL, sown TEXT, seeds INTEGER, up INTEGER, note TEXT NOT NULL DEFAULT '');
`
// weeks: sowing week relative to the last frost, negative is before it.
const LIBRARY = [['Tomato', -8, 'indoors', 120, 0, 1], ['Courgette', -2, 'indoors', 90, 0, 1], ['Broad bean', -6, 'outdoors', 100, 0, 1], ['Carrot', -2, 'outdoors', 80, 3, 4], ['Lettuce', -4, 'outdoors', 60, 2, 8], ['French bean', 2, 'outdoors', 70, 3, 3], ['Squash', -3, 'indoors', 110, 0, 1], ['Radish', -4, 'outdoors', 30, 2, 8]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'seedcalendar', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3261), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { garden: 'Seedcalendar', frost: '05-01' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['garden'] })
  const today = () => isoDay(now())
  const frostFor = (year) => `${year}-${setting('frost')}`
  // A crop's dates for this year, from the frost date; successions follow on.
  const planFor = (c, year) => Array.from({ length: c.every ? c.rounds : 1 }, (_, i) => addDays(frostFor(year), c.weeks * 7 + i * c.every * 7))
  const plan = (cid, year) => { const c = get('SELECT * FROM crops WHERE id=?', String(cid)); must(c, 'Crop not found', 404); for (const date of planFor(c, year)) if (!get('SELECT 1 FROM sowings WHERE crop=? AND date=?', c.id, date)) run('INSERT INTO sowings(id,crop,date) VALUES(?,?,?)', id(), c.id, date) }
  const view = (s) => { const stage = s.sown ? 'sown' : s.date <= addDays(today(), 7) ? 'due' : 'planned'; return { ...s, stage, late: !s.sown && s.date < addDays(today(), -14), harvest: s.sown ? addDays(s.sown, s.days) : null, rate: s.seeds && s.up !== null ? Math.round((s.up / s.seeds) * 100) : null } }
  const sowings = () => all("SELECT s.*, c.name, c.place, c.days FROM sowings s JOIN crops c ON c.id=s.crop WHERE substr(s.date,1,4)=? OR s.sown>=? ORDER BY s.date, c.name", today().slice(0, 4), addDays(today(), -120)).map(view)
  const sowing = (sid) => { const s = get('SELECT * FROM sowings WHERE id=?', String(sid)); must(s, 'Sowing not found', 404); return s }

  route('GET', '/api/year', 'staff', () => ({ today: today(), frost: setting('frost'), crops: all('SELECT * FROM crops ORDER BY name'), library: LIBRARY.map((l) => l[0]), sowings: sowings() }))
  route('POST', '/api/frost', 'staff', ({ body, user }) => tx(() => { const d = day(body.date); run("UPDATE settings SET value=? WHERE key='frost'", d.slice(5)); run('DELETE FROM sowings WHERE sown IS NULL AND date>=?', today()); for (const c of all('SELECT * FROM crops')) plan(c.id, Number(today().slice(0, 4))); audit(user.name, `moved the last frost to ${d.slice(5)}`) }))
  route('POST', '/api/crops', 'staff', ({ body }) => tx(() => { const lib = LIBRARY.find((l) => l[0] === body.library); const c = lib ? { name: lib[0], weeks: lib[1], place: lib[2], days: lib[3], every: lib[4], rounds: lib[5] } : { name: str(body.name, 'Crop', 40), weeks: int(body.weeks, 'Weeks from last frost', -20, 30), place: body.place === 'indoors' ? 'indoors' : 'outdoors', days: int(body.days, 'Days to harvest', 10, 400), every: body.every ? int(body.every, 'Every how many weeks', 1, 12) : 0, rounds: body.every ? int(body.rounds || 3, 'How many sowings', 2, 12) : 1 }; must(!get('SELECT 1 FROM crops WHERE name=?', c.name), 'Already on the list', 409); const i = id(); run('INSERT INTO crops VALUES(?,?,?,?,?,?,?)', i, c.name, c.weeks, c.place, c.days, c.every, c.rounds); plan(i, Number(today().slice(0, 4))) }))
  route('POST', '/api/years', 'staff', ({ body }) => tx(() => { const year = int(body.year, 'Year', 2000, 2100); for (const c of all('SELECT * FROM crops')) plan(c.id, year) }))
  route('POST', '/api/sowings/:id/sown', 'staff', ({ params, body }) => { const s = sowing(params.id); must(!s.sown, 'Already sown', 409); run('UPDATE sowings SET sown=?, seeds=?, note=? WHERE id=?', today(), body.seeds ? int(body.seeds, 'Seeds', 1, 10000) : null, text(body.note, 150), s.id) })
  route('POST', '/api/sowings/:id/up', 'staff', ({ params, body }) => { const s = sowing(params.id); must(s.sown, 'Not sown yet', 409); run('UPDATE sowings SET up=? WHERE id=?', int(body.up, 'How many came up', 0, s.seeds ?? 10000), s.id) })
  route('DELETE', '/api/crops/:id', 'staff', ({ params, user }) => { run('DELETE FROM crops WHERE id=?', params.id); audit(user.name, 'removed a crop') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'sow_this_week', description: 'What is due to be sown in the next seven days or is overdue', inputSchema: object({}), run: () => sowings().filter((s) => s.stage === 'due').map(({ name, place, date, late }) => ({ crop: name, where: place, week_of: date, overdue: late })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Seedcalendar is running: http://localhost:${await build().listen()}`)
