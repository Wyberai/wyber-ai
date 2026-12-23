// Lensloan: glass for the job. Every lens is a serial-numbered copy; loans are
// priced by the day with a week rate, a deposit or insurance is required,
// condition is recorded out and back with photos of marks in words, and damage
// takes a copy out for service.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS models(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, mount TEXT NOT NULL, kind TEXT NOT NULL, daily INTEGER NOT NULL, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS copies(id TEXT PRIMARY KEY, model TEXT NOT NULL, serial TEXT UNIQUE NOT NULL, condition TEXT NOT NULL, service_from TEXT, service_note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS loans(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, copy TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, cover TEXT NOT NULL, fee INTEGER NOT NULL, deposit INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'reserved', id_seen TEXT, out_note TEXT, out_at TEXT, back_note TEXT, back_at TEXT, late_fee INTEGER NOT NULL DEFAULT 0, damage INTEGER NOT NULL DEFAULT 0);
`
const DAY = 864e5
export const nights = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1
// Seven days cost four; the rest of the week never costs more than a further week.
export const price = (daily, days) => Math.floor(days / 7) * daily * 4 + Math.min(days % 7, 4) * daily
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lensloan', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3161), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Lensloan', currency: 'USD', deposit: '20', buffer: '1' })
      if (process.env.SAMPLE !== 'off' && !all('SELECT 1 FROM models').length) for (const [n, m, k, d, v, serials] of [['24-70mm f/2.8', 'Sony E', 'Zoom', 2800, 210000, ['S24-0113', 'S24-0247']], ['70-200mm f/2.8', 'Canon RF', 'Zoom', 3600, 260000, ['C70-0081']], ['85mm f/1.4', 'Sony E', 'Portrait', 2200, 150000, ['S85-0305', 'S85-0310']], ['15-35mm f/2.8', 'Canon RF', 'Wide', 3000, 220000, ['C15-0042']]]) { const mid = id(); run('INSERT INTO models VALUES(?,?,?,?,?,?)', mid, n, m, k, d, v); for (const s of serials) run('INSERT INTO copies(id,model,serial,condition) VALUES(?,?,?,?)', id(), mid, s, 'Clean glass, no marks') }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'deposit', 'buffer'] })
  const today = () => isoDay(now())
  const LIVE = "state IN ('reserved','out')"
  // A day between loans for cleaning and checking; an overdue lens is not on the shelf.
  const freeCopy = (c, starts, ends) => { if (c.service_from) return false; const gap = Number(setting('buffer')); if (get("SELECT 1 FROM loans WHERE copy=? AND state='out' AND ends<?", c.id, today())) return false; return !get(`SELECT 1 FROM loans WHERE copy=? AND ${LIVE} AND starts<=? AND ends>=?`, c.id, addDays(ends, gap), addDays(starts, -gap)) }
  const copiesOf = (mid) => all('SELECT * FROM copies WHERE model=? ORDER BY serial', mid)
  const model = (mid) => { const m = get('SELECT * FROM models WHERE id=?', String(mid)); must(m, 'Lens not found', 404); return m }
  const span = (b) => { const starts = day(b.starts, 'From'), ends = day(b.ends, 'To'); must(starts >= today() && starts <= addDays(today(), 180), 'Choose a date in the next six months'); must(ends >= starts && nights(starts, ends) <= 30, 'Loans are up to 30 days'); return { starts, ends, days: nights(starts, ends) } }

  const reserve = (b) => tx(() => { const m = model(b.model), s = span(b); const c = copiesOf(m.id).find((x) => freeCopy(x, s.starts, s.ends)); must(c, `No ${m.name} free for those days`, 409); must(['deposit', 'own insurance'].includes(b.cover), 'Deposit or your own insurance?'); const fee = price(m.daily, s.days), deposit = b.cover === 'deposit' ? Math.round((m.value * Number(setting('deposit'))) / 100) : 0; const token = id() + id(), ref = 'LL' + String(get('SELECT COUNT(*) n FROM loans').n + 101), to = email(b.email); run('INSERT INTO loans(id,token,ref,copy,starts,ends,name,email,phone,cover,fee,deposit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, ref, c.id, s.starts, s.ends, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), b.cover, fee, deposit); notify(to, `${ref}: ${m.name} from ${s.starts}`, `Bring photo ID. /?loan=${token}`); emit('loan.reserved', { ref }); return { token, ref, fee, deposit } })
  const loan = (lid) => { const l = get('SELECT * FROM loans WHERE id=?', String(lid)); must(l, 'Loan not found', 404); return l }
  const handOut = (lid, b, user) => tx(() => { const l = loan(lid); must(l.state === 'reserved', `It is ${l.state}`, 409); must(l.starts <= today() && l.ends >= today(), 'Not for today', 409); must(!get("SELECT 1 FROM loans WHERE copy=? AND state='out'", l.copy), 'That copy is not back yet: swap it first', 409); must(b.id_seen, 'Check photo ID first', 409); must(l.cover === 'deposit' || str(b.policy, 'Insurance policy number', 60), 'Insurance details needed'); const note = str(b.condition, 'Condition going out', 300); run("UPDATE loans SET state='out', id_seen=?, out_note=?, out_at=? WHERE id=?", b.policy ? `ID, policy ${String(b.policy).slice(0, 60)}` : 'ID', note, today(), l.id); audit(user.name, `${l.ref} out`) })
  // Late days are charged at the day rate; damage sends the copy to the bench.
  const takeBack = (lid, b, user) => tx(() => { const l = loan(lid); must(l.state === 'out', 'It is not out', 409); const m = get('SELECT m.* FROM models m JOIN copies c ON c.model=m.id WHERE c.id=?', l.copy); const late = Math.max(0, nights(l.ends, today()) - 1); const damage = int(b.damage || 0, 'Damage charge', 0, m.value); const note = str(b.condition, 'Condition coming back', 300); must(damage <= (l.cover === 'deposit' ? l.deposit : m.value), 'More than the deposit held: invoice it separately', 409); run("UPDATE loans SET state='back', back_note=?, back_at=?, late_fee=?, damage=? WHERE id=?", note, today(), late * m.daily, damage, l.id); run('UPDATE copies SET condition=? WHERE id=?', note, l.copy); if (b.service) run('UPDATE copies SET service_from=?, service_note=? WHERE id=?', today(), note, l.copy); notify(l.email, `${l.ref} is back`, `Late fee ${late * m.daily}, damage ${damage}. /?loan=${l.token}`); audit(user.name, `${l.ref} back${b.service ? ', to service' : ''}`); emit('loan.returned', { ref: l.ref }) })
  const cancel = (l, who) => tx(() => { must(l.state === 'reserved', 'It cannot be cancelled now', 409); run("UPDATE loans SET state='cancelled' WHERE id=?", l.id); audit(who, `${l.ref} cancelled`) })
  // When a copy breaks or is overdue, move the next reservation onto another one.
  const swapCopy = (lid, user) => tx(() => { const l = loan(lid); must(l.state === 'reserved', 'Only reservations move', 409); const cur = get('SELECT * FROM copies WHERE id=?', l.copy); const other = copiesOf(cur.model).find((c) => c.id !== cur.id && freeCopy(c, l.starts, l.ends)); must(other, 'No other copy is free: ring the customer', 409); run('UPDATE loans SET copy=? WHERE id=?', other.id, l.id); audit(user.name, `${l.ref} moved to ${other.serial}`); return { serial: other.serial } })

  const full = (l) => { const { token, ...rest } = l; const c = get('SELECT c.*, m.name model_name, m.mount FROM copies c JOIN models m ON m.id=c.model WHERE c.id=?', l.copy); return { ...rest, serial: c.serial, lens: c.model_name, mount: c.mount, condition: c.condition, overdue: l.state === 'out' && l.ends < today(), problem: l.state === 'reserved' && (!!c.service_from || !!get("SELECT 1 FROM loans WHERE copy=? AND state='out' AND ends<?", c.id, today())) } }
  const copyStage = (c) => (c.service_from ? 'service' : get("SELECT 1 FROM loans WHERE copy=? AND state='out'", c.id) ? 'out' : 'in case')
  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), loans: all("SELECT * FROM loans WHERE state IN ('reserved','out') OR back_at>=? ORDER BY state='back', starts", addDays(today(), -14)).map(full), models: all('SELECT * FROM models ORDER BY mount, name').map((m) => ({ ...m, copies: copiesOf(m.id).map((c) => ({ ...c, stage: copyStage(c), loans: get('SELECT COUNT(*) n FROM loans WHERE copy=? AND state IN (\'out\',\'back\')', c.id).n, earned: get("SELECT COALESCE(SUM(fee+late_fee),0) n FROM loans WHERE copy=? AND state='back'", c.id).n })) })) }))
  route('POST', '/api/loans/:id/out', 'staff', ({ params, body, user }) => handOut(params.id, body, user))
  route('POST', '/api/loans/:id/back', 'staff', ({ params, body, user }) => takeBack(params.id, body, user))
  route('POST', '/api/loans/:id/swap', 'staff', ({ params, user }) => swapCopy(params.id, user))
  route('POST', '/api/loans/:id/cancel', 'staff', ({ params, user }) => cancel(loan(params.id), user.name))
  route('POST', '/api/copies/:id/service', 'staff', ({ params, body, user }) => { const c = get('SELECT * FROM copies WHERE id=?', params.id); must(c, 'Copy not found', 404); if (body.fixed) run("UPDATE copies SET service_from=NULL, service_note='', condition=? WHERE id=?", str(body.note, 'Condition now', 300), c.id); else run('UPDATE copies SET service_from=?, service_note=? WHERE id=?', today(), str(body.note, 'What is wrong', 300), c.id); audit(user.name, `${c.serial} ${body.fixed ? 'back in case' : 'to service'}`) })
  route('POST', '/api/models', 'owner', ({ body }) => { run('INSERT INTO models VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET mount=excluded.mount, kind=excluded.kind, daily=excluded.daily, value=excluded.value', id(), str(body.name, 'Lens', 60), str(body.mount, 'Mount', 30), str(body.kind, 'Kind', 30), int(body.daily, 'Day rate', 1, 1e7), int(body.value, 'Value', 0, 1e9)) })
  route('POST', '/api/copies', 'owner', ({ body }) => { const m = model(body.model), serial = str(body.serial, 'Serial', 40).toUpperCase(); must(!get('SELECT 1 FROM copies WHERE serial=?', serial), 'That serial is listed', 409); run('INSERT INTO copies(id,model,serial,condition) VALUES(?,?,?,?)', id(), m.id, serial, str(body.condition, 'Condition', 300)) })

  route('GET', '/api/public/lenses', 'anyone', ({ query }) => { const starts = query.starts ? day(query.starts) : today(), ends = query.ends ? day(query.ends) : starts; must(ends >= starts, 'The end is before the start'); return { shop: setting('shop'), currency: setting('currency'), today: today(), starts, ends, days: nights(starts, ends), lenses: all('SELECT * FROM models ORDER BY mount, name').map((m) => { const c = copiesOf(m.id); const free = c.filter((x) => freeCopy(x, starts, ends)).length; return { id: m.id, name: m.name, mount: m.mount, kind: m.kind, daily: m.daily, week: price(m.daily, 7), fee: price(m.daily, nights(starts, ends)), deposit: Math.round((m.value * Number(setting('deposit'))) / 100), free, stage: free ? 'in case' : c.every((x) => x.service_from) ? 'service' : 'out' } }) } })
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('lens:' + req.socket.remoteAddress, 8); return reserve(body) })
  const byToken = (t) => { const l = get('SELECT * FROM loans WHERE token=?', t); must(l, 'Loan not found', 404); return l }
  const view = (l) => { const x = full(l); return { shop: setting('shop'), currency: setting('currency'), ref: x.ref, lens: x.lens, mount: x.mount, serial: x.serial, starts: x.starts, ends: x.ends, state: x.state, overdue: x.overdue, fee: x.fee, deposit: x.deposit, late_fee: x.late_fee, damage: x.damage, out_note: x.out_note, back_note: x.back_note } }
  route('GET', '/api/public/loan/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/loan/:token/cancel', 'anyone', ({ params }) => { cancel(byToken(params.token), 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'lens_availability', description: 'Which lenses are free between two dates, with the price', inputSchema: object({ starts: { type: 'string' }, ends: { type: 'string' } }, ['starts', 'ends']), run: (a) => { const s = day(a.starts), e = day(a.ends); must(e >= s, 'The end is before the start'); return all('SELECT * FROM models').map((m) => ({ lens: m.name, mount: m.mount, free: copiesOf(m.id).filter((c) => freeCopy(c, s, e)).length, fee: price(m.daily, nights(s, e)) })) } },
    { name: 'overdue', description: 'Loans past their return date', inputSchema: object({}), run: () => all("SELECT * FROM loans WHERE state='out' AND ends<?", today()).map((l) => ({ ref: l.ref, due: l.ends })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lensloan is running: http://localhost:${await build().listen()}`)
