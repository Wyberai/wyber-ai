// Clearwater Pools: blue water, no guesswork. A regular round by weekday, a
// written water reading on every visit with what was dosed, and out of range
// readings flagged until a later visit puts them right.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pools(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, kind TEXT NOT NULL, litres INTEGER NOT NULL, about TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', weekday INTEGER, every INTEGER, next TEXT, price INTEGER, access TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, pool TEXT NOT NULL REFERENCES pools(id) ON DELETE CASCADE, date TEXT NOT NULL, chlorine REAL NOT NULL, ph REAL NOT NULL, alkalinity INTEGER NOT NULL, dosed TEXT NOT NULL, note TEXT NOT NULL, price INTEGER NOT NULL, paid TEXT, UNIQUE(pool, date));
`
export const KINDS = ['Home', 'Holiday let', 'Hot tub']
// Ranges for a chlorine pool; hot tubs run a little higher.
export const ranges = (kind) => ({ chlorine: kind === 'Hot tub' ? [3, 5] : [1, 3], ph: [7.2, 7.6], alkalinity: [80, 120] })
export const flags = (kind, v) => Object.entries(ranges(kind)).flatMap(([k, [lo, hi]]) => (v[k] < lo ? [`${k} low`] : v[k] > hi ? [`${k} high`] : []))
const num = (v, label, lo, hi) => { const n = Number(v); must(v !== '' && v != null && Number.isFinite(n) && n >= lo && n <= hi, `${label} between ${lo} and ${hi}`); return n }
const onWeekday = (from, weekday) => { let d = from; while (new Date(d + 'T12:00:00').getDay() !== weekday) d = addDays(d, 1); return d }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'clearwater-pools', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3345), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Clearwater Pools', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const pool = (pid) => { const p = get('SELECT * FROM pools WHERE id=?', String(pid)); must(p, 'Pool not found', 404); return p }
  const visits = (p, n) => all('SELECT id, date, chlorine, ph, alkalinity, dosed, note, price, paid FROM visits WHERE pool=? ORDER BY date DESC LIMIT ?', p.id, n).map((v) => ({ ...v, flags: flags(p.kind, v) }))
  const ask = (b) => tx(() => { must(KINDS.includes(b.kind), 'What kind of pool?'); const token = id() + id(), mail = email(b.email); run('INSERT INTO pools(id,token,name,email,phone,address,kind,litres,about) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.kind, int(b.litres, 'Litres', 300, 500000), str(b.about, 'What is going on', 600)); notify(mail, 'We will arrange a water test', `Or ring ${setting('phone')}.`); emit('pool.asked', { kind: b.kind }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = pool(pid)
    if (b.what === 'round') { const weekday = int(b.weekday, 'Day', 0, 6), every = int(b.every, 'Weeks', 1, 8); run("UPDATE pools SET state='round', weekday=?, every=?, price=?, access=?, next=? WHERE id=?", weekday, every, int(b.price, 'Price per visit', 1, 1e7), text(b.access, 200), onWeekday(addDays(today(), 1), weekday), p.id); notify(p.email, 'You are on the round', `First visit ${onWeekday(addDays(today(), 1), weekday)}.`) }
    else if (b.what === 'skip') { must(p.state === 'round', 'Not on the round', 409); run('UPDATE pools SET next=? WHERE id=?', addDays(p.next, p.every * 7), p.id) }
    else if (b.what === 'stop') run("UPDATE pools SET state='stopped', next=NULL WHERE id=?", p.id)
    else { must(b.what === 'visit', 'Unknown action'); must(p.state === 'round', 'Put them on the round first', 409); must(!get('SELECT 1 FROM visits WHERE pool=? AND date=?', p.id, today()), 'Already recorded today', 409)
      const v = { chlorine: num(b.chlorine, 'Chlorine', 0, 20), ph: num(b.ph, 'pH', 5, 9.5), alkalinity: Math.round(num(b.alkalinity, 'Alkalinity', 0, 500)) }
      const bad = flags(p.kind, v), dosed = text(b.dosed, 300)
      must(!bad.length || dosed, `Say what you dosed: ${bad.join(', ')}`)
      run('INSERT INTO visits(id,pool,date,chlorine,ph,alkalinity,dosed,note,price) VALUES(?,?,?,?,?,?,?,?,?)', id(), p.id, today(), v.chlorine, v.ph, v.alkalinity, dosed, text(b.note, 600), p.price)
      let next = p.next; while (next <= today()) next = addDays(next, p.every * 7)
      run('UPDATE pools SET next=? WHERE id=?', next, p.id)
      notify(p.email, `Water report ${today()}`, `Chlorine ${v.chlorine}, pH ${v.ph}, alkalinity ${v.alkalinity}. ${dosed ? `Dosed: ${dosed}.` : 'All in range.'}`)
      emit('visit.recorded', { flags: bad.length }) }
    audit(user.name, `${b.what} ${p.address}`)
  })
  const own = (token) => { const p = get('SELECT * FROM pools WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), address: p.address, kind: p.kind, state: p.state, next: p.next, price: p.price, ranges: ranges(p.kind), visits: visits(p, 12) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), kinds: KINDS }))
  route('POST', '/api/public/pools', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/pool/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('GET', '/api/round', 'staff', () => { const t = today(); const list = all("SELECT * FROM pools WHERE state<>'stopped' ORDER BY next, address").map(({ token, ...p }) => { const last = visits(p, 1)[0]; return { ...p, last: last ?? null, owing: get('SELECT COALESCE(SUM(price),0) n FROM visits WHERE pool=? AND paid IS NULL', p.id).n } }); return { today: t, currency: setting('currency'), pools: list, due: list.filter((p) => p.state === 'round' && p.next <= t).map((p) => p.id), watch: list.filter((p) => p.last?.flags.length).map((p) => ({ id: p.id, address: p.address, flags: p.last.flags, date: p.last.date })) } })
  route('POST', '/api/pools/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/pools/:id/paid', 'staff', ({ params, user }) => { const p = pool(params.id); must(run('UPDATE visits SET paid=? WHERE pool=? AND paid IS NULL', today(), p.id).changes, 'Nothing owing', 409); audit(user.name, `took payment ${p.address}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'water_watch', description: 'Pools whose last reading was out of range. No addresses or names.', inputSchema: object({}), run: () => all("SELECT * FROM pools WHERE state='round'").flatMap((p) => { const v = visits(p, 1)[0]; return v?.flags.length ? [{ kind: p.kind, date: v.date, flags: v.flags }] : [] }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Clearwater Pools is running: http://localhost:${await build().listen()}`)
