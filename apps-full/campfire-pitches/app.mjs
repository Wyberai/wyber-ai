// Campfire Pitches: quiet fields, proper fires. Pitches are booked by the night
// without overlap, short holds wait for payment, weekends need two nights,
// firewood is added on, and a fire ban is told to everyone affected.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pitches(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, field TEXT NOT NULL, sleeps INTEGER NOT NULL, night INTEGER NOT NULL, weekend INTEGER NOT NULL, dogs INTEGER NOT NULL, about TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, pitch TEXT NOT NULL REFERENCES pitches(id), arrive TEXT NOT NULL, leave TEXT NOT NULL, people INTEGER NOT NULL, dog INTEGER NOT NULL, wood INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, reg TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL, hold_until TEXT, arrived TEXT);
CREATE TABLE IF NOT EXISTS bans(id TEXT PRIMARY KEY, starts TEXT NOT NULL, ends TEXT NOT NULL, why TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'campfire-pitches', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3143), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { site: 'Campfire Pitches', currency: 'USD', wood: '900', holdHours: '24' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM pitches').length) for (const [n, f, s, a, b, d, t] of [['The Oak', 'Top field', 4, 2200, 2800, 1, 'Shade and a long view.'], ['Stream Side', 'Bottom meadow', 2, 2000, 2600, 0, 'You hear water all night.'], ['Big Sky', 'Top field', 6, 3000, 3800, 1, 'No trees. All stars.']]) run('INSERT INTO pitches(id,name,field,sleeps,night,weekend,dogs,about) VALUES(?,?,?,?,?,?,?,?)', id(), n, f, s, a, b, d, t)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['site', 'currency', 'wood', 'holdHours'] })
  const today = () => isoDay(now())
  const nights = (a, b) => { const out = []; for (let d = a; d < b && out.length < 40; d = addDays(d, 1)) out.push(d); return out }
  const isWeekendNight = (d) => [5, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())

  const sweep = () => run("UPDATE stays SET state='lapsed' WHERE state='held' AND hold_until<?", now().toISOString())
  const taken = (pid, a, b) => get("SELECT 1 FROM stays WHERE pitch=? AND state IN ('held','booked') AND arrive<? AND leave>?", pid, b, a)
  const pitches = () => { sweep(); return all('SELECT * FROM pitches ORDER BY field, name').map((p) => { const tonight = get("SELECT state FROM stays WHERE pitch=? AND state IN ('held','booked') AND arrive<=? AND leave>?", p.id, today(), today()); return { ...p, stage: p.closed ? 'closed' : tonight ? tonight.state : 'free', busy: all("SELECT arrive, leave FROM stays WHERE pitch=? AND state IN ('held','booked') AND leave>? ORDER BY arrive", p.id, today()) } }) }
  const banOn = (a, b) => get('SELECT * FROM bans WHERE starts<? AND ends>=?', b, a)
  // A Friday or Saturday night on its own is not sold: weekends come as two.
  const quote = (p, a, b, wood) => { const list = nights(a, b); must(list.length >= 1 && list.length <= 14, 'Between 1 and 14 nights'); must(!(list.length === 1 && isWeekendNight(list[0])), 'Weekends are two nights or more', 409); return list.reduce((s, d) => s + (isWeekendNight(d) ? p.weekend : p.night), 0) + wood * Number(setting('wood')) }

  const book = (b) => tx(() => { sweep(); const p = get('SELECT * FROM pitches WHERE id=? AND closed=0', String(b.pitch)); must(p, 'That pitch is closed', 404); const a = day(b.arrive, 'Arrive'), z = day(b.leave, 'Leave'); must(a >= today() && a <= addDays(today(), 180), 'Book up to six months ahead'); must(z > a, 'Leave after you arrive'); const people = int(b.people, 'People', 1, p.sleeps); must(!b.dog || p.dogs, 'No dogs on this pitch', 409); const wood = int(b.wood || 0, 'Firewood bags', 0, 20); must(!wood || !banOn(a, z), 'There is a fire ban then, so no wood', 409); must(!taken(p.id, a, z), 'Someone has those nights', 409); const total = quote(p, a, z, wood); const token = id() + id(), ref = 'CP' + String(get('SELECT COUNT(*) n FROM stays').n + 401), to = email(b.email), until = new Date(now().getTime() + Number(setting('holdHours')) * 36e5).toISOString(); run("INSERT INTO stays(id,token,ref,pitch,arrive,leave,people,dog,wood,name,email,phone,reg,total,state,hold_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'held',?)", id(), token, ref, p.id, a, z, people, b.dog ? 1 : 0, wood, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), text(b.reg, 12), total, until); notify(to, `${ref}: ${p.name} is held for you`, `Pay to keep it. ${banOn(a, z) ? 'Note: there is a fire ban. ' : ''}/?stay=${token}`); emit('pitch.held', { ref }); return { token, ref, total } })
  const stay = (sid) => { sweep(); const s = get('SELECT * FROM stays WHERE id=?', String(sid)); must(s, 'Booking not found', 404); return s }
  const act = (sid, to, user) => tx(() => { const s = stay(sid); if (to === 'booked') { must(s.state === 'held', 'That hold is gone', 409); run("UPDATE stays SET state='booked' WHERE id=?", s.id); notify(s.email, `${s.ref} confirmed`, `/?stay=${s.token}`) } else if (to === 'arrived') { must(s.state === 'booked' && s.arrive <= today() && s.leave > today() && !s.arrived, 'Not expected now', 409); run('UPDATE stays SET arrived=? WHERE id=?', today(), s.id) } else { must(to === 'cancelled' && ['held', 'booked'].includes(s.state), 'Cannot do that', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id); notify(s.email, `${s.ref} cancelled`, 'Ring us if this is a surprise.') } audit(user.name, `${s.ref} ${to}`) })
  const ban = (b, user) => tx(() => { sweep(); const a = day(b.starts, 'From'), z = day(b.ends, 'To'); must(z >= a && z >= today(), 'Check the dates'); const why = str(b.why, 'Why', 200); run('INSERT INTO bans VALUES(?,?,?,?)', id(), a, z, why); const hit = all("SELECT * FROM stays WHERE state IN ('held','booked') AND arrive<=? AND leave>?", z, a); for (const s of hit) { if (s.wood) run('UPDATE stays SET total=total-?, wood=0 WHERE id=?', s.wood * Number(setting('wood')), s.id); notify(s.email, `Fire ban during your stay (${s.ref})`, `${why}. No open fires ${a} to ${z}.${s.wood ? ' Firewood has been taken off your bill.' : ''}`) } audit(user.name, `fire ban ${a} to ${z}`); emit('fire.ban', { starts: a, ends: z }); return { told: hit.length } })

  route('GET', '/api/site', 'staff', () => ({ today: today(), currency: setting('currency'), pitches: pitches(), stays: all("SELECT s.*, p.name pitch_name FROM stays s JOIN pitches p ON p.id=s.pitch WHERE s.state IN ('held','booked') AND s.leave>=? ORDER BY s.arrive, p.name", today()).map(({ token, ...s }) => s), bans: all('SELECT * FROM bans WHERE ends>=? ORDER BY starts', today()) }))
  route('POST', '/api/stays/:id/state', 'staff', ({ params, body, user }) => act(params.id, body.to, user))
  route('POST', '/api/bans', 'staff', ({ body, user }) => ban(body, user))
  route('POST', '/api/bans/:id/lift', 'staff', ({ params, user }) => { const r = run('DELETE FROM bans WHERE id=?', params.id); must(r.changes, 'Already lifted', 409); audit(user.name, 'fire ban lifted') })
  route('POST', '/api/pitches', 'owner', ({ body }) => run('INSERT INTO pitches(id,name,field,sleeps,night,weekend,dogs,about,closed) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET field=excluded.field, sleeps=excluded.sleeps, night=excluded.night, weekend=excluded.weekend, dogs=excluded.dogs, about=excluded.about, closed=excluded.closed', id(), str(body.name, 'Pitch', 40), str(body.field, 'Field', 40), int(body.sleeps, 'Sleeps', 1, 30), int(body.night, 'Night price', 0, 1e6), int(body.weekend, 'Weekend night price', 0, 1e6), body.dogs ? 1 : 0, str(body.about, 'About', 200), body.closed ? 1 : 0))

  route('GET', '/api/public/site', 'anyone', () => ({ site: setting('site'), currency: setting('currency'), today: today(), wood: Number(setting('wood')), pitches: pitches().filter((p) => !p.closed).map(({ closed, ...p }) => p), bans: all('SELECT starts, ends, why FROM bans WHERE ends>=?', today()) }))
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('camp:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { sweep(); const s = get('SELECT * FROM stays WHERE token=?', t); must(s, 'Booking not found', 404); return s }
  const view = (s) => ({ site: setting('site'), currency: setting('currency'), today: today(), ref: s.ref, pitch: get('SELECT name FROM pitches WHERE id=?', s.pitch).name, arrive: s.arrive, leave: s.leave, people: s.people, dog: !!s.dog, wood: s.wood, total: s.total, state: s.state, hold_until: s.hold_until, ban: banOn(s.arrive, s.leave) ?? null })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/stay/:token/cancel', 'anyone', ({ params }) => { const s = byToken(params.token); must(['held', 'booked'].includes(s.state) && s.arrive > addDays(today(), 1), 'Ring us to change this', 409); run("UPDATE stays SET state='cancelled' WHERE id=?", s.id); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'free_pitches', description: 'Pitches free between two dates', inputSchema: object({ arrive: { type: 'string' }, leave: { type: 'string' } }, ['arrive', 'leave']), run: (a) => { sweep(); const x = day(a.arrive), y = day(a.leave); return pitches().filter((p) => !p.closed && !taken(p.id, x, y)).map((p) => ({ name: p.name, field: p.field, sleeps: p.sleeps, dogs: !!p.dogs, fire_ban: !!banOn(x, y) })) } },
    { name: 'arrivals', description: 'Who is due today, by pitch, without contact details', inputSchema: object({}), run: () => all("SELECT p.name pitch, s.ref, s.people, s.dog, s.wood, s.arrived FROM stays s JOIN pitches p ON p.id=s.pitch WHERE s.state='booked' AND s.arrive=?", today()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Campfire Pitches is running: http://localhost:${await build().listen()}`)
