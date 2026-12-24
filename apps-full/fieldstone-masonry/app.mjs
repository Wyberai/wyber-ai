// Fieldstone Masonry: walls that look like they were always there. A site visit,
// stone and lime estimate from the sizes, a sample panel the customer approves
// before the rest is built, stage payments, and no lime work in a frost.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, work TEXT NOT NULL, about TEXT NOT NULL, visit TEXT, stone TEXT NOT NULL DEFAULT '', estimate TEXT, price INTEGER, state TEXT NOT NULL DEFAULT 'enquiry', panel TEXT NOT NULL DEFAULT '', panel_note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stages(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL, amount INTEGER NOT NULL, done TEXT, paid TEXT);
CREATE TABLE IF NOT EXISTS diary(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, date TEXT NOT NULL, low INTEGER NOT NULL, note TEXT NOT NULL, PRIMARY KEY(project, date));
`
export const WORK = ['Dry stone wall', 'Lime repointing', 'Chimney rebuild', 'Garden steps', 'Hearth', 'Lintel repair', 'Gate piers', 'Workshop day']
const COLD = 5
// Tonnes of stone and bags of lime from the face area in square metres.
export function estimate(work, length, height) {
  const area = Math.round(length * height * 10) / 10
  if (work === 'Dry stone wall') return { area, tonnes: Math.ceil(area * 1.2), lime: 0, sand: 0 }
  if (work === 'Lime repointing') return { area, tonnes: 0, lime: Math.ceil(area / 4), sand: Math.ceil(area / 4 * 3) }
  return { area, tonnes: Math.ceil(area * .6), lime: Math.ceil(area / 1.5), sand: Math.ceil(area * 2) }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fieldstone-masonry', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3391), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Fieldstone Masonry', currency: 'GBP', phone: '01234 000000', sequence: '200' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const project = (pid) => { const p = get('SELECT * FROM projects WHERE id=?', String(pid)); must(p, 'Not found', 404); return p }
  const stages = (p) => all('SELECT id,name,amount,done,paid FROM stages WHERE project=? ORDER BY rowid', p.id)
  const diary = (p) => all('SELECT date, low, note FROM diary WHERE project=? ORDER BY date DESC', p.id)
  const enquire = (b) => tx(() => { must(WORK.includes(b.work), 'What sort of work?'); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email); run('INSERT INTO projects(id,token,ref,name,email,phone,address,work,about,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, `FM-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.work, str(b.about, 'Tell us about the stonework', 800), now().getTime()); notify(mail, `FM-${seq}: we will arrange a visit`, `/?stone=${token}`); emit('enquiry.new', { work: b.work }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = project(pid); must(!['finished', 'dropped'].includes(p.state), 'Closed', 409)
    if (b.what === 'visit') { must(['enquiry', 'visit'].includes(p.state), 'Already priced', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run("UPDATE projects SET visit=?, state='visit' WHERE id=?", date, p.id); notify(p.email, `We will look at the stone on ${date}`, 'No need to do anything first.') }
    else if (b.what === 'price') { must(['visit', 'quoted'].includes(p.state) && p.visit <= today(), 'Visit first', 409); const l = Number(b.length), hgt = Number(b.height); must(l > 0 && l <= 500 && hgt > 0 && hgt <= 15, 'Length and height in metres'); const price = int(b.price, 'Price', 1000, 1e8); run("UPDATE projects SET stone=?, estimate=?, price=?, state='quoted' WHERE id=?", str(b.stone, 'Which stone', 120), JSON.stringify(estimate(p.work, l, hgt)), price, p.id); run('DELETE FROM stages WHERE project=?', p.id); const deposit = Math.round(price * .25), panel = Math.round(price * .25); for (const [name, amount] of [['Stone and deposit', deposit], ['Sample panel approved', panel], ['Built and pointed', price - deposit - panel]]) run('INSERT INTO stages(id,project,name,amount) VALUES(?,?,?,?)', id(), p.id, name, amount); notify(p.email, 'Your price', 'See it on your page.') }
    else if (b.what === 'panel') { must(p.state === 'accepted' || p.state === 'panel', 'Waiting for the customer to accept', 409); must(stages(p)[0].paid, 'The deposit buys the stone', 409); run("UPDATE projects SET panel=?, panel_note='', state='panel' WHERE id=?", str(b.note, 'Describe the panel', 500), p.id); notify(p.email, 'Your sample panel is ready', 'Come and look, then approve or ask for changes.') }
    else if (b.what === 'day') { must(p.state === 'building', 'Not building yet', 409); const low = int(b.low, 'Lowest temperature', -30, 45); must(!JSON.parse(p.estimate).lime || low >= COLD, `Too cold for lime at ${low}°. Cover up and wait.`, 409); run('INSERT INTO diary VALUES(?,?,?,?) ON CONFLICT(project,date) DO UPDATE SET low=excluded.low, note=excluded.note', p.id, today(), low, str(b.note, 'What was built', 500)) }
    else if (b.what === 'built') { must(p.state === 'building' && diary(p).length, 'Nothing in the diary yet', 409); run("UPDATE stages SET done=? WHERE id=?", today(), stages(p)[2].id); run("UPDATE projects SET state='built' WHERE id=?", p.id); notify(p.email, 'Built', 'The last stage is due.') }
    else if (b.what === 'paid') { const list = stages(p), i = list.findIndex((x) => x.id === b.stage), s = list[i]; must(s && !s.paid, 'Nothing to take', 409); must(i === 0 ? p.state !== 'quoted' : s.done, 'That stage is not reached', 409); run('UPDATE stages SET paid=?, done=COALESCE(done,?) WHERE id=?', today(), today(), s.id); if (p.state === 'built' && stages(p).every((x) => x.paid)) run("UPDATE projects SET state='finished' WHERE id=?", p.id) }
    else { must(b.what === 'drop' && !stages(p).some((s) => s.paid), 'Money has been taken', 409); run("UPDATE projects SET state='dropped' WHERE id=?", p.id) }
    audit(user.name, `${b.what} ${p.ref}`)
  })
  const own = (token) => { const p = get('SELECT * FROM projects WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), ref: p.ref, work: p.work, address: p.address, state: p.state, visit: p.visit, stone: p.stone, estimate: p.estimate && JSON.parse(p.estimate), price: p.price, panel: p.panel, panelNote: p.panel_note, stages: stages(p).map(({ id: _i, ...s }) => s), diary: diary(p) })
  const answer = (p, b) => tx(() => {
    if (b.what === 'accept') { must(p.state === 'quoted', 'Nothing to accept', 409); run("UPDATE projects SET state='accepted' WHERE id=?", p.id); emit('quote.accepted', { ref: p.ref }) }
    else if (b.what === 'approve') { must(p.state === 'panel' && !p.panel_note, 'No panel to approve', 409); run("UPDATE projects SET state='building' WHERE id=?", p.id); run('UPDATE stages SET done=? WHERE id=?', today(), stages(p)[1].id); emit('panel.approved', { ref: p.ref }) }
    else { must(b.what === 'change' && p.state === 'panel', 'Unknown action', 409); run('UPDATE projects SET panel_note=? WHERE id=?', str(b.note, 'What should change', 500), p.id); emit('panel.changes', { ref: p.ref }) }
  })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), work: WORK }))
  route('POST', '/api/public/enquiries', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/project/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/project/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); answer(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), projects: all("SELECT * FROM projects WHERE state<>'dropped' ORDER BY state='finished', at").map(({ token, ...p }) => ({ ...p, estimate: p.estimate && JSON.parse(p.estimate), stages: stages(p), diary: diary(p) })) }))
  route('POST', '/api/projects/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'materials_estimate', description: 'Stone and lime for a length and height in metres', inputSchema: object({ work: { type: 'string', enum: WORK }, length: { type: 'number' }, height: { type: 'number' } }, ['work', 'length', 'height']), run: (a) => { must(WORK.includes(a.work) && a.length > 0 && a.height > 0, 'Check the work and sizes'); return estimate(a.work, a.length, a.height) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fieldstone Masonry is running: http://localhost:${await build().listen()}`)
