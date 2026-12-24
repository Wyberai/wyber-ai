// Lantern Lane Theatre Arts: every child gets a line. A free first class, terms
// joined with contacts and pick-up people, a register, and a show cast list that
// cannot be published while any child is without a line.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS groups_(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, minage INTEGER NOT NULL, maxage INTEGER NOT NULL, places INTEGER NOT NULL, time TEXT NOT NULL, fee INTEGER NOT NULL, show TEXT NOT NULL DEFAULT '', castout INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, grp TEXT NOT NULL REFERENCES groups_(id), name TEXT NOT NULL, age INTEGER NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, pickup TEXT NOT NULL, needs TEXT NOT NULL, photos INTEGER NOT NULL, state TEXT NOT NULL, part TEXT NOT NULL DEFAULT '', lines INTEGER NOT NULL DEFAULT 0, paid TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS register(child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, date TEXT NOT NULL, collected TEXT NOT NULL DEFAULT '', PRIMARY KEY(child, date));
`
const GROUPS = [['Tiny actors', 4, 6, 12, '09:30', 8000], ['Junior drama', 7, 11, 18, '10:45', 12000], ['Teen company', 12, 17, 20, '13:00', 14000]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lantern-lane-theatre-arts', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3344), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { school: 'Lantern Lane Theatre Arts', currency: 'GBP', phone: '01234 000000' }); if (!get('SELECT 1 FROM groups_ LIMIT 1')) for (const g of GROUPS) run('INSERT INTO groups_(id,name,minage,maxage,places,time,fee) VALUES(?,?,?,?,?,?,?)', id(), ...g) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const group = (gid) => { const g = get('SELECT * FROM groups_ WHERE id=?', String(gid)); must(g, 'Group not found', 404); return g }
  const child = (cid) => { const c = get('SELECT * FROM children WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const taken = (gid) => get("SELECT COUNT(*) n FROM children WHERE grp=? AND state IN ('trial','joined')", gid).n
  const sign = (b) => tx(() => { const age = int(b.age, 'Age', 4, 17); const g = all('SELECT * FROM groups_').find((x) => age >= x.minage && age <= x.maxage); must(g, 'No group for that age', 409); const mail = email(b.email), name = str(b.child, 'Child’s name', 80); must(!get("SELECT 1 FROM children WHERE email=? AND lower(name)=lower(?) AND state<>'left'", mail, name), 'We already have this child. Use the link we emailed.', 409); const state = taken(g.id) < g.places ? 'trial' : 'waiting'; const token = id() + id(); run('INSERT INTO children(id,token,grp,name,age,parent,email,phone,pickup,needs,photos,state,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, g.id, name, age, str(b.parent, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.pickup, 'Who can collect', 200), text(b.needs, 500), b.photos === true || b.photos === 'on' ? 1 : 0, state, now().getTime()); notify(mail, state === 'trial' ? `Free first class: ${g.name}` : `Waiting list: ${g.name}`, state === 'trial' ? `Saturday at ${g.time}. Your page: /?child=${token}` : 'We will write when a place comes up.'); emit('child.signed', { group: g.name }); return { token, state } })
  const moveUp = (gid) => { while (taken(gid) < group(gid).places) { const next = get("SELECT * FROM children WHERE grp=? AND state='waiting' ORDER BY at LIMIT 1", gid); if (!next) return; run("UPDATE children SET state='trial' WHERE id=?", next.id); notify(next.email, 'A place has come up', 'Come for your free first class on Saturday.') } }
  const own = (token) => { const c = get('SELECT * FROM children WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => { const g = group(c.grp); return { school: setting('school'), phone: setting('phone'), currency: setting('currency'), name: c.name, group: g.name, time: g.time, fee: g.fee, state: c.state, pickup: c.pickup, needs: c.needs, photos: c.photos, paid: c.paid, show: g.show, part: g.castout ? c.part : '', lines: g.castout ? c.lines : 0, attended: get('SELECT COUNT(*) n FROM register WHERE child=?', c.id).n } }

  route('GET', '/api/public/school', 'anyone', () => ({ school: setting('school'), phone: setting('phone'), currency: setting('currency'), groups: all('SELECT id, name, minage, maxage, places, time, fee FROM groups_ ORDER BY minage').map((g) => ({ ...g, left: g.places - taken(g.id) })) }))
  route('POST', '/api/public/children', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 40); return sign(body) })
  route('GET', '/api/public/child/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/child/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const c = own(params.token); tx(() => { must(c.state !== 'left', 'This place has ended', 409); if (body.what === 'details') run('UPDATE children SET pickup=?, needs=?, photos=? WHERE id=?', str(body.pickup, 'Who can collect', 200), text(body.needs, 500), body.photos ? 1 : 0, c.id); else if (body.what === 'join') { must(c.state === 'trial', 'Nothing to join', 409); run("UPDATE children SET state='joined' WHERE id=?", c.id); emit('term.joined', {}) } else { must(body.what === 'leave', 'Unknown action'); run("UPDATE children SET state='left', part='', lines=0 WHERE id=?", c.id); moveUp(c.grp) } }); return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), groups: all('SELECT * FROM groups_ ORDER BY minage').map((g) => ({ ...g, children: all("SELECT c.id, c.name, c.age, c.parent, c.email, c.phone, c.pickup, c.needs, c.photos, c.state, c.part, c.lines, c.paid, r.date IS NOT NULL present, r.collected FROM children c LEFT JOIN register r ON r.child=c.id AND r.date=? WHERE c.grp=? AND c.state<>'left' ORDER BY c.state, c.name", today(), g.id) })) }))
  route('POST', '/api/children/:id', 'staff', ({ params, body, user }) => tx(() => {
    const c = child(params.id); must(c.state !== 'left', 'They have left', 409)
    if (body.what === 'in') { must(c.state !== 'waiting', 'Still on the waiting list', 409); run('INSERT OR IGNORE INTO register(child,date) VALUES(?,?)', c.id, today()) }
    else if (body.what === 'out') { const who = str(body.collected, 'Who collected', 80); const names = c.pickup.split(',').map((n) => n.trim().toLowerCase()); must(names.includes(who.toLowerCase()), `${who} is not on the collection list. Ring the parent.`, 409); must(run("UPDATE register SET collected=? WHERE child=? AND date=? AND collected=''", who, c.id, today()).changes, 'Not signed in', 409) }
    else if (body.what === 'part') { must(c.state === 'joined', 'Join the term first', 409); run('UPDATE children SET part=?, lines=? WHERE id=?', str(body.part, 'Part', 80), int(body.lines, 'Lines', 1, 500), c.id); run('UPDATE groups_ SET castout=0 WHERE id=?', c.grp) }
    else { must(body.what === 'paid', 'Unknown action'); must(c.state === 'joined' && !c.paid, 'Nothing to take', 409); run('UPDATE children SET paid=? WHERE id=?', today(), c.id) }
    audit(user.name, `${body.what} ${c.name}`)
  }))
  route('POST', '/api/groups/:id', 'staff', ({ params, body, user }) => tx(() => { const g = group(params.id); if (body.what === 'show') run('UPDATE groups_ SET show=?, castout=0 WHERE id=?', str(body.show, 'Show title', 100), g.id); else { must(body.what === 'publish', 'Unknown action'); must(g.show, 'Name the show first', 409); const list = all("SELECT name, lines, email, part FROM children WHERE grp=? AND state='joined'", g.id); must(list.length, 'No one has joined', 409); const without = list.filter((c) => !c.lines); must(!without.length, `Every child gets a line. Still without: ${without.map((c) => c.name).join(', ')}`, 409); run('UPDATE groups_ SET castout=1 WHERE id=?', g.id); for (const c of list) notify(c.email, `${g.show}: ${c.name} is ${c.part}`, 'See the part on your page.'); audit(user.name, `published cast for ${g.name}`) } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'group_places', description: 'Groups, ages and places left. No child details.', inputSchema: object({}), run: () => all('SELECT * FROM groups_ ORDER BY minage').map((g) => ({ group: g.name, ages: `${g.minage}-${g.maxage}`, saturday: g.time, places_left: g.places - taken(g.id) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lantern Lane Theatre Arts is running: http://localhost:${await build().listen()}`)
