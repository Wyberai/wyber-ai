// Housesit Circle: your pets fed, your plants watered. Members of a street
// circle swap house sits for points. Sitters are vouched for, a sit needs a
// care sheet, visits are logged day by day, and keys are tracked.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, street TEXT NOT NULL, care TEXT NOT NULL DEFAULT '', points INTEGER NOT NULL, vouched INTEGER NOT NULL DEFAULT 0, away_as_sitter TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sits(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES homes(id), sitter TEXT, starts TEXT NOT NULL, ends TEXT NOT NULL, per_day INTEGER NOT NULL, days INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'asked', keys TEXT NOT NULL DEFAULT 'with owner', thanks TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS visits(sit TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(sit, date));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'housesit-circle', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3189), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { circle: 'Housesit Circle', welcomePoints: '10', perDay: '1' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM homes').length) for (const [n, s, c] of [['The Abernathys', 'Larch Row', 'Cat Miso: half a tin morning and night. Ferns on Sundays.'], ['Devi', 'Larch Row', 'Two rabbits, hay and water daily.'], ['Old Mr Bassey', 'Quill Street', 'Tomatoes every evening in summer.']]) run('INSERT INTO homes(id,token,name,email,street,care,points,vouched) VALUES(?,?,?,?,?,?,?,1)', id(), id() + id(), n, n.replace(/\W/g, '').toLowerCase() + '@example.test', s, c, 10)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['circle', 'welcomePoints', 'perDay'] })
  const today = () => isoDay(now())
  const span = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1
  const home = (hid) => { const x = get('SELECT * FROM homes WHERE id=?', String(hid)); must(x, 'Home not found', 404); return x }
  const sit = (sid) => { const s = get('SELECT * FROM sits WHERE id=?', String(sid)); must(s, 'Sit not found', 404); return s }
  const busy = (hid, a, b) => !!get("SELECT 1 FROM sits WHERE (sitter=? OR owner=?) AND state IN ('agreed','running') AND starts<=? AND ends>=?", hid, hid, b, a)
  const stage = (h) => (busy(h.id, today(), today()) ? (get("SELECT 1 FROM sits WHERE owner=? AND state IN ('agreed','running') AND starts<=? AND ends>=?", h.id, today(), today()) ? 'away' : 'booked') : 'available')
  const tell = (hid, subject) => { const x = home(hid); notify(x.email, subject, `/?home=${x.token}`) }
  // Points reserved by sits that are asked or agreed cannot be spent twice.
  const free = (h) => h.points - get("SELECT COALESCE(SUM(per_day*days),0) n FROM sits WHERE owner=? AND state IN ('asked','agreed','running')", h.id).n

  const joinUp = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM homes WHERE email=?', to), 'You are in: use your email link', 409); const token = id() + id(); run('INSERT INTO homes(id,token,name,email,street,points) VALUES(?,?,?,?,?,?)', id(), token, str(b.name, 'Name', 60), to, str(b.street, 'Street', 60), Number(setting('welcomePoints'))); notify(to, `Welcome to ${setting('circle')}`, `/?home=${token}`); return { token } }
  const member = (t) => { const m = get('SELECT * FROM homes WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const act = (m, b) => tx(() => {
    if (b.action === 'care') { run('UPDATE homes SET care=? WHERE id=?', str(b.care, 'Care sheet', 1000), m.id); return }
    if (b.action === 'ask') { must(m.vouched, 'A neighbour has to vouch for you first', 403); must(m.care, 'Write your care sheet first'); const starts = day(b.starts, 'From'), ends = day(b.ends, 'Until'); must(starts >= today() && ends >= starts && span(starts, ends) <= 30, 'Check the dates'); const days = span(starts, ends), per = Number(setting('perDay')); must(free(m) >= days * per, 'Not enough points: sit for someone first', 402); must(!get("SELECT 1 FROM sits WHERE owner=? AND state IN ('asked','agreed','running') AND starts<=? AND ends>=?", m.id, ends, starts), 'You already have a sit then', 409); run('INSERT INTO sits(id,owner,starts,ends,per_day,days) VALUES(?,?,?,?,?,?)', id(), m.id, starts, ends, per, days); for (const o of all('SELECT * FROM homes WHERE vouched=1 AND id<>?', m.id)) notify(o.email, `${m.name} needs a sitter ${starts} to ${ends}`, `/?home=${o.token}`); emit('sit.asked', { starts, ends }); return }
    const s = sit(b.sit)
    if (b.action === 'offer') { must(m.vouched && s.owner !== m.id, 'You cannot take that', 403); must(s.state === 'asked', 'Someone has it', 409); must(!busy(m.id, s.starts, s.ends), 'You are busy or away then', 409); run("UPDATE sits SET sitter=?, state='agreed' WHERE id=?", m.id, s.id); tell(s.owner, `${m.name} will sit for you`); return }
    const owner = s.owner === m.id, sitter = s.sitter === m.id
    must(owner || sitter, 'Not your sit', 404)
    if (b.action === 'cancel') { must(['asked', 'agreed'].includes(s.state), 'It has started', 409); if (owner) { run("UPDATE sits SET state='cancelled' WHERE id=?", s.id); if (s.sitter) tell(s.sitter, `${m.name} cancelled the sit`) } else { run("UPDATE sits SET sitter=NULL, state='asked' WHERE id=?", s.id); tell(s.owner, `${m.name} can no longer sit`) } }
    else if (b.action === 'keys') { must(['agreed', 'running', 'finished'].includes(s.state), 'No keys to move', 409); if (owner) { must(s.keys !== 'with sitter' || s.state === 'finished', 'The sitter has them', 409); run('UPDATE sits SET keys=? WHERE id=?', s.keys === 'with sitter' ? 'returned' : 'handed over', s.id) } else { must(s.keys === 'handed over', 'Not handed over yet', 409); run("UPDATE sits SET keys='with sitter' WHERE id=?", s.id) } }
    else if (b.action === 'visit') { must(sitter && ['agreed', 'running'].includes(s.state) && today() >= s.starts && today() <= s.ends, 'No visit due today', 409); run('INSERT INTO visits VALUES(?,?,?,?) ON CONFLICT(sit,date) DO UPDATE SET note=excluded.note', s.id, today(), str(b.note, 'How did it go', 300), now().toISOString()); run("UPDATE sits SET state='running' WHERE id=?", s.id); tell(s.owner, `${m.name} visited today`) }
    else { must(b.action === 'finish' && owner && ['agreed', 'running'].includes(s.state) && today() >= s.ends, 'Finish it on or after the last day', 409); const done = get('SELECT COUNT(*) n FROM visits WHERE sit=?', s.id).n; const pay = Math.min(done, s.days) * s.per_day; run('UPDATE homes SET points=points-? WHERE id=?', pay, s.owner); run('UPDATE homes SET points=points+? WHERE id=?', pay, s.sitter); run("UPDATE sits SET state='finished', thanks=? WHERE id=?", text(b.thanks, 300), s.id); tell(s.sitter, `${m.name} closed the sit: ${pay} points`) }
  })
  const full = (s, me) => ({ id: s.id, starts: s.starts, ends: s.ends, days: s.days, points: s.per_day * s.days, state: s.state, keys: s.keys, thanks: s.thanks, owner: home(s.owner).name, sitter: s.sitter ? home(s.sitter).name : null, mine: s.owner === me, care: s.owner === me || s.sitter === me ? home(s.owner).care : null, visits: all('SELECT date, note FROM visits WHERE sit=? ORDER BY date', s.id) })
  const view = (m) => ({ circle: setting('circle'), today: today(), name: m.name, street: m.street, care: m.care, vouched: !!m.vouched, points: m.points, free: free(m), sits: all("SELECT * FROM sits WHERE (owner=? OR sitter=?) AND state<>'cancelled' ORDER BY starts DESC LIMIT 20", m.id, m.id).map((s) => full(s, m.id)), wanted: m.vouched ? all("SELECT * FROM sits WHERE state='asked' AND owner<>? AND starts>=? ORDER BY starts", m.id, today()).map((s) => ({ id: s.id, starts: s.starts, ends: s.ends, days: s.days, points: s.per_day * s.days, owner: home(s.owner).name, street: home(s.owner).street })) : [] })

  route('GET', '/api/circle', 'staff', () => ({ today: today(), homes: all('SELECT * FROM homes ORDER BY vouched, name').map((h) => ({ id: h.id, name: h.name, email: h.email, street: h.street, points: h.points, vouched: !!h.vouched, stage: stage(h), sits: get("SELECT COUNT(*) n FROM sits WHERE sitter=? AND state='finished'", h.id).n })), sits: all("SELECT * FROM sits WHERE state<>'cancelled' ORDER BY starts DESC LIMIT 100").map((s) => ({ ...full(s, null), care: undefined, missed: s.state === 'running' && s.sitter && today() <= s.ends && !get('SELECT 1 FROM visits WHERE sit=? AND date>=?', s.id, addDays(today(), -1)) })) }))
  route('POST', '/api/homes/:id/vouch', 'staff', ({ params, body, user }) => { const x = home(params.id); run('UPDATE homes SET vouched=? WHERE id=?', body.on ? 1 : 0, x.id); if (body.on) notify(x.email, 'You have been vouched for', `/?home=${x.token}`); audit(user.name, `${body.on ? 'vouched for' : 'withdrew'} ${x.name}`) })
  route('POST', '/api/homes/:id/points', 'owner', ({ params, body, user }) => { const x = home(params.id), n = int(body.points, 'Points', -1000, 1000); must(x.points + n >= 0, 'That would go below nothing'); run('UPDATE homes SET points=points+? WHERE id=?', n, x.id); audit(user.name, `${x.name} points ${n}: ${str(body.why, 'Why', 100)}`) })

  route('GET', '/api/public/circle', 'anyone', () => ({ circle: setting('circle'), welcomePoints: Number(setting('welcomePoints')), homes: get('SELECT COUNT(*) n FROM homes WHERE vouched=1').n, finished: get("SELECT COUNT(*) n FROM sits WHERE state='finished'").n, wanted: get("SELECT COUNT(*) n FROM sits WHERE state='asked' AND starts>=?", today()).n }))
  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('sit:' + req.socket.remoteAddress, 8); return joinUp(body) })
  route('GET', '/api/public/home/:token', 'anyone', ({ params }) => view(member(params.token)))
  route('POST', '/api/public/home/:token', 'anyone', ({ params, body, req }) => { limit('sit2:' + req.socket.remoteAddress, 60); act(member(params.token), body); return view(member(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'sits_wanted', description: 'House sits still looking for a sitter (no addresses or care notes)', inputSchema: object({}), run: () => all("SELECT * FROM sits WHERE state='asked' AND starts>=? ORDER BY starts", today()).map((s) => ({ starts: s.starts, ends: s.ends, street: home(s.owner).street })) },
    { name: 'missed_visits', description: 'Running sits with no visit logged since yesterday', inputSchema: object({}), run: () => all("SELECT * FROM sits WHERE state='running' AND ends>=?", today()).filter((s) => !get('SELECT 1 FROM visits WHERE sit=? AND date>=?', s.id, addDays(today(), -1))).map((s) => ({ owner: home(s.owner).name, sitter: home(s.sitter).name })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Housesit Circle is running: http://localhost:${await build().listen()}`)
