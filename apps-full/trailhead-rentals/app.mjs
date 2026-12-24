// Trailhead Rentals: outdoor gear by the day. Numbered units, availability by
// date with a drying day after each hire, deposits, returns with damage, repairs.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS kits(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, rate INTEGER NOT NULL, deposit INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS units(id TEXT PRIMARY KEY, kit TEXT NOT NULL REFERENCES kits(id), tag TEXT UNIQUE NOT NULL, state TEXT NOT NULL DEFAULT 'ready', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS hires(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, start TEXT NOT NULL, finish TEXT NOT NULL, total INTEGER NOT NULL, deposit INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', returned TEXT, charge INTEGER NOT NULL DEFAULT 0, charge_note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS picks(hire TEXT NOT NULL, unit TEXT NOT NULL);
`
export const span = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'trailhead-rentals', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3106), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Trailhead Rentals', currency: 'USD', dryDays: '1', lateFee: '1500' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM kits').length) return
      for (const [n, a, r, d, tag, q] of [['Two person tent', 'Freestanding, 2.4 kg', 1400, 8000, 'TEN', 4], ['Down sleeping bag', 'Comfort to -5 C', 900, 5000, 'BAG', 6], ['65 L backpack', 'Adjustable back', 700, 4000, 'PCK', 3], ['Canister stove', 'With pot set', 400, 2000, 'STV', 5], ['Kayak and paddle', 'Sit on top', 3500, 15000, 'KYK', 2]]) { const k = id(); run('INSERT INTO kits VALUES(?,?,?,?,?)', k, n, a, r, d); for (let i = 1; i <= q; i++) run('INSERT INTO units(id,kit,tag) VALUES(?,?,?)', id(), k, `${tag}-${i}`) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'dryDays', 'lateFee'] })
  const today = () => isoDay(now())

  // A unit is taken from the first day until it has dried after coming back. Late gear stays taken.
  const freeUnits = (kit, start, finish) => { const dry = Number(setting('dryDays')); return all("SELECT u.id, u.tag FROM units u WHERE u.kit=? AND u.state='ready' AND NOT EXISTS (SELECT 1 FROM picks p JOIN hires h ON h.id=p.hire WHERE p.unit=u.id AND h.state IN ('booked','out') AND h.start<=? AND (CASE WHEN h.state='out' AND h.finish<? THEN ? ELSE h.finish END)>=?) ORDER BY u.tag", kit, addDays(finish, dry), today(), today(), addDays(start, -dry)) }
  const dates = (s, f) => { const start = day(s), finish = day(f); must(start >= today(), 'That day has gone'); must(finish >= start, 'Return is before collection'); must(span(start, finish) <= 21, 'Hires are up to 21 days'); return { start, finish, days: span(start, finish) } }
  const price = (kit, days) => kit.rate * (days > 6 ? days - Math.floor(days / 7) : days)
  const stage = (free) => (free === 0 ? 'out' : free === 1 ? 'low' : 'ready')
  const catalogue = (start, finish) => all('SELECT * FROM kits ORDER BY name').map((k) => { const free = freeUnits(k.id, start, finish).length; return { ...k, free, stage: stage(free), price: price(k, span(start, finish)) } })

  const reserve = (b) => tx(() => {
    const { start, finish, days } = dates(b.start, b.finish)
    const items = (Array.isArray(b.items) ? b.items : []).filter((i) => Number(i.qty) > 0)
    must(items.length, 'Choose some gear')
    let total = 0, deposit = 0; const picked = []
    for (const i of items) { const k = get('SELECT * FROM kits WHERE id=?', String(i.kit)); must(k, 'Gear not found', 404); const qty = int(i.qty, 'Quantity', 1, 10); const free = freeUnits(k.id, start, finish); must(free.length >= qty, free.length ? `Only ${free.length} × ${k.name} free then` : `${k.name} is all out then`, 409); picked.push(...free.slice(0, qty)); total += price(k, days) * qty; deposit += k.deposit * qty }
    const hid = id(), token = id() + id(), ref = 'T' + String(get('SELECT COUNT(*) n FROM hires').n + 301), to = email(b.email)
    run('INSERT INTO hires(id,token,ref,name,email,phone,start,finish,total,deposit) VALUES(?,?,?,?,?,?,?,?,?,?)', hid, token, ref, str(b.name, 'Name', 60), to, str(b.phone, 'Phone', 30), start, finish, total, deposit)
    for (const u of picked) run('INSERT INTO picks VALUES(?,?)', hid, u.id)
    notify(to, `${ref}: collect ${start}`, `/?hire=${token}`); emit('hire.booked', { ref, start, finish })
    return { token, ref }
  })
  const units = (hid) => all('SELECT u.id, u.tag, k.name kit FROM picks p JOIN units u ON u.id=p.unit JOIN kits k ON k.id=u.kit WHERE p.hire=? ORDER BY u.tag', hid)
  const hire = (h) => { const x = get('SELECT * FROM hires WHERE id=?', String(h)); must(x, 'Hire not found', 404); return x }
  const daysLate = (h) => (h.state === 'out' && h.finish < today() ? span(h.finish, today()) - 1 : 0)
  const shape = (h) => ({ ...h, token: undefined, units: units(h.id), late: daysLate(h) })
  const giveOut = (hid, user) => { const h = hire(hid); must(h.state === 'booked', 'Not waiting to go out', 409); must(h.start <= today(), `Not until ${h.start}`, 409); run("UPDATE hires SET state='out' WHERE id=?", h.id); audit(user.name, `${h.ref} went out`) }
  const takeBack = (hid, b, user) => tx(() => { const h = hire(hid); must(h.state === 'out', 'That gear is not out', 409); const damaged = new Set(Array.isArray(b.damaged) ? b.damaged.map(String) : []); const mine = units(h.id); for (const tag of damaged) must(mine.some((u) => u.tag === tag), `${tag} was not on this hire`); const late = daysLate(h) * Number(setting('lateFee')) * mine.length; const harm = damaged.size ? int(b.charge ?? 0, 'Damage charge', 0, 1e8) : 0; const note = damaged.size ? str(b.note, 'What is damaged', 300) : ''; for (const u of mine) if (damaged.has(u.tag)) run("UPDATE units SET state='repair', note=? WHERE id=?", note, u.id); run("UPDATE hires SET state='returned', returned=?, charge=?, charge_note=? WHERE id=?", today(), late + harm, note, h.id); audit(user.name, `${h.ref} returned`); return { late, damage: harm, refund: Math.max(0, h.deposit - late - harm) } })
  const cancel = (h, who) => { must(h.state === 'booked', 'Too late to cancel', 409); run("UPDATE hires SET state='cancelled' WHERE id=?", h.id); audit(who, `cancelled ${h.ref}`) }

  route('GET', '/api/counter', 'staff', () => ({ today: today(), currency: setting('currency'), hires: all("SELECT * FROM hires WHERE state IN ('booked','out') OR returned>=? ORDER BY start, ref", addDays(today(), -7)).map(shape), units: all('SELECT u.*, k.name kit_name FROM units u JOIN kits k ON k.id=u.kit ORDER BY u.tag'), kits: all('SELECT * FROM kits ORDER BY name') }))
  route('POST', '/api/hires/:id/out', 'staff', ({ params, user }) => giveOut(params.id, user))
  route('POST', '/api/hires/:id/back', 'staff', ({ params, body, user }) => takeBack(params.id, body, user))
  route('POST', '/api/hires/:id/cancel', 'staff', ({ params, user }) => cancel(hire(params.id), user.name))
  route('POST', '/api/units/:id', 'staff', ({ params, body, user }) => { const u = get('SELECT * FROM units WHERE id=?', params.id); must(u, 'Unit not found', 404); must(['ready', 'repair', 'retired'].includes(body.state), 'Ready, repair or retired'); run('UPDATE units SET state=?, note=? WHERE id=?', body.state, text(body.note, 300), u.id); audit(user.name, `${u.tag} ${body.state}`) })
  route('POST', '/api/kits', 'owner', ({ body }) => tx(() => { const name = str(body.name, 'Name', 60); run('INSERT INTO kits VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, rate=excluded.rate, deposit=excluded.deposit', id(), name, str(body.about, 'Description', 120), int(body.rate, 'Day rate', 0, 1e7), int(body.deposit, 'Deposit', 0, 1e8)); const kit = get('SELECT id FROM kits WHERE name=?', name).id; const prefix = name.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase() || 'KIT'; for (let i = 0; i < int(body.add ?? 0, 'Units to add', 0, 100); i++) { let n = 1; while (get('SELECT 1 FROM units WHERE tag=?', `${prefix}-${n}`)) n++; run('INSERT INTO units(id,kit,tag) VALUES(?,?,?)', id(), kit, `${prefix}-${n}`) } }))

  route('GET', '/api/public/gear', 'anyone', ({ query }) => { const { start, finish, days } = dates(query.start || addDays(today(), 1), query.finish || addDays(today(), 2)); return { shop: setting('shop'), currency: setting('currency'), today: today(), start, finish, days, kits: catalogue(start, finish).map(({ free, ...k }) => ({ ...k, free: Math.min(free, 10) })) } })
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('hire:' + req.socket.remoteAddress, 15); return reserve(body) })
  const byToken = (t) => { const h = get('SELECT * FROM hires WHERE token=?', t); must(h, 'Hire not found', 404); return h }
  const view = (h) => ({ shop: setting('shop'), currency: setting('currency'), ref: h.ref, start: h.start, finish: h.finish, total: h.total, deposit: h.deposit, state: h.state, charge: h.charge, note: h.charge_note, late: daysLate(h), items: units(h.id).map((u) => `${u.kit} (${u.tag})`) })
  route('GET', '/api/public/hire/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/hire/:token/cancel', 'anyone', ({ params, req }) => { limit('uncancel:' + req.socket.remoteAddress, 10); const h = byToken(params.token); must(h.start > today(), 'On the day, ring the shop', 409); cancel(h, 'customer'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'availability', description: 'Free units of each kind between two dates (YYYY-MM-DD)', inputSchema: object({ start: { type: 'string' }, finish: { type: 'string' } }, ['start', 'finish']), run: (a) => { const { start, finish } = dates(a.start, a.finish); return catalogue(start, finish).map((k) => ({ name: k.name, free: k.free })) } },
    { name: 'due_back', description: 'Gear that is out, with due date and days late', inputSchema: object({}), run: () => all("SELECT * FROM hires WHERE state='out' ORDER BY finish").map((h) => ({ ref: h.ref, name: h.name, due: h.finish, late: daysLate(h), units: units(h.id).map((u) => u.tag) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Trailhead Rentals is running: http://localhost:${await build().listen()}`)
