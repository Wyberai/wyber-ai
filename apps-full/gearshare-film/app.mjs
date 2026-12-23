// Gearshare Film: production kit from people nearby. Owners list items with a
// day rate and replacement value; renters are checked once; requests are
// accepted by the owner; condition is recorded out and in; no double hire.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, area TEXT NOT NULL, verified TEXT, banned INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES members(id), name TEXT NOT NULL, kind TEXT NOT NULL, day_rate INTEGER NOT NULL, value INTEGER NOT NULL, includes TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0, UNIQUE(owner, name));
CREATE TABLE IF NOT EXISTS hires(id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, item TEXT NOT NULL REFERENCES items(id), renter TEXT NOT NULL REFERENCES members(id), starts TEXT NOT NULL, ends TEXT NOT NULL, days INTEGER NOT NULL, fee INTEGER NOT NULL, service INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', purpose TEXT NOT NULL, out_note TEXT NOT NULL DEFAULT '', in_note TEXT NOT NULL DEFAULT '', claim INTEGER NOT NULL DEFAULT 0, settled TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gearshare-film', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3179), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { site: 'Gearshare Film', currency: 'USD', service: '12', weekDays: '3' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM items').length) for (const [n, a, items] of [['Kira Sound', 'Eastside', [['Field recorder and two lavs', 'Sound', 3500, 90000, 'Recorder, 2 lavaliers, cables, case'], ['Boom kit', 'Sound', 2000, 45000, 'Shotgun mic, pole, blimp']]], ['Dario Lights', 'Docklands', [['Two LED panels', 'Lighting', 4000, 120000, '2 panels, stands, batteries, diffusers'], ['Haze machine', 'Effects', 2500, 30000, 'Machine, fluid, remote']]], ['Mo Camera', 'Old town', [['Cinema camera body', 'Camera', 12000, 450000, 'Body, 2 batteries, charger, card'], ['Prime lens set', 'Camera', 6000, 260000, '24, 35, 50, 85 mm in a case']]]]) { const mid = id(); run('INSERT INTO members(id,token,name,email,area,verified) VALUES(?,?,?,?,?,?)', mid, id() + id(), n, n.split(' ')[0].toLowerCase() + '@example.test', a, '2026-01-01'); for (const [i, k, r, v, inc] of items) run('INSERT INTO items(id,owner,name,kind,day_rate,value,includes) VALUES(?,?,?,?,?,?,?)', id(), mid, i, k, r, v, inc) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['site', 'currency', 'service', 'weekDays'] })
  const today = () => isoDay(now())
  const span = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1
  // A week is charged as a few days.
  const fee = (rate, days) => rate * (Math.floor(days / 7) * Number(setting('weekDays')) + Math.min(days % 7, Number(setting('weekDays'))))
  const busy = (iid, a, b) => !!get("SELECT 1 FROM hires WHERE item=? AND state IN ('accepted','out') AND starts<=? AND ends>=?", iid, b, a) || !!get("SELECT 1 FROM hires WHERE item=? AND state='out' AND ends<? AND ?>=?", iid, today(), b, today())
  const stage = (i) => (i.paused ? 'paused' : get("SELECT 1 FROM hires WHERE item=? AND state='out'", i.id) ? 'on job' : 'listed')
  const card = (i) => ({ id: i.id, name: i.name, kind: i.kind, day_rate: i.day_rate, value: i.value, includes: i.includes, area: i.area, owner: i.owner_name, stage: stage(i) })
  const search = (q = {}) => all('SELECT i.*, m.name owner_name, m.area FROM items i JOIN members m ON m.id=i.owner WHERE i.paused=0 AND m.banned=0 ORDER BY i.kind, i.day_rate').filter((i) => (!q.kind || i.kind === q.kind) && (!q.from || !q.to || !busy(i.id, day(q.from), day(q.to)))).map(card)

  const member = (tk) => { const m = get('SELECT * FROM members WHERE token=?', tk); must(m, 'That link does not work', 404); must(!m.banned, 'This account is closed', 403); return m }
  const join_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'You have an account: use your email link', 409); const token = id() + id(); run('INSERT INTO members(id,token,name,email,area) VALUES(?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.area, 'Area', 40)); notify(to, `Your ${setting('site')} account`, `/?me=${token}`); return { token } }
  const item = (iid) => { const i = get('SELECT * FROM items WHERE id=?', String(iid)); must(i, 'Item not found', 404); return i }
  const hire = (hid) => { const x = get('SELECT * FROM hires WHERE id=?', String(hid)); must(x, 'Hire not found', 404); return x }
  const person = (mid) => get('SELECT * FROM members WHERE id=?', mid)
  const act = (m, b) => tx(() => {
    if (b.action === 'list') { run('INSERT INTO items(id,owner,name,kind,day_rate,value,includes,paused) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner,name) DO UPDATE SET kind=excluded.kind, day_rate=excluded.day_rate, value=excluded.value, includes=excluded.includes, paused=excluded.paused', id(), m.id, str(b.name, 'Item', 80), str(b.kind, 'Kind', 30), int(b.day_rate, 'Day rate', 100, 1e7), int(b.value, 'Replacement value', 100, 1e8), str(b.includes, 'What is included', 300), b.paused ? 1 : 0); return }
    if (b.action === 'ask') { must(m.verified, 'We need to check your ID before you can hire', 403); const i = item(b.item); must(!i.paused && i.owner !== m.id && !person(i.owner).banned, 'You cannot hire that', 409); const starts = day(b.starts, 'From'), ends = day(b.ends, 'Until'); must(starts >= today() && ends >= starts && span(starts, ends) <= 60, 'Check the dates'); must(!busy(i.id, starts, ends), 'It is out on those days', 409); const days = span(starts, ends), price = fee(i.day_rate, days), ref = 'GS' + String(get('SELECT COUNT(*) n FROM hires').n + 101); run('INSERT INTO hires(id,ref,item,renter,starts,ends,days,fee,service,purpose) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), ref, i.id, m.id, starts, ends, days, price, Math.round((price * Number(setting('service'))) / 100), str(b.purpose, 'What is it for', 200)); notify(person(i.owner).email, `${ref}: ${m.name} wants your ${i.name}`, `/?me=${person(i.owner).token}`); emit('hire.asked', { ref }); return }
    const x = hire(b.hire), i = item(x.item), owner = i.owner === m.id, renter = x.renter === m.id
    must(owner || renter, 'Not yours', 404)
    const tell = (to, subject) => notify(person(to).email, `${x.ref}: ${subject}`, `/?me=${person(to).token}`)
    if (b.action === 'accept') { must(owner && x.state === 'asked', 'Nothing to accept', 409); must(!busy(i.id, x.starts, x.ends), 'You already agreed to another hire then', 409); run("UPDATE hires SET state='accepted' WHERE id=?", x.id); for (const o of all("SELECT * FROM hires WHERE item=? AND state='asked' AND starts<=? AND ends>=?", i.id, x.ends, x.starts)) { run("UPDATE hires SET state='declined' WHERE id=?", o.id); notify(person(o.renter).email, `${o.ref}: taken by someone else`, 'Try other kit.') } tell(x.renter, 'accepted') }
    else if (b.action === 'decline') { must(owner && x.state === 'asked', 'Nothing to decline', 409); run("UPDATE hires SET state='declined' WHERE id=?", x.id); tell(x.renter, 'declined') }
    else if (b.action === 'cancel') { must(['asked', 'accepted'].includes(x.state), 'It has been handed over', 409); run("UPDATE hires SET state='cancelled' WHERE id=?", x.id); tell(owner ? x.renter : i.owner, 'cancelled') }
    else if (b.action === 'out') { must(owner && x.state === 'accepted' && x.starts <= today(), 'Not ready to hand over', 409); must(!get("SELECT 1 FROM hires WHERE item=? AND state='out'", i.id), 'It has not come back yet', 409); run("UPDATE hires SET state='out', out_note=? WHERE id=?", str(b.note, 'Condition going out', 300), x.id) }
    else { must(b.action === 'in', 'Unknown action'); must(owner && x.state === 'out', 'It is not out', 409); const claim = int(b.claim || 0, 'Claim', 0, i.value); const note = str(b.note, 'Condition coming back', 300); const late = Math.max(0, span(x.ends, today()) - 1); run('UPDATE hires SET state=?, in_note=?, claim=?, fee=fee+? WHERE id=?', claim ? 'claim' : 'returned', note, claim, late * i.day_rate, x.id); tell(x.renter, claim ? 'the owner has raised a claim' : 'returned, thank you') }
  })
  const view = (m) => { const rows = (where, ...args) => all(`SELECT h.*, i.name item_name, i.owner owner_id, r.name renter_name, o.name owner_name FROM hires h JOIN items i ON i.id=h.item JOIN members r ON r.id=h.renter JOIN members o ON o.id=i.owner ${where} ORDER BY h.starts DESC LIMIT 50`, ...args); return { site: setting('site'), currency: setting('currency'), today: today(), name: m.name, verified: !!m.verified, mine: all('SELECT i.*, m.name owner_name, m.area FROM items i JOIN members m ON m.id=i.owner WHERE i.owner=?', m.id).map((i) => ({ ...card(i), paused: !!i.paused })), requests: rows('WHERE i.owner=?', m.id), hiring: rows('WHERE h.renter=?', m.id), browse: search().filter((i) => i.owner !== m.name) } }

  route('GET', '/api/hq', 'staff', () => ({ today: today(), currency: setting('currency'), members: all('SELECT id, name, email, area, verified, banned FROM members ORDER BY verified IS NOT NULL, name'), hires: all('SELECT h.*, i.name item_name, r.name renter_name, o.name owner_name FROM hires h JOIN items i ON i.id=h.item JOIN members r ON r.id=h.renter JOIN members o ON o.id=i.owner ORDER BY h.starts DESC LIMIT 200').map((x) => ({ ...x, late: x.state === 'out' && x.ends < today() })), earned: get("SELECT COALESCE(SUM(service),0) n FROM hires WHERE state IN ('returned','closed')").n }))
  route('POST', '/api/members/:id/verify', 'staff', ({ params, user }) => { const m = person(params.id); must(m && !m.verified, 'Nothing to check', 409); run('UPDATE members SET verified=? WHERE id=?', today(), m.id); notify(m.email, 'Your ID is checked', `/?me=${m.token}`); audit(user.name, `verified ${m.name}`) })
  route('POST', '/api/members/:id/ban', 'owner', ({ params, body, user }) => { const m = person(params.id); must(m, 'Member not found', 404); run('UPDATE members SET banned=? WHERE id=?', body.on ? 1 : 0, m.id); audit(user.name, `${body.on ? 'closed' : 'reopened'} ${m.name}`) })
  route('POST', '/api/hires/:id/settle', 'owner', ({ params, body, user }) => tx(() => { const x = hire(params.id); must(x.state === 'claim', 'No claim open', 409); const amount = int(body.amount, 'Agreed amount', 0, x.claim); run("UPDATE hires SET state='closed', claim=?, settled=? WHERE id=?", amount, today(), x.id); const i = item(x.item); for (const mid of [x.renter, i.owner]) notify(person(mid).email, `${x.ref}: claim decided`, `Agreed amount ${(amount / 100).toFixed(2)}.`); audit(user.name, `${x.ref} claim ${amount}`) }))

  route('GET', '/api/public/kit', 'anyone', ({ query }) => ({ site: setting('site'), currency: setting('currency'), today: today(), kinds: [...new Set(all('SELECT DISTINCT kind FROM items WHERE paused=0').map((r) => r.kind))], items: search(query) }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('gear:' + req.socket.remoteAddress, 8); return join_(body) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => view(member(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('gear2:' + req.socket.remoteAddress, 60); act(member(params.token), body); return view(member(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'find_kit', description: 'Kit free between two dates, by kind', inputSchema: object({ from: { type: 'string' }, to: { type: 'string' }, kind: { type: 'string' } }), run: (a) => search(a).map(({ id: _, ...i }) => i) },
    { name: 'overdue_and_claims', description: 'Kit not back on time and open claims', inputSchema: object({}), run: () => all("SELECT h.ref, i.name item, h.ends, h.state FROM hires h JOIN items i ON i.id=h.item WHERE (h.state='out' AND h.ends<?) OR h.state='claim'", today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gearshare Film is running: http://localhost:${await build().listen()}`)
