// Repair Cafe: bring it broken, leave it working. Monthly sessions, people book
// a slot with a repairer who has the right skill, walk-ins join a waiting list,
// outcomes and parts are recorded, and the weight kept from landfill adds up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, date TEXT UNIQUE NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL, place TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fixers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, skills TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rota(session TEXT NOT NULL, fixer TEXT NOT NULL, PRIMARY KEY(session, fixer));
CREATE TABLE IF NOT EXISTS repairs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, session TEXT NOT NULL, fixer TEXT, slot INTEGER, category TEXT NOT NULL, item TEXT NOT NULL, fault TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL, grams INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', seq INTEGER NOT NULL);
`
const CATEGORIES = ['Electrical', 'Clothes', 'Bicycle', 'Furniture', 'Electronics']
const SLOT = 30
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'repair-cafe', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3196), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { cafe: 'Repair Cafe', currency: 'USD' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM sessions_').length) { const sid = id(), date = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10); run('INSERT INTO sessions_ VALUES(?,?,?,?,?)', sid, date, 600, 780, 'St Mark’s hall'); for (const [n, s] of [['Ade', 'Electrical,Electronics'], ['Marta', 'Clothes'], ['Rhys', 'Bicycle,Furniture']]) { const fid = id(); run('INSERT INTO fixers VALUES(?,?,?)', fid, n, s); run('INSERT INTO rota VALUES(?,?)', sid, fid) } }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['cafe', 'currency'] })
  const today = () => isoDay(now())
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const session = (sid) => { const s = get('SELECT * FROM sessions_ WHERE id=?', String(sid)); must(s, 'Session not found', 404); return s }
  const rota = (sid) => all('SELECT f.* FROM rota r JOIN fixers f ON f.id=r.fixer WHERE r.session=? ORDER BY f.name', sid)
  const slots = (s) => Array.from({ length: Math.floor((s.ends - s.starts) / SLOT) }, (_, i) => s.starts + i * SLOT)
  // Free half hours for a category: any rostered fixer with that skill not already busy.
  const free = (s, category) => { const able = rota(s.id).filter((f) => f.skills.split(',').includes(category)); const busy = new Set(all("SELECT fixer, slot FROM repairs WHERE session=? AND state NOT IN ('cancelled','waiting')", s.id).map((r) => r.fixer + ':' + r.slot)); return slots(s).map((slot) => ({ slot, fixer: able.find((f) => !busy.has(f.id + ':' + slot))?.id })).filter((x) => x.fixer) }
  const upcoming = () => all('SELECT * FROM sessions_ WHERE date>=? ORDER BY date LIMIT 4', today()).map((s) => ({ id: s.id, date: s.date, place: s.place, starts: clock(s.starts), ends: clock(s.ends), categories: CATEGORIES.map((c) => { const open = free(s, c), skilled = rota(s.id).some((f) => f.skills.split(',').includes(c)); return { category: c, skilled, stage: !skilled ? 'none' : open.length ? 'free' : 'waiting', times: open.map((x) => clock(x.slot)) } }) }))

  const book = (b) => tx(() => { const s = session(b.session); must(s.date >= today(), 'That session has passed', 409); must(CATEGORIES.includes(b.category), 'What kind of thing is it?'); must(rota(s.id).some((f) => f.skills.split(',').includes(b.category)), 'Nobody can do that kind of repair that day', 409); const to = email(b.email); must(get("SELECT COUNT(*) n FROM repairs WHERE session=? AND email=? AND state IN ('booked','waiting')", s.id, to).n < 2, 'Two things per person', 409); const open = free(s, b.category); let pick = null; if (b.time) { pick = open.find((x) => clock(x.slot) === b.time); must(pick, 'That time has gone', 409) } else pick = open[0] ?? null; const seq = get('SELECT COALESCE(MAX(seq),0)+1 n FROM repairs').n, ref = 'RC' + (100 + seq), token = id() + id(), state = pick ? 'booked' : 'waiting'; run('INSERT INTO repairs(id,token,ref,session,fixer,slot,category,item,fault,name,email,state,seq) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, s.id, pick?.fixer ?? null, pick?.slot ?? null, b.category, str(b.item, 'What is it', 80), str(b.fault, 'What is wrong', 300), str(b.name, 'Name', 60), to, state, seq); notify(to, pick ? `${ref}: ${clock(pick.slot)} on ${s.date}` : `${ref}: you are on the waiting list`, `/?repair=${token}`); emit('repair.booked', { ref, state }); return { token, ref, state, time: pick ? clock(pick.slot) : null } })
  // Freed half hours go to whoever has waited longest for a matching skill.
  const fill = (s) => { for (const r of all("SELECT * FROM repairs WHERE session=? AND state='waiting' ORDER BY seq", s.id)) { const x = free(s, r.category)[0]; if (!x) continue; run("UPDATE repairs SET state='booked', fixer=?, slot=? WHERE id=?", x.fixer, x.slot, r.id); notify(r.email, `${r.ref}: a time has come up, ${clock(x.slot)}`, `/?repair=${r.token}`) } }
  const cancel = (r, who) => tx(() => { must(['booked', 'waiting'].includes(r.state), 'Nothing to cancel', 409); run("UPDATE repairs SET state='cancelled' WHERE id=?", r.id); audit(who, `${r.ref} cancelled`); fill(session(r.session)) })
  const repair = (rid) => { const r = get('SELECT * FROM repairs WHERE id=?', String(rid)); must(r, 'Not found', 404); return r }
  const outcome = (rid, b, user) => { const r = repair(rid); must(r.state === 'booked' && session(r.session).date <= today(), 'Not yet', 409); must(['fixed', 'part needed', 'could not fix', 'no show'].includes(b.outcome), 'Pick an outcome'); const grams = b.outcome === 'fixed' ? int(b.grams, 'Weight in grams', 1, 1e6) : 0; run('UPDATE repairs SET state=?, grams=?, note=? WHERE id=?', b.outcome, grams, text(b.note, 300), r.id); if (b.outcome === 'part needed') notify(r.email, `${r.ref}: a part is needed`, `${b.note ?? ''} Bring it to the next session.`); audit(user.name, `${r.ref} ${b.outcome}`); emit('repair.closed', { ref: r.ref, outcome: b.outcome }) }
  const impact = () => { const r = get("SELECT COUNT(*) n, COALESCE(SUM(grams),0) g FROM repairs WHERE state='fixed'"); const tried = get("SELECT COUNT(*) n FROM repairs WHERE state IN ('fixed','could not fix','part needed')").n; return { fixed: r.n, kilos: Math.round(r.g / 100) / 10, rate: tried ? Math.round((r.n / tried) * 100) : 0 } }
  const full = ({ token, ...r }) => ({ ...r, time: r.slot == null ? null : clock(r.slot), fixer_name: r.fixer ? get('SELECT name FROM fixers WHERE id=?', r.fixer)?.name : null })

  route('GET', '/api/hall', 'staff', ({ query }) => { const s = query.session ? session(query.session) : get('SELECT * FROM sessions_ WHERE date>=? ORDER BY date LIMIT 1', today()) ?? get('SELECT * FROM sessions_ ORDER BY date DESC LIMIT 1'); return { today: today(), sessions: all('SELECT id, date, place FROM sessions_ ORDER BY date DESC LIMIT 20'), current: s ? { ...s, rota: rota(s.id).map((f) => f.id), repairs: all("SELECT * FROM repairs WHERE session=? AND state<>'cancelled' ORDER BY slot IS NULL, slot, seq", s.id).map(full) } : null, fixers: all('SELECT * FROM fixers ORDER BY name'), categories: CATEGORIES, impact: impact() } })
  route('POST', '/api/repairs/:id/outcome', 'staff', ({ params, body, user }) => outcome(params.id, body, user))
  route('POST', '/api/repairs/:id/cancel', 'staff', ({ params, user }) => cancel(repair(params.id), user.name))
  route('POST', '/api/sessions_', 'owner', ({ body }) => { const date = day(body.date); const at = (v) => { const m = /^(\d\d):(\d\d)$/.exec(str(v, 'Time', 5)); must(m, 'A time like 10:00'); return Number(m[1]) * 60 + Number(m[2]) }; const starts = at(body.starts), ends = at(body.ends); must(date >= today() && ends - starts >= SLOT, 'Check the date and times'); must(!get('SELECT 1 FROM sessions_ WHERE date=?', date), 'There is a session then', 409); run('INSERT INTO sessions_ VALUES(?,?,?,?,?)', id(), date, starts, ends, str(body.place, 'Place', 100)) })
  route('POST', '/api/fixers', 'staff', ({ body }) => { const skills = (Array.isArray(body.skills) ? body.skills : []).filter((s) => CATEGORIES.includes(s)); must(skills.length, 'Pick at least one skill'); run('INSERT INTO fixers VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET skills=excluded.skills', id(), str(body.name, 'Name', 60), skills.join(',')) })
  route('POST', '/api/sessions_/:id/rota', 'staff', ({ params, body }) => tx(() => { const s = session(params.id), f = get('SELECT * FROM fixers WHERE id=?', String(body.fixer)); must(f, 'Repairer not found', 404); if (body.on) { run('INSERT OR IGNORE INTO rota VALUES(?,?)', s.id, f.id); fill(s) } else { run('DELETE FROM rota WHERE session=? AND fixer=?', s.id, f.id); for (const r of all("SELECT * FROM repairs WHERE session=? AND fixer=? AND state='booked'", s.id, f.id)) { run("UPDATE repairs SET state='waiting', fixer=NULL, slot=NULL WHERE id=?", r.id); notify(r.email, `${r.ref}: your repairer cannot come`, 'You are on the list for another time.') } fill(s) } }))

  route('GET', '/api/public/sessions', 'anyone', () => ({ cafe: setting('cafe'), sessions: upcoming(), impact: impact() }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('fix:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const r = get('SELECT * FROM repairs WHERE token=?', t); must(r, 'Not found', 404); return r }
  const view = (r) => { const s = session(r.session), x = full(r); return { cafe: setting('cafe'), ref: x.ref, state: x.state, date: s.date, place: s.place, time: x.time, fixer: x.fixer_name, item: x.item, fault: x.fault, note: x.note } }
  route('GET', '/api/public/repair/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/repair/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'visitor'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'repair_sessions', description: 'Upcoming repair cafe sessions and free times by kind of repair', inputSchema: object({}), run: () => upcoming().map(({ id: _, ...s }) => s) },
    { name: 'repair_impact', description: 'Items fixed and kilos kept from landfill', inputSchema: object({}), run: () => impact() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Repair Cafe is running: http://localhost:${await build().listen()}`)
