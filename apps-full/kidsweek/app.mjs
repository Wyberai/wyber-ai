// Kidsweek: holiday clubs with places left. Camps run by the week, places are
// booked by the day with sibling discount and a waiting list, each child has
// medical notes and who may collect, and the register signs them in and out.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS camps(id TEXT PRIMARY KEY, name TEXT NOT NULL, about TEXT NOT NULL, starts TEXT NOT NULL, days INTEGER NOT NULL, min_age INTEGER NOT NULL, max_age INTEGER NOT NULL, places INTEGER NOT NULL, day_price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS families(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, parent TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS children(id TEXT PRIMARY KEY, family TEXT NOT NULL REFERENCES families(id), name TEXT NOT NULL, born TEXT NOT NULL, medical TEXT NOT NULL, collectors TEXT NOT NULL, photos INTEGER NOT NULL, UNIQUE(family, name));
CREATE TABLE IF NOT EXISTS places(id TEXT PRIMARY KEY, camp TEXT NOT NULL, child TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, price INTEGER NOT NULL, signed_in TEXT, signed_out TEXT, collected_by TEXT, paid TEXT, UNIQUE(camp, child, date));
`
export function ageOn(born, on) { const a = Number(on.slice(0, 4)) - Number(born.slice(0, 4)); return on.slice(5) < born.slice(5) ? a - 1 : a }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kidsweek', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3137), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { club: 'Kidsweek', currency: 'USD', siblingOff: '10', notice: '2' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'siblingOff', 'notice'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`

  const camp = (c) => { const x = get('SELECT * FROM camps WHERE id=?', String(c)); must(x, 'Camp not found', 404); return x }
  const dates = (c) => { const out = []; for (let d = c.starts; out.length < c.days; d = addDays(d, 1)) if (![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) out.push(d); return out }
  const booked = (cid, date) => get("SELECT COUNT(*) n FROM places WHERE camp=? AND date=? AND state='booked'", cid, date).n
  const camps = () => all('SELECT * FROM camps ORDER BY starts, name').filter((c) => dates(c).at(-1) >= today()).map((c) => { const perDay = dates(c).map((date) => ({ date, left: Math.max(0, c.places - booked(c.id, date)) })); const open = perDay.filter((d) => d.date > today()); return { ...c, perDay, stage: open.every((d) => d.left === 0) ? 'full' : open.some((d) => d.left <= 3) ? 'few' : 'open' } })

  const family = (t) => { const f = get('SELECT * FROM families WHERE token=?', t); must(f, 'That link does not work', 404); return f }
  const register_ = (b) => { const to = email(b.email); must(!get('SELECT 1 FROM families WHERE email=?', to), 'You have an account: use the link we sent', 409); const token = id() + id(); run('INSERT INTO families VALUES(?,?,?,?,?)', id(), token, str(b.parent, 'Your name', 60), to, str(b.phone, 'Phone', 30)); notify(to, `Your ${setting('club')} family page`, `/?family=${token}`); return { token } }
  const child = (f, b) => { const born = day(b.born, 'Date of birth'); must(born < today(), 'Check the date of birth'); run('INSERT INTO children VALUES(?,?,?,?,?,?,?) ON CONFLICT(family,name) DO UPDATE SET born=excluded.born, medical=excluded.medical, collectors=excluded.collectors, photos=excluded.photos', id(), f.id, str(b.name, 'Child', 60), born, str(b.medical, 'Medical and allergies (write none if none)', 300), str(b.collectors, 'Who may collect', 200), b.photos ? 1 : 0) }
  const kid = (f, k) => { const x = get('SELECT * FROM children WHERE id=? AND family=?', String(k), f.id); must(x, 'Child not found', 404); return x }
  // A second child on the same day gets the sibling discount.
  const book = (f, b) => tx(() => { const c = camp(b.camp), k = kid(f, b.child); const age = ageOn(k.born, c.starts); must(age >= c.min_age && age <= c.max_age, `This camp is for ages ${c.min_age} to ${c.max_age}`); const want = [...new Set(Array.isArray(b.dates) ? b.dates : [])]; must(want.length, 'Pick at least one day'); let waiting = 0, total = 0; for (const date of want) { must(dates(c).includes(date) && date > today(), 'That day cannot be booked'); const had = get('SELECT * FROM places WHERE camp=? AND child=? AND date=?', c.id, k.id, date); must(!had || had.state === 'cancelled', `${k.name} is already booked on ${date}`, 409); const sibling = get("SELECT 1 FROM places p JOIN children ch ON ch.id=p.child WHERE ch.family=? AND p.child<>? AND p.date=? AND p.state='booked'", f.id, k.id, date); const price = Math.round(c.day_price * (sibling ? 100 - Number(setting('siblingOff')) : 100) / 100); const state = booked(c.id, date) < c.places ? 'booked' : 'waiting'; if (state === 'waiting') waiting++; else total += price; if (had) run('UPDATE places SET state=?, price=? WHERE id=?', state, price, had.id); else run('INSERT INTO places(id,camp,child,date,state,price) VALUES(?,?,?,?,?,?)', id(), c.id, k.id, date, state, price) } notify(f.email, `${c.name}: ${want.length - waiting} day(s) booked${waiting ? `, ${waiting} on the waiting list` : ''}`, `/?family=${f.token}`); emit('camp.booked', { camp: c.name }); return { total, waiting } })
  const cancel = (f, pid) => tx(() => { const p = get('SELECT p.* FROM places p JOIN children c ON c.id=p.child WHERE p.id=? AND c.family=?', String(pid), f.id); must(p && p.state !== 'cancelled', 'Booking not found', 404); must(p.date >= addDays(today(), Number(setting('notice'))), `Cancel ${setting('notice')} days ahead, or ring us`, 409); run("UPDATE places SET state='cancelled' WHERE id=?", p.id); if (p.state === 'booked') { const w = get("SELECT p.id, f.email, f.token, c.name FROM places p JOIN children c ON c.id=p.child JOIN families f ON f.id=c.family WHERE p.camp=? AND p.date=? AND p.state='waiting' ORDER BY p.rowid", p.camp, p.date); if (w) { run("UPDATE places SET state='booked' WHERE id=?", w.id); notify(w.email, `A place for ${w.name} on ${p.date}`, `/?family=${w.token}`) } } })

  const registerFor = (date) => all("SELECT p.id, p.date, p.signed_in, p.signed_out, p.collected_by, p.price, p.paid, c.name child, c.born, c.medical, c.collectors, c.photos, f.parent, f.phone, k.name camp FROM places p JOIN children c ON c.id=p.child JOIN families f ON f.id=c.family JOIN camps k ON k.id=p.camp WHERE p.date=? AND p.state='booked' ORDER BY k.name, c.name", date)
  // Today, or the next day anyone is coming.
  const registerDate = (asked) => (asked ? day(asked) : get("SELECT MIN(date) d FROM places WHERE state='booked' AND date>=?", today()).d ?? today())
  const sign = (pid, b, user) => { const p = get("SELECT p.*, c.collectors FROM places p JOIN children c ON c.id=p.child WHERE p.id=? AND p.state='booked'", String(pid)); must(p, 'Booking not found', 404); must(p.date === today(), 'Only on the day', 409); if (!p.signed_in) return run('UPDATE places SET signed_in=? WHERE id=?', clock(), p.id); must(!p.signed_out, 'Already gone home', 409); const who = str(b.collectedBy, 'Who is collecting', 60); must(p.collectors.toLowerCase().split(',').map((x) => x.trim()).includes(who.toLowerCase()), `${who} is not on the collection list. Ring the parent.`, 409); run('UPDATE places SET signed_out=?, collected_by=? WHERE id=?', clock(), who, p.id); audit(user.name, `signed out to ${who}`) }

  route('GET', '/api/office', 'staff', ({ query }) => ({ today: today(), date: registerDate(query.date), currency: setting('currency'), camps: camps(), register: registerFor(registerDate(query.date)), unpaid: all("SELECT f.id, f.parent, f.email, SUM(p.price) total, COUNT(*) days FROM places p JOIN children c ON c.id=p.child JOIN families f ON f.id=c.family WHERE p.state='booked' AND p.paid IS NULL GROUP BY f.id ORDER BY total DESC") }))
  route('POST', '/api/camps', 'owner', ({ body }) => { const min = int(body.min_age, 'From age', 2, 17), max = int(body.max_age, 'To age', 2, 17); must(min <= max, 'Ages are the wrong way round'); run('INSERT INTO camps VALUES(?,?,?,?,?,?,?,?,?)', id(), str(body.name, 'Camp', 60), str(body.about, 'About', 200), day(body.starts, 'Starts'), int(body.days, 'Weekdays', 1, 30), min, max, int(body.places, 'Places a day', 1, 500), int(body.day_price, 'Price a day', 0, 1e6)) })
  route('POST', '/api/places/:id/sign', 'staff', ({ params, body, user }) => sign(params.id, body, user))
  route('POST', '/api/families/:id/paid', 'staff', ({ params, user }) => { const r = run("UPDATE places SET paid=? WHERE paid IS NULL AND state='booked' AND child IN (SELECT id FROM children WHERE family=?)", today(), params.id); must(r.changes, 'Nothing owing', 409); audit(user.name, 'payment received') })

  route('GET', '/api/public/camps', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), camps: camps() }))
  route('POST', '/api/public/register', 'anyone', ({ body, req }) => { limit('reg:' + req.socket.remoteAddress, 8); return register_(body) })
  const view = (f) => ({ club: setting('club'), currency: setting('currency'), today: today(), parent: f.parent, camps: camps(), children: all('SELECT id, name, born, medical, collectors, photos FROM children WHERE family=? ORDER BY born', f.id), places: all("SELECT p.id, p.date, p.state, p.price, p.paid, c.name child, k.name camp FROM places p JOIN children c ON c.id=p.child JOIN camps k ON k.id=p.camp WHERE c.family=? AND p.state<>'cancelled' AND p.date>=? ORDER BY p.date", f.id, today()) })
  route('GET', '/api/public/family/:token', 'anyone', ({ params }) => view(family(params.token)))
  route('POST', '/api/public/family/:token', 'anyone', ({ params, body, req }) => { limit('fam:' + req.socket.remoteAddress, 40); const f = family(params.token); let result = {}; if (body.action === 'child') child(f, body); else if (body.action === 'book') result = book(f, body); else { must(body.action === 'cancel', 'Unknown action'); cancel(f, body.place) } return { ...view(f), ...result } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'places_left', description: 'Camps with places left each day', inputSchema: object({}), run: () => camps().map((c) => ({ camp: c.name, ages: `${c.min_age}-${c.max_age}`, status: c.stage, days: c.perDay })) },
    { name: 'headcount', description: 'Children expected and signed in on a day, without personal details', inputSchema: object({ date: { type: 'string' } }), run: (a) => { const list = registerFor(a.date ? day(a.date) : today()); return { expected: list.length, in: list.filter((p) => p.signed_in && !p.signed_out).length, gone: list.filter((p) => p.signed_out).length } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kidsweek is running: http://localhost:${await build().listen()}`)
