// Orbit Desk: assets and software licences. Seat limits that hold, renewals with
// notice dates, requests approved by the owner, and everything back from leavers.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS staff(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, left_on TEXT);
CREATE TABLE IF NOT EXISTS licences(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, vendor TEXT NOT NULL, seats INTEGER NOT NULL, cost INTEGER NOT NULL, renews TEXT NOT NULL, notice INTEGER NOT NULL, months INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS seats(licence TEXT NOT NULL REFERENCES licences(id), person TEXT NOT NULL REFERENCES staff(id), since TEXT NOT NULL, PRIMARY KEY(licence, person));
CREATE TABLE IF NOT EXISTS assets(tag TEXT PRIMARY KEY, kind TEXT NOT NULL, serial TEXT NOT NULL DEFAULT '', bought TEXT, holder TEXT, state TEXT NOT NULL DEFAULT 'in stock');
CREATE TABLE IF NOT EXISTS history(asset TEXT NOT NULL, at TEXT NOT NULL, what TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, person TEXT NOT NULL, licence TEXT NOT NULL, why TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'requested', answer TEXT NOT NULL DEFAULT '', date TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'orbit-desk', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3093), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Meridian Studio', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())
  const addMonths = (date, m) => { const d = new Date(date + 'T12:00:00Z'), dom = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + m); if (d.getUTCDate() !== dom) d.setUTCDate(0); return d.toISOString().slice(0, 10) }

  const person = (p) => { const x = get('SELECT * FROM staff WHERE id=? AND left_on IS NULL', String(p)); must(x, 'Person not found', 404); return x }
  const licence = (l) => { const x = get('SELECT * FROM licences WHERE id=?', String(l)); must(x, 'Licence not found', 404); return x }
  const asset = (t) => { const x = get('SELECT * FROM assets WHERE tag=?', String(t).toUpperCase()); must(x, 'Asset not found', 404); return x }
  const note = (tag, what) => run('INSERT INTO history VALUES(?,?,?)', tag, today(), what)
  const shape = (l) => { const holders = all('SELECT s.id, s.name, x.since FROM seats x JOIN staff s ON s.id=x.person WHERE x.licence=? ORDER BY s.name', l.id); const decide = addDays(l.renews, -l.notice); return { ...l, used: holders.length, holders, decideBy: decide, status: l.state === 'retired' ? 'retired' : decide <= today() ? 'renewing' : 'assigned', unused: l.seats - holders.length, yearly: Math.round(l.cost * 12 / l.months) } }
  const licences = () => all("SELECT * FROM licences ORDER BY state='retired', renews").map(shape)

  const assign = (lid, pid, user) => tx(() => { const l = licence(lid), p = person(pid); must(l.state === 'active', 'That licence is retired', 409); must(!get('SELECT 1 FROM seats WHERE licence=? AND person=?', l.id, p.id), `${p.name} already has it`, 409); must(shape(l).used < l.seats, `All ${l.seats} seats are taken`, 409); run('INSERT INTO seats VALUES(?,?,?)', l.id, p.id, today()); run("UPDATE requests SET state='assigned' WHERE person=? AND licence=? AND state='requested'", p.id, l.id); audit(user.name, `gave ${p.name} a ${l.name} seat`) })
  const release = (lid, pid, user) => { const r = run('DELETE FROM seats WHERE licence=? AND person=?', String(lid), String(pid)); must(r.changes, 'No such seat', 404); audit(user.name, 'released a seat') }
  const renew = (lid, b, user) => tx(() => { const l = licence(lid); must(l.state === 'active', 'Retired', 409); const seats = int(b.seats ?? l.seats, 'Seats', 1, 10000); must(seats >= shape(l).used, 'Release some seats first', 409); run('UPDATE licences SET renews=?, seats=?, cost=? WHERE id=?', addMonths(l.renews, l.months), seats, int(b.cost ?? l.cost, 'Cost', 0, 1e10), l.id); audit(user.name, `renewed ${l.name}`); emit('licence.renewed', { name: l.name, seats }) })
  const retire = (lid, user) => tx(() => { const l = licence(lid); run("UPDATE licences SET state='retired' WHERE id=?", l.id); run('DELETE FROM seats WHERE licence=?', l.id); audit(user.name, `retired ${l.name}`) })
  const move = (tag, b, user) => tx(() => {
    const a = asset(tag); must(a.state !== 'retired', 'That asset is retired', 409)
    if (b.action === 'give') { must(!a.holder, 'Take it back first', 409); const p = person(b.person); run("UPDATE assets SET holder=?, state='assigned' WHERE tag=?", p.id, a.tag); note(a.tag, `given to ${p.name} by ${user.name}`) }
    else if (b.action === 'take') { must(a.holder, 'Nobody has it', 409); run("UPDATE assets SET holder=NULL, state='in stock' WHERE tag=?", a.tag); note(a.tag, `returned (${str(b.condition, 'Condition', 200)}) to ${user.name}`) }
    else { must(b.action === 'retire', 'Unknown action'); must(!a.holder, 'Take it back first', 409); run("UPDATE assets SET state='retired' WHERE tag=?", a.tag); note(a.tag, `retired: ${str(b.condition, 'Reason', 200)}`) }
  })
  // Leaving frees every seat at once; hardware stays listed until handed back.
  const leave = (pid, user) => tx(() => { const p = person(pid); const freed = run('DELETE FROM seats WHERE person=?', p.id).changes; run("UPDATE requests SET state='declined', answer='Left' WHERE person=? AND state='requested'", p.id); run('UPDATE staff SET left_on=?, token=? WHERE id=?', today(), id() + id(), p.id); const owed = all('SELECT tag, kind FROM assets WHERE holder=?', p.id); audit(user.name, `${p.name} left: ${freed} seat(s) freed, ${owed.length} item(s) to collect`); emit('staff.left', { name: p.name, toCollect: owed.map((a) => a.tag) }); return { freed, collect: owed } })
  const toCollect = () => all('SELECT a.tag, a.kind, s.name, s.left_on FROM assets a JOIN staff s ON s.id=a.holder WHERE s.left_on IS NOT NULL ORDER BY s.left_on')

  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), licences: licences(), people: all('SELECT * FROM staff WHERE left_on IS NULL ORDER BY name'), assets: all('SELECT a.*, s.name holder_name FROM assets a LEFT JOIN staff s ON s.id=a.holder ORDER BY tag'), requests: all("SELECT r.*, s.name person_name, l.name licence_name FROM requests r JOIN staff s ON s.id=r.person JOIN licences l ON l.id=r.licence WHERE r.state='requested' ORDER BY date"), collect: toCollect() }))
  route('GET', '/api/assets/:tag/history', 'staff', ({ params }) => all('SELECT at, what FROM history WHERE asset=? ORDER BY rowid DESC', asset(params.tag).tag))
  route('POST', '/api/team', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM staff WHERE email=?', to), 'Already added', 409); run('INSERT INTO staff(id,token,name,email) VALUES(?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), to) })
  route('POST', '/api/team/:id/leave', 'owner', ({ params, user }) => leave(params.id, user))
  route('POST', '/api/licences', 'owner', ({ body }) => { const name = str(body.name, 'Name', 80); must(!get('SELECT 1 FROM licences WHERE name=?', name), 'Already listed', 409); run('INSERT INTO licences(id,name,vendor,seats,cost,renews,notice,months) VALUES(?,?,?,?,?,?,?,?)', id(), name, str(body.vendor, 'Vendor', 80), int(body.seats, 'Seats', 1, 10000), int(body.cost, 'Cost each renewal', 0, 1e10), day(body.renews), int(body.notice ?? 30, 'Notice days', 0, 365), int(body.months ?? 12, 'Months', 1, 60)) })
  route('POST', '/api/licences/:id/assign', 'staff', ({ params, body, user }) => assign(params.id, body.person, user))
  route('POST', '/api/licences/:id/release', 'staff', ({ params, body, user }) => release(params.id, body.person, user))
  route('POST', '/api/licences/:id/renew', 'owner', ({ params, body, user }) => renew(params.id, body, user))
  route('POST', '/api/licences/:id/retire', 'owner', ({ params, user }) => retire(params.id, user))
  route('POST', '/api/assets', 'staff', ({ body }) => { const tag = str(body.tag, 'Tag', 20).toUpperCase(); must(!get('SELECT 1 FROM assets WHERE tag=?', tag), 'That tag is used', 409); run('INSERT INTO assets(tag,kind,serial,bought) VALUES(?,?,?,?)', tag, str(body.kind, 'What it is', 80), text(body.serial, 60), body.bought ? day(body.bought) : null); note(tag, 'added') })
  route('POST', '/api/assets/:tag', 'staff', ({ params, body, user }) => move(params.tag, body, user))
  route('POST', '/api/requests/:id', 'owner', ({ params, body, user }) => { const r = get("SELECT * FROM requests WHERE id=? AND state='requested'", params.id); must(r, 'Already answered', 409); if (body.approve) assign(r.licence, r.person, user); else run("UPDATE requests SET state='declined', answer=? WHERE id=?", str(body.answer, 'Why not', 300), r.id) })

  const byToken = (t) => { const p = get('SELECT * FROM staff WHERE token=? AND left_on IS NULL', t); must(p, 'That link does not work', 404); return p }
  const mine = (p) => ({ company: setting('company'), name: p.name, software: all('SELECT l.name FROM seats x JOIN licences l ON l.id=x.licence WHERE x.person=?', p.id).map((x) => x.name), kit: all('SELECT tag, kind FROM assets WHERE holder=?', p.id), available: all("SELECT id, name FROM licences WHERE state='active' AND id NOT IN (SELECT licence FROM seats WHERE person=?) ORDER BY name", p.id), requests: all('SELECT l.name, r.state, r.answer, r.date FROM requests r JOIN licences l ON l.id=r.licence WHERE person=? ORDER BY r.rowid DESC', p.id) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 15); const p = byToken(params.token); const l = licence(body.licence); must(l.state === 'active', 'Not available', 409); must(!get("SELECT 1 FROM requests WHERE person=? AND licence=? AND state='requested'", p.id, l.id) && !get('SELECT 1 FROM seats WHERE person=? AND licence=?', p.id, l.id), 'Already asked or assigned', 409); run('INSERT INTO requests(id,person,licence,why,date) VALUES(?,?,?,?,?)', id(), p.id, l.id, str(body.why, 'What you need it for', 300), today()); return mine(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'licences', description: 'Licences with seats used, renewal date and yearly cost (cents)', inputSchema: object({}), run: () => licences().map((l) => ({ name: l.name, used: l.used, seats: l.seats, renews: l.renews, decideBy: l.decideBy, status: l.status, yearly: l.yearly })) },
    { name: 'to_collect', description: 'Equipment still held by people who have left', inputSchema: object({}), run: () => toCollect() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Orbit Desk is running: http://localhost:${await build().listen()}`)
