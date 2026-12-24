// Flatpack Friend: assembly booked for delivery day. Items are timed from a
// list, fitters have skills and a working day, the visit is offered only where
// someone who can do every item is free, and a late delivery moves at no charge.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, minutes INTEGER NOT NULL, price INTEGER NOT NULL, skill TEXT NOT NULL DEFAULT 'general', two INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS fitters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, skills TEXT NOT NULL, days TEXT NOT NULL, away TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, fitter TEXT NOT NULL, mate TEXT, date TEXT NOT NULL, half TEXT NOT NULL, minutes INTEGER NOT NULL, lines TEXT NOT NULL, price INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', note TEXT NOT NULL DEFAULT '', paid TEXT);
`
const HALF = 240
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'flatpack-friend', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3170), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { company: 'Flatpack Friend', currency: 'USD', callOut: '1500' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM pieces').length) { for (const [n, m, p, s, two] of [['Bookcase', 40, 2500, 'general', 0], ['Chest of drawers', 75, 4000, 'general', 0], ['Desk', 60, 3500, 'general', 0], ['Double bed', 90, 5000, 'general', 1], ['Wardrobe', 150, 8500, 'wardrobe', 1], ['Kitchen wall unit', 60, 4500, 'wall fixing', 0]]) run('INSERT INTO pieces VALUES(?,?,?,?,?,?)', id(), n, m, p, s, two); for (const [n, s] of [['Theo', 'general, wardrobe'], ['Mina', 'general, wall fixing'], ['Ravi', 'general, wardrobe, wall fixing']]) run('INSERT INTO fitters(id,token,name,skills,days) VALUES(?,?,?,?,?)', id(), id() + id(), n, s, '1,2,3,4,5,6') }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'callOut'] })
  const today = () => isoDay(now())
  const list = (s) => s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
  const job = (items) => { const want = Object.entries(items ?? {}).filter(([, q]) => Number(q) > 0); must(want.length, 'Choose what needs building'); const lines = want.map(([pid, q]) => { const p = get('SELECT * FROM pieces WHERE id=?', String(pid)); must(p, 'Item not found', 404); return { name: p.name, qty: int(q, p.name, 1, 10), minutes: p.minutes, price: p.price, skill: p.skill, two: !!p.two } }); const two = lines.some((l) => l.two); const work = lines.reduce((s, l) => s + l.qty * l.minutes, 0); const minutes = two ? Math.ceil(work * 0.6) : work; must(minutes <= HALF, 'That is more than one visit: book it as two'); return { lines, two, minutes, price: lines.reduce((s, l) => s + l.qty * l.price, 0) + Number(setting('callOut')), skills: [...new Set(lines.map((l) => l.skill))] } }
  const busy = (fid, date, half, skip) => get("SELECT COALESCE(SUM(minutes),0) n FROM visits WHERE (fitter=? OR mate=?) AND date=? AND half=? AND id<>? AND state IN ('booked','done')", fid, fid, date, half, skip).n
  const works = (f, date) => f.days.split(',').includes(String(new Date(date + 'T12:00:00Z').getUTCDay())) && !list(f.away).includes(date)
  // The lead must hold every skill; a two-person job needs a second pair of hands.
  const crew = (j, date, half, skip = '') => { const free = all('SELECT * FROM fitters ORDER BY name').filter((f) => works(f, date) && busy(f.id, date, half, skip) + j.minutes <= HALF).sort((a, b) => busy(b.id, date, half, skip) - busy(a.id, date, half, skip)); const lead = free.filter((f) => j.skills.every((s) => list(f.skills).includes(s))).sort((a, b) => list(a.skills).length - list(b.skills).length)[0]; if (!lead) return null; if (!j.two) return { lead: lead.id, mate: null }; const mate = free.filter((f) => f.id !== lead.id).sort((a, b) => list(a.skills).length - list(b.skills).length)[0]; return mate ? { lead: lead.id, mate: mate.id } : null }
  const HALVES = ['morning', 'afternoon']
  const openings = (j, skip = '') => Array.from({ length: 14 }, (_, i) => addDays(today(), i + 1)).map((date) => ({ date, halves: HALVES.filter((h) => crew(j, date, h, skip)) })).filter((d) => d.halves.length)
  const when = (b) => { const date = day(b.date); must(date > today() && date <= addDays(today(), 28), 'Book from tomorrow, up to four weeks ahead'); must(HALVES.includes(b.half), 'Morning or afternoon'); return date }

  const book = (b) => tx(() => { const j = job(b.items), date = when(b), c = crew(j, date, b.half); must(c, 'Nobody who can do all of that is free then', 409); const token = id() + id(), ref = 'FF' + String(get('SELECT COUNT(*) n FROM visits').n + 101), to = email(b.email); run('INSERT INTO visits(id,token,ref,fitter,mate,date,half,minutes,lines,price,name,email,address,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, c.lead, c.mate, date, b.half, j.minutes, JSON.stringify(j.lines), j.price, str(b.name, 'Name', 60), to, str(b.address, 'Address', 200), text(b.note, 200)); notify(to, `${ref}: ${date}, ${b.half}`, `/?visit=${token}`); emit('visit.booked', { ref, date }); return { token, ref, price: j.price } })
  const linesOf = (v) => JSON.parse(v.lines)
  const move = (v, b) => tx(() => { must(v.state === 'booked' && v.date >= today(), 'It cannot be moved now', 409); const ls = linesOf(v), date = when(b); const j = { minutes: v.minutes, two: !!v.mate, skills: [...new Set(ls.map((l) => l.skill))] }; const c = crew(j, date, b.half, v.id); must(c, 'Nobody is free then', 409); run('UPDATE visits SET date=?, half=?, fitter=?, mate=? WHERE id=?', date, b.half, c.lead, c.mate, v.id); notify(v.email, `${v.ref} moved to ${date}, ${b.half}`, `/?visit=${v.token}`) })
  const cancel = (v) => { must(v.state === 'booked' && v.date > today(), 'Too late to cancel online', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id) }
  const visit = (vid) => { const v = get('SELECT * FROM visits WHERE id=?', String(vid)); must(v, 'Visit not found', 404); return v }
  // Finishing records anything missing from the box, which opens a follow-up.
  const finish = (f, vid, b) => tx(() => { const v = visit(vid); must([v.fitter, v.mate].includes(f.id) && v.state === 'booked' && v.date === today(), 'Not yours to finish today', 409); const missing = text(b.missing, 200); run('UPDATE visits SET state=?, note=? WHERE id=?', missing ? 'needs a return' : 'done', missing || v.note, v.id); notify(v.email, missing ? `${v.ref}: we will need to come back` : `${v.ref}: all built`, missing ? `Missing: ${missing}. Book the return free: /?visit=${v.token}` : `/?visit=${v.token}`); emit('visit.finished', { ref: v.ref, complete: !missing }) })
  const comeBack = (v, b) => tx(() => { must(v.state === 'needs a return', 'No return needed', 409); const date = when(b); const j = { minutes: Math.min(v.minutes, 60), two: false, skills: [...new Set(linesOf(v).map((l) => l.skill))] }; const c = crew(j, date, b.half, v.id); must(c, 'Nobody is free then', 409); run("UPDATE visits SET state='booked', date=?, half=?, fitter=?, mate=NULL, minutes=? WHERE id=?", date, b.half, c.lead, j.minutes, v.id) })

  const nameOf = (fid) => (fid ? get('SELECT name FROM fitters WHERE id=?', fid)?.name : null)
  const full = (v) => { const { token, lines, ...rest } = v; return { ...rest, lines: linesOf(v), fitter_name: nameOf(v.fitter), mate_name: nameOf(v.mate) } }
  route('GET', '/api/diary', 'staff', () => ({ today: today(), currency: setting('currency'), visits: all("SELECT * FROM visits WHERE (date>=? AND state<>'cancelled') OR state IN ('booked','needs a return') OR (state='done' AND paid IS NULL) ORDER BY date, half DESC", today()).map(full), fitters: all('SELECT * FROM fitters ORDER BY name'), pieces: all('SELECT * FROM pieces ORDER BY name') }))
  route('POST', '/api/visits/:id/paid', 'staff', ({ params, user }) => { const v = visit(params.id); must(v.state === 'done' && !v.paid, 'Nothing to take', 409); run('UPDATE visits SET paid=? WHERE id=?', today(), v.id); audit(user.name, `${v.ref} paid`) })
  // A visit the fitter never closed stays on the diary until the office does.
  route('POST', '/api/visits/:id/done', 'staff', ({ params, user }) => { const v = visit(params.id); must(v.state === 'booked' && v.date < today(), 'Only a past visit left open', 409); run("UPDATE visits SET state='done' WHERE id=?", v.id); audit(user.name, `${v.ref} closed by office`) })
  route('POST', '/api/fitters', 'owner', ({ body, user }) => { const name = str(body.name, 'Name', 40); const days = list(String(body.days)).map(Number).filter((d) => d >= 0 && d <= 6); must(days.length, 'Working days as 0 to 6, Sunday is 0'); const away = list(String(body.away ?? '')).map((d) => day(d, 'Day off')); run('INSERT INTO fitters(id,token,name,skills,days,away) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET skills=excluded.skills, days=excluded.days, away=excluded.away', id(), id() + id(), name, list(str(body.skills, 'Skills', 100)).join(', '), days.join(','), away.join(',')); audit(user.name, `fitter ${name} saved`); const f = get('SELECT * FROM fitters WHERE name=?', name); return { token: f.token, clashes: all("SELECT ref, date FROM visits WHERE (fitter=? OR mate=?) AND state='booked' AND date>=?", f.id, f.id, today()).filter((v) => !works(f, v.date)) } })
  route('POST', '/api/pieces', 'owner', ({ body }) => { run('INSERT INTO pieces VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET minutes=excluded.minutes, price=excluded.price, skill=excluded.skill, two=excluded.two', id(), str(body.name, 'Item', 60), int(body.minutes, 'Minutes', 5, 240), int(body.price, 'Price', 0, 1e7), str(body.skill, 'Skill', 30).toLowerCase(), body.two ? 1 : 0) })

  route('GET', '/api/public/pieces', 'anyone', () => ({ company: setting('company'), currency: setting('currency'), callOut: Number(setting('callOut')), pieces: all('SELECT id, name, price, minutes, two FROM pieces ORDER BY price') }))
  route('POST', '/api/public/openings', 'anyone', ({ body, req }) => { limit('open:' + req.socket.remoteAddress, 60); const j = job(body.items); return { price: j.price, minutes: j.minutes, people: j.two ? 2 : 1, days: openings(j) } })
  route('POST', '/api/public/book', 'anyone', ({ body, req }) => { limit('fit:' + req.socket.remoteAddress, 10); return book(body) })
  const byToken = (t) => { const v = get('SELECT * FROM visits WHERE token=?', t); must(v, 'Booking not found', 404); return v }
  const view = (v) => { const ls = linesOf(v); return { company: setting('company'), currency: setting('currency'), ref: v.ref, state: v.state, date: v.date, half: v.half, price: v.price, note: v.state === 'needs a return' ? v.note : '', crew: [nameOf(v.fitter), nameOf(v.mate)].filter(Boolean), lines: ls.map((l) => `${l.qty} × ${l.name}`), days: ['booked', 'needs a return'].includes(v.state) ? openings({ minutes: v.state === 'booked' ? v.minutes : Math.min(v.minutes, 60), two: v.state === 'booked' && !!v.mate, skills: [...new Set(ls.map((l) => l.skill))] }, v.id) : [] } }
  route('GET', '/api/public/visit/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/visit/:token', 'anyone', ({ params, body, req }) => { limit('fit2:' + req.socket.remoteAddress, 30); const v = byToken(params.token); if (body.action === 'move') move(v, body); else if (body.action === 'return') comeBack(v, body); else { must(body.action === 'cancel', 'Unknown action'); cancel(v) } return view(byToken(params.token)) })
  const fitter = (t) => { const f = get('SELECT * FROM fitters WHERE token=?', t); must(f, 'That link does not work', 404); return f }
  const round = (f) => ({ company: setting('company'), name: f.name, today: today(), visits: all("SELECT * FROM visits WHERE (fitter=? OR mate=?) AND date>=? AND state<>'cancelled' ORDER BY date, half DESC", f.id, f.id, today()).map((v) => { const x = full(v); return { id: x.id, ref: x.ref, date: x.date, half: x.half, state: x.state, name: x.name, address: x.address, note: x.note, lines: x.lines.map((l) => `${l.qty} × ${l.name}`), with: [x.fitter_name, x.mate_name].filter((n) => n && n !== f.name) } }) })
  route('GET', '/api/public/fitter/:token', 'anyone', ({ params }) => round(fitter(params.token)))
  route('POST', '/api/public/fitter/:token', 'anyone', ({ params, body, req }) => { limit('fitr:' + req.socket.remoteAddress, 60); finish(fitter(params.token), body.visit, body); return round(fitter(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'assembly_quote', description: 'Price, time and free days for furniture by item name, like {"Desk":1}', inputSchema: object({ items: { type: 'object' } }, ['items']), run: (a) => { const items = {}; for (const [n, q] of Object.entries(a.items ?? {})) { const p = get('SELECT id FROM pieces WHERE lower(name)=lower(?)', n); must(p, `Not on the list: ${n}`); items[p.id] = q } const j = job(items); return { price: j.price, minutes: j.minutes, people: j.two ? 2 : 1, days: openings(j).slice(0, 7) } } },
    { name: 'returns_needed', description: 'Visits that need a second trip', inputSchema: object({}), run: () => all("SELECT ref, note FROM visits WHERE state='needs a return'") },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Flatpack Friend is running: http://localhost:${await build().listen()}`)
