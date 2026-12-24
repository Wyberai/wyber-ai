// Meridian Solar: know what your roof can really do. A yield estimate with its
// assumptions on show, including a plain "not worth it", then survey, a written
// proposal, installation milestones and monthly generation against the promise.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, facing TEXT NOT NULL, pitch INTEGER NOT NULL, shade TEXT NOT NULL, panels INTEGER NOT NULL, battery INTEGER NOT NULL, survey TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'survey', price INTEGER, yearly INTEGER, proposal TEXT NOT NULL DEFAULT '', installed TEXT);
CREATE TABLE IF NOT EXISTS steps_(home TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, n INTEGER NOT NULL, name TEXT NOT NULL, done TEXT, PRIMARY KEY(home, n));
CREATE TABLE IF NOT EXISTS readings(home TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, month TEXT NOT NULL, kwh INTEGER NOT NULL, PRIMARY KEY(home, month));
`
export const FACING = { South: 1, 'South east': 0.95, 'South west': 0.95, East: 0.83, West: 0.83, North: 0.58 }
export const SHADE = { None: 1, 'A little': 0.9, 'Quite a lot': 0.7 }
const PANEL_KW = 0.43
// Share of a year's output by month in a northern climate.
export const MONTHS = [0.03, 0.05, 0.08, 0.11, 0.13, 0.13, 0.13, 0.12, 0.09, 0.07, 0.04, 0.02]
const INSTALL = ['Network approval', 'Scaffold up', 'Panels fitted', 'Electrics and testing', 'Certificate and handover']
export function estimate(b, perKw = 900, unit = 25) {
  must(FACING[b.facing] && SHADE[b.shade], 'Tell us which way it faces and how shaded it is')
  const panels = int(b.panels, 'Panels', 4, 40), pitch = int(b.pitch, 'Pitch', 0, 60)
  const tilt = pitch >= 25 && pitch <= 45 ? 1 : pitch < 10 ? 0.88 : 0.95
  const kw = Math.round(panels * PANEL_KW * 100) / 100
  const yearly = Math.round(kw * perKw * FACING[b.facing] * SHADE[b.shade] * tilt)
  const price = 160000 + panels * 42000 + (b.battery ? 380000 : 0)
  // Value if a battery lets you use more of it yourself.
  const saving = Math.round(yearly * unit * (b.battery ? 0.75 : 0.5))
  const years = saving ? Math.round((price / saving) * 10) / 10 : null
  return { kw, yearly, price, saving, years, worth: years !== null && years <= 15 }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'meridian-solar', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3323), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Meridian Solar', currency: 'GBP', perkw: '900', unit: '25' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'perkw', 'unit'] })
  const today = () => isoDay(now())
  const calc = (b) => estimate(b, Number(setting('perkw')), Number(setting('unit')))
  const surveys = () => { const out = []; for (let i = 3; out.length < 10 && i < 60; i++) { const d = addDays(today(), i); if ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue; if (get('SELECT COUNT(*) n FROM homes WHERE survey=?', d).n < 2) out.push(d) } return out }
  const home = (hid) => { const x = get('SELECT * FROM homes WHERE id=?', String(hid)); must(x, 'Not found', 404); return x }
  // Each month's reading against what was promised for that month.
  const output = (x) => all('SELECT month, kwh FROM readings WHERE home=? ORDER BY month', x.id).map((r) => ({ ...r, expected: Math.round(x.yearly * MONTHS[Number(r.month.slice(5)) - 1]) }))
  const behind = (x) => { const r = output(x).slice(-3); return r.length === 3 && r.reduce((n, m) => n + m.kwh, 0) < 0.8 * r.reduce((n, m) => n + m.expected, 0) }
  const view = (x) => { const { token, ...rest } = x; return { ...rest, steps: all('SELECT n, name, done FROM steps_ WHERE home=? ORDER BY n', x.id), output: output(x), behind: behind(x), estimate: calc({ ...x, battery: !!x.battery }) } }
  const request = (b) => tx(() => { const e = calc(b); must(surveys().includes(b.survey), 'That day has filled', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO homes(id,token,name,email,phone,address,facing,pitch,shade,panels,battery,survey) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.facing, Number(b.pitch), b.shade, Number(b.panels), b.battery ? 1 : 0, b.survey); notify(mail, `Survey on ${b.survey}`, `Our first estimate is ${e.yearly} kWh a year. The survey checks it.`); emit('survey.booked', { date: b.survey }); return { token } })
  const move = (hid, b, user) => tx(() => {
    const x = home(hid)
    if (b.what === 'propose') { must(['survey', 'proposed'].includes(x.state), 'Already agreed', 409); run("UPDATE homes SET state='proposed', price=?, yearly=?, proposal=?, panels=? WHERE id=?", int(b.price, 'Price', 0, 1e9), int(b.yearly, 'Yearly kWh', 100, 100000), str(b.proposal, 'What you found', 2000), int(b.panels, 'Panels', 4, 40), x.id); notify(x.email, 'Your survey and price', 'Read it on your page.') }
    else if (b.what === 'advise_against') { must(['survey', 'proposed'].includes(x.state), 'Already agreed', 409); run("UPDATE homes SET state='not worth it', proposal=? WHERE id=?", str(b.proposal, 'Why', 2000), x.id); notify(x.email, 'Our honest view', 'We do not think this roof is worth it. The reasons are on your page.') }
    else if (b.what === 'step') { must(x.state === 'installing', 'Not installing', 409); const next = get('SELECT * FROM steps_ WHERE home=? AND done IS NULL ORDER BY n LIMIT 1', x.id); run('UPDATE steps_ SET done=? WHERE home=? AND n=?', today(), x.id, next.n); if (next.n === INSTALL.length - 1) run("UPDATE homes SET state='live', installed=? WHERE id=?", today(), x.id); notify(x.email, `${next.name}: done`, 'See your page.') }
    else if (b.what === 'reading') { must(x.state === 'live', 'Not generating yet', 409); must(/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month) && b.month <= today().slice(0, 7), 'Month as 2027-03'); run('INSERT INTO readings VALUES(?,?,?) ON CONFLICT(home,month) DO UPDATE SET kwh=excluded.kwh', x.id, b.month, int(b.kwh, 'kWh', 0, 20000)) }
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE homes SET state='closed' WHERE id=?", x.id) }
    audit(user.name, `${b.what} ${x.address}`)
  })
  const own = (token) => { const x = get('SELECT * FROM homes WHERE token=?', token); must(x, 'Not found', 404); return x }
  const theirs = (x) => { const { id: _, email: __, phone: ___, ...v } = view(x); return { firm: setting('firm'), currency: setting('currency'), today: today(), ...v } }

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), currency: setting('currency'), facing: Object.keys(FACING), shade: Object.keys(SHADE), perkw: Number(setting('perkw')), unit: Number(setting('unit')), surveys: surveys() }))
  route('POST', '/api/public/estimate', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 300); return calc(body) })
  route('POST', '/api/public/homes', 'anyone', ({ body, req }) => { limit('h:' + req.socket.remoteAddress, 20); return request(body) })
  route('GET', '/api/public/home/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/home/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 10); const x = own(params.token); tx(() => { must(body.what === 'accept' && x.state === 'proposed', 'There is nothing to accept', 409); run("UPDATE homes SET state='installing' WHERE id=?", x.id); INSTALL.forEach((n, i) => run('INSERT INTO steps_ VALUES(?,?,?,NULL)', x.id, i, n)); emit('proposal.accepted', {}) }); return theirs(own(params.token)) })
  route('GET', '/api/jobs', 'staff', () => ({ today: today(), currency: setting('currency'), perkw: Number(setting('perkw')), unit: Number(setting('unit')), homes: all("SELECT * FROM homes WHERE state<>'closed' ORDER BY survey").map(view) }))
  route('POST', '/api/homes/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'solar_estimate', description: 'Estimate yearly output and payback for a roof', inputSchema: object({ panels: { type: 'integer' }, facing: { type: 'string', enum: Object.keys(FACING) }, shade: { type: 'string', enum: Object.keys(SHADE) }, pitch: { type: 'integer' }, battery: { type: 'boolean' } }, ['panels', 'facing', 'shade', 'pitch']), run: (a) => calc(a) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Meridian Solar is running: http://localhost:${await build().listen()}`)
