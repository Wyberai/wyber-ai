// Surfcheck: swell, tide and the morning call. Your spots and what each one
// likes, today's readings typed in, a rating worked out against those likes, the
// dawn call for your crew and a record of sessions.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, min_cm INTEGER NOT NULL, max_cm INTEGER NOT NULL, min_period INTEGER NOT NULL, offshore TEXT NOT NULL, tide TEXT NOT NULL, hazards TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS checks(spot TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE, date TEXT NOT NULL, cm INTEGER NOT NULL, period INTEGER NOT NULL, wind TEXT NOT NULL, knots INTEGER NOT NULL, tide TEXT NOT NULL, call TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY(spot, date));
CREATE TABLE IF NOT EXISTS going(spot TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE, date TEXT NOT NULL, person TEXT NOT NULL, PRIMARY KEY(spot, date, person));
CREATE TABLE IF NOT EXISTS surfs(id TEXT PRIMARY KEY, person TEXT NOT NULL, spot TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE, date TEXT NOT NULL, minutes INTEGER NOT NULL, stars INTEGER NOT NULL, note TEXT NOT NULL);
`
const WINDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const TIDES = ['low', 'mid', 'high']
// Four things to like: size, period, wind and tide. The rating is how many of
// them the spot gets, out of five stars.
export function rate(spot, c) {
  const size = c.cm >= spot.min_cm && c.cm <= spot.max_cm
  const period = c.period >= spot.min_period
  const apart = Math.abs(WINDS.indexOf(c.wind) - WINDS.indexOf(spot.offshore))
  const wind = c.knots <= 6 || (Math.min(apart, 8 - apart) <= 1 && c.knots <= 20)
  const tide = spot.tide === 'any' || spot.tide === c.tide
  const why = [!size && (c.cm < spot.min_cm ? 'too small' : 'too big'), !period && 'short period', !wind && 'wrong wind', !tide && 'wrong tide'].filter(Boolean)
  return { stars: size ? 1 + [size, period, wind, tide].filter(Boolean).length : Math.min(2, [period, wind, tide].filter(Boolean).length), why }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'surfcheck', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3276), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { crew: 'Surfcheck' }) })
  const { route, all, get, run, tx, now } = app
  const { setting } = common(app, { editable: ['crew'], onRemove: (pid) => { run('DELETE FROM going WHERE person=?', pid); run('DELETE FROM surfs WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const spot = (sid) => { const s = get('SELECT * FROM spots WHERE id=?', String(sid)); must(s, 'Spot not found', 404); return s }
  const date = (v) => { const d = v ? day(v) : today(); must(d >= today() && d <= addDays(today(), 3), 'Today or the next three days'); return d }
  const spots = (d, pid) => all('SELECT * FROM spots ORDER BY name').map((s) => { const c = get('SELECT * FROM checks WHERE spot=? AND date=?', s.id, d); const who = all('SELECT u.name, g.person FROM going g JOIN users u ON u.id=g.person WHERE g.spot=? AND g.date=?', s.id, d); const mine = who.some((w) => w.person === pid); return { ...s, check: c ? { ...c, ...rate(s, c) } : null, crew: who.map((w) => w.name), mine, stage: get('SELECT 1 FROM surfs WHERE spot=? AND date=? AND person=?', s.id, d, pid) ? 'surfed' : mine ? 'going' : 'watching' } }).sort((a, b) => (b.check?.stars ?? -1) - (a.check?.stars ?? -1))
  const addSpot = (b) => { const name = str(b.name, 'Spot', 50); must(!get('SELECT 1 FROM spots WHERE name=?', name), 'Already there', 409); const min = int(b.min_cm, 'Smallest that works, cm', 10, 1000), max = int(b.max_cm, 'Biggest that works, cm', 20, 2000); must(max > min, 'Biggest must be above smallest'); must(WINDS.includes(b.offshore), 'Which wind is offshore?'); run('INSERT INTO spots VALUES(?,?,?,?,?,?,?,?)', id(), name, min, max, int(b.min_period || 8, 'Period', 3, 30), b.offshore, TIDES.includes(b.tide) ? b.tide : 'any', text(b.hazards, 150)) }
  const check = (sid, b, user) => { const s = spot(sid); must(WINDS.includes(b.wind), 'Wind direction?'); must(TIDES.includes(b.tide), 'Tide?'); run('INSERT INTO checks VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(spot,date) DO UPDATE SET cm=excluded.cm, period=excluded.period, wind=excluded.wind, knots=excluded.knots, tide=excluded.tide, call=excluded.call, who=excluded.who', s.id, date(b.date), int(Math.round(Number(b.cm)), 'Swell, cm', 0, 2000), int(b.period, 'Period, seconds', 1, 30), b.wind, int(b.knots, 'Wind, knots', 0, 100), b.tide, text(b.call, 150), user.name) }
  const toggle = (sid, b, user) => tx(() => { const s = spot(sid), d = date(b.date); if (!run('DELETE FROM going WHERE spot=? AND date=? AND person=?', s.id, d, user.id).changes) run('INSERT INTO going VALUES(?,?,?)', s.id, d, user.id) })
  const surfed = (sid, b, user) => { const s = spot(sid); const d = b.date ? day(b.date) : today(); must(d <= today(), 'That day has not come'); run('INSERT INTO surfs VALUES(?,?,?,?,?,?,?)', id(), user.id, s.id, d, int(b.minutes, 'Minutes', 5, 600), int(b.stars, 'Stars', 1, 5), text(b.note, 150)) }

  route('GET', '/api/surf', 'staff', ({ query, user }) => { const d = date(query.date); return { today: today(), date: d, winds: WINDS, tides: TIDES, spots: spots(d, user.id), sessions: all('SELECT s.*, p.name spot_name FROM surfs s JOIN spots p ON p.id=s.spot WHERE s.person=? ORDER BY s.date DESC, s.rowid DESC LIMIT 20', user.id) } })
  route('POST', '/api/spots', 'staff', ({ body }) => addSpot(body))
  route('POST', '/api/spots/:id/check', 'staff', ({ params, body, user }) => check(params.id, body, user))
  route('POST', '/api/spots/:id/going', 'staff', ({ params, body, user }) => toggle(params.id, body, user))
  route('POST', '/api/spots/:id/surfed', 'staff', ({ params, body, user }) => surfed(params.id, body, user))
  route('DELETE', '/api/spots/:id', 'owner', ({ params }) => { run('DELETE FROM spots WHERE id=?', spot(params.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'dawn_call', description: 'Today’s spots rated from the readings the crew entered. Not a forecast or a safety check.', inputSchema: object({}), run: () => spots(today(), '').map((s) => ({ spot: s.name, stars: s.check?.stars ?? null, against: s.check?.why ?? [], call: s.check?.call || null, going: s.crew, hazards: s.hazards || null })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Surfcheck is running: http://localhost:${await build().listen()}`)
