// Fernhill Landscaping: gardens that survive a real week. A visit, a survey of
// soil and shade, a priced design the client accepts or sends back, stages paid
// as they are finished, and a month-by-month care list for what was planted.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS gardens(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, want TEXT NOT NULL, hours INTEGER NOT NULL, visit TEXT NOT NULL, soil TEXT NOT NULL DEFAULT '', shade TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'visit', version INTEGER NOT NULL DEFAULT 0, design TEXT NOT NULL DEFAULT '', comment TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS stages(id TEXT PRIMARY KEY, garden TEXT NOT NULL REFERENCES gardens(id) ON DELETE CASCADE, name TEXT NOT NULL, price INTEGER NOT NULL, done TEXT, paid TEXT);
CREATE TABLE IF NOT EXISTS plants(id TEXT PRIMARY KEY, garden TEXT NOT NULL REFERENCES gardens(id) ON DELETE CASCADE, name TEXT NOT NULL, count INTEGER NOT NULL);
`
export const SOILS = ['Clay', 'Loam', 'Sand', 'Chalk']
export const SHADES = ['Full sun', 'Part shade', 'Deep shade']
// What each plant will put up with, and the months it wants attention.
export const PLANTS = {
  Lavender: { soil: ['Loam', 'Sand', 'Chalk'], shade: ['Full sun'], care: { 8: 'Trim after flowering, not into old wood' } },
  Hydrangea: { soil: ['Clay', 'Loam'], shade: ['Part shade'], care: { 3: 'Cut old flower heads to a fat bud', 7: 'Water deeply in dry weeks' } },
  Fern: { soil: ['Clay', 'Loam'], shade: ['Part shade', 'Deep shade'], care: { 3: 'Remove last year’s fronds' } },
  Hosta: { soil: ['Clay', 'Loam'], shade: ['Part shade', 'Deep shade'], care: { 4: 'Watch for slugs', 11: 'Clear dead leaves' } },
  Geranium: { soil: ['Clay', 'Loam', 'Sand', 'Chalk'], shade: ['Full sun', 'Part shade'], care: { 6: 'Cut back hard for a second flush' } },
  Rosemary: { soil: ['Loam', 'Sand', 'Chalk'], shade: ['Full sun'], care: { 5: 'Light trim' } },
  Dogwood: { soil: ['Clay', 'Loam'], shade: ['Full sun', 'Part shade'], care: { 3: 'Cut stems low for winter colour' } },
  Box: { soil: ['Loam', 'Chalk', 'Clay'], shade: ['Full sun', 'Part shade', 'Deep shade'], care: { 5: 'Clip', 9: 'Check for caterpillars' } },
}
export const suits = (name, soil, shade) => !!PLANTS[name] && PLANTS[name].soil.includes(soil) && PLANTS[name].shade.includes(shade)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fernhill-landscaping', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3319), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Fernhill Landscaping', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const visits = () => { const out = []; for (let i = 3; out.length < 10 && i < 60; i++) { const d = addDays(today(), i); if ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue; if (get('SELECT COUNT(*) n FROM gardens WHERE visit=?', d).n < 2) out.push(d) } return out }
  const garden = (gid) => { const g = get('SELECT * FROM gardens WHERE id=?', String(gid)); must(g, 'Garden not found', 404); return g }
  const view = (g) => { const { token, ...rest } = g; return { ...rest, stages: all('SELECT * FROM stages WHERE garden=? ORDER BY rowid', g.id), plants: all('SELECT * FROM plants WHERE garden=? ORDER BY rowid', g.id) } }
  const care = (gid) => { const names = all('SELECT name FROM plants WHERE garden=?', gid).map((p) => p.name); const m = Number(today().slice(5, 7)); return [0, 1, 2].map((i) => { const month = ((m - 1 + i) % 12) + 1; return { month, jobs: names.flatMap((n) => (PLANTS[n].care[month] ? [{ plant: n, what: PLANTS[n].care[month] }] : [])) } }) }
  const book = (b) => tx(() => { must(visits().includes(b.visit), 'That day has filled', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO gardens(id,token,name,email,phone,address,want,hours,visit) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), str(b.want, 'What you want from it', 600), int(b.hours, 'Hours a week', 0, 40), b.visit); notify(mail, `We will walk the garden on ${b.visit}`, 'No need to tidy it first.'); emit('visit.booked', { date: b.visit }); return { token } })
  const survey = (g, b) => { must(['visit', 'survey', 'design', 'changes'].includes(g.state), 'Work has been agreed', 409); must(SOILS.includes(b.soil) && SHADES.includes(b.shade), 'Soil and shade'); run("UPDATE gardens SET soil=?, shade=?, size=?, state=CASE WHEN state='visit' THEN 'survey' ELSE state END WHERE id=?", b.soil, b.shade, int(b.size, 'Square metres', 1, 100000), g.id) }
  const plant = (g, b) => { must(g.soil, 'Survey the garden first', 409); must(PLANTS[b.name], 'Unknown plant'); must(suits(b.name, g.soil, g.shade), `${b.name} will not thrive in ${g.soil.toLowerCase()} and ${g.shade.toLowerCase()}`, 409); run('INSERT INTO plants VALUES(?,?,?,?)', id(), g.id, b.name, int(b.count, 'How many', 1, 500)) }
  // A design is a description and priced stages; each send is a new version.
  const design = (g, b) => {
    must(['survey', 'design', 'changes'].includes(g.state), g.state === 'visit' ? 'Survey the garden first' : 'Already agreed', 409)
    const lines = String(b.stages ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^(.+?)\s+(\d+(?:\.\d{1,2})?)$/.exec(l); must(m, `Put the price at the end: ${l}`); return [m[1].slice(0, 120), Math.round(Number(m[2]) * 100)] })
    must(lines.length && lines.length <= 12, 'List the stages')
    run('DELETE FROM stages WHERE garden=?', g.id)
    for (const [n, p] of lines) run('INSERT INTO stages(id,garden,name,price) VALUES(?,?,?,?)', id(), g.id, n, p)
    run("UPDATE gardens SET state='design', version=version+1, design=?, comment='' WHERE id=?", str(b.design, 'Describe the design', 4000), g.id)
    notify(g.email, 'Your garden design', 'Accept it or tell us what to change.')
  }
  const staff = (gid, b, user) => tx(() => {
    const g = garden(gid)
    if (b.what === 'survey') survey(g, b)
    else if (b.what === 'plant') plant(g, b)
    else if (b.what === 'unplant') run('DELETE FROM plants WHERE id=? AND garden=?', String(b.plant), g.id)
    else if (b.what === 'design') design(g, b)
    else if (b.what === 'stage' || b.what === 'paid') {
      const s = get('SELECT * FROM stages WHERE id=? AND garden=?', String(b.stage), g.id); must(s && g.state === 'building', 'Not being built', 409)
      if (b.what === 'paid') { must(s.done, 'Not finished yet', 409); run('UPDATE stages SET paid=? WHERE id=?', today(), s.id) }
      else { must(!s.done, 'Already done', 409); run('UPDATE stages SET done=? WHERE id=?', today(), s.id); notify(g.email, `${s.name} is finished`, 'Payment for this stage is now due.') }
      if (!get('SELECT 1 FROM stages WHERE garden=? AND paid IS NULL', g.id)) run("UPDATE gardens SET state='planted' WHERE id=?", g.id)
    } else { must(b.what === 'close', 'Unknown action'); run("UPDATE gardens SET state='closed' WHERE id=?", g.id) }
    audit(user.name, `${b.what} ${g.address}`)
  })
  const own = (token) => { const g = get('SELECT * FROM gardens WHERE token=?', token); must(g, 'Not found', 404); return g }
  const theirs = (g) => { const { id: _, email: __, phone: ___, ...v } = view(g); return { firm: setting('firm'), call: setting('phone'), currency: setting('currency'), care: care(g.id), ...v } }

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), visits: visits() }))
  route('POST', '/api/public/gardens', 'anyone', ({ body, req }) => { limit('g:' + req.socket.remoteAddress, 8); return book(body) })
  route('GET', '/api/public/garden/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/garden/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const g = own(params.token); must(g.state === 'design', 'There is no design to answer', 409); must(int(body.version, 'Version', 1, 999) === g.version, 'We have sent a newer design. Reload the page.', 409); if (body.accept) { run("UPDATE gardens SET state='building' WHERE id=?", g.id); emit('design.accepted', {}) } else run("UPDATE gardens SET state='changes', comment=? WHERE id=?", str(body.comment, 'What should change', 1000), g.id); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), soils: SOILS, shades: SHADES, plants: Object.keys(PLANTS), gardens: all("SELECT * FROM gardens WHERE state<>'closed' ORDER BY visit").map(view) }))
  route('POST', '/api/gardens/:id', 'staff', ({ params, body, user }) => staff(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'plants_that_suit', description: 'Which plants will thrive in a given soil and shade', inputSchema: object({ soil: { type: 'string', enum: SOILS }, shade: { type: 'string', enum: SHADES } }, ['soil', 'shade']), run: (a) => Object.keys(PLANTS).filter((n) => suits(n, a.soil, a.shade)) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fernhill Landscaping is running: http://localhost:${await build().listen()}`)
