// Dockside: a marina. Berths with length limits, boats, stays priced per metre
// per night with no overlaps, arrivals and departures, and a harbour bill.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS berths(code TEXT PRIMARY KEY, pontoon TEXT NOT NULL, max_cm INTEGER NOT NULL, power INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stays(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, berth TEXT NOT NULL REFERENCES berths(code), boat TEXT NOT NULL, length_cm INTEGER NOT NULL, skipper TEXT NOT NULL, email TEXT NOT NULL, arrive TEXT NOT NULL, depart TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'reserved', paid INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS extras(id TEXT PRIMARY KEY, stay TEXT NOT NULL REFERENCES stays(id), what TEXT NOT NULL, amount INTEGER NOT NULL);
`
const nights = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'dockside', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3062), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { marina: 'Gull Point Marina', currency: 'USD', rate: '250' })
      if (process.env.SAMPLE !== 'off') for (const [pontoon, sizes] of [['A', [800, 800, 1000, 1000]], ['B', [1200, 1200, 1500, 1800]]]) sizes.forEach((max, i) => run('INSERT OR IGNORE INTO berths VALUES(?,?,?,?)', pontoon + (i + 1), pontoon, max, i % 2 === 0 ? 1 : 0))
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['marina', 'currency', 'rate'] })
  const today = () => isoDay(now())

  const stay = (s) => { const x = get('SELECT * FROM stays WHERE id=?', String(s)); must(x, 'Stay not found', 404); return x }
  const metres = (cm) => Math.ceil(cm / 100)
  const bill = (s) => { const n = Math.max(1, nights(s.arrive, s.depart)); const berthing = n * metres(s.length_cm) * Number(setting('rate')); const extras = all('SELECT what, amount FROM extras WHERE stay=?', s.id); const total = berthing + extras.reduce((a, x) => a + x.amount, 0); return { nights: n, berthing, extras, total, owing: total - s.paid } }
  // A stay holds the berth from arrival until the departure morning.
  const free = (berth, arrive, depart, skip = '') => !get("SELECT 1 FROM stays WHERE berth=? AND id<>? AND stage IN ('reserved','moored') AND arrive<? AND depart>?", berth, skip, depart, arrive)
  const fits = (lengthCm, arrive, depart) => all('SELECT * FROM berths WHERE max_cm>=? ORDER BY max_cm, code', lengthCm).filter((b) => free(b.code, arrive, depart))
  const parse = (b) => { const arrive = day(b.arrive), depart = day(b.depart); must(depart > arrive, 'Departure must be after arrival'); must(arrive >= today(), 'Arrival has passed'); must(nights(arrive, depart) <= 180, 'Up to 180 nights'); const length = int(b.lengthCm, 'Length in cm', 200, 6000); return { arrive, depart, length } }
  const reserve = (b) => tx(() => {
    const { arrive, depart, length } = parse(b)
    const berth = b.berth ? get('SELECT * FROM berths WHERE code=?', String(b.berth)) : fits(length, arrive, depart)[0]
    must(berth, b.berth ? 'Berth not found' : 'No berth of that size is free for those nights', 409)
    must(length <= berth.max_cm, `${berth.code} takes up to ${berth.max_cm / 100} m`, 409)
    must(free(berth.code, arrive, depart), `${berth.code} is taken for those nights`, 409)
    const sid = id(), token = id() + id(), to = email(b.email)
    run('INSERT INTO stays(id,token,berth,boat,length_cm,skipper,email,arrive,depart,created) VALUES(?,?,?,?,?,?,?,?,?,?)', sid, token, berth.code, str(b.boat, 'Boat name', 80), length, str(b.skipper, 'Skipper', 120), to, arrive, depart, now().getTime())
    notify(to, `Berth ${berth.code} reserved`, `${arrive} to ${depart}. /?stay=${token}`)
    emit('berth.reserved', { berth: berth.code, arrive })
    return { id: sid, berth: berth.code, token }
  })
  const arrive = (sid, user) => tx(() => { const s = stay(sid); must(s.stage === 'reserved', 'Not a reservation', 409); must(s.arrive <= today(), `They are due on ${s.arrive}`, 409); must(!get("SELECT 1 FROM stays WHERE berth=? AND stage='moored'", s.berth), `${s.berth} still has a boat in it`, 409); run("UPDATE stays SET stage='moored' WHERE id=?", s.id); audit(user.name, `${s.boat} arrived at ${s.berth}`) })
  const extend = (sid, depart) => tx(() => { const s = stay(sid); must(['reserved', 'moored'].includes(s.stage), 'This stay is over', 409); const to = day(depart); must(to > s.arrive && to >= today(), 'Choose a later date'); must(free(s.berth, s.arrive, to, s.id), `${s.berth} is booked by another boat then`, 409); run('UPDATE stays SET depart=? WHERE id=?', to, s.id) })
  const move = (sid, berth, user) => tx(() => { const s = stay(sid); must(['reserved', 'moored'].includes(s.stage), 'This stay is over', 409); const b = get('SELECT * FROM berths WHERE code=?', String(berth)); must(b, 'Berth not found', 404); must(s.length_cm <= b.max_cm, `${b.code} is too short`, 409); must(free(b.code, s.arrive, s.depart, s.id), `${b.code} is taken`, 409); run('UPDATE stays SET berth=? WHERE id=?', b.code, s.id); audit(user.name, `moved ${s.boat} to ${b.code}`) })
  // Nobody leaves owing money without it being recorded.
  const depart = (sid, b, user) => tx(() => {
    const s = stay(sid)
    must(s.stage === 'moored', 'They are not moored', 409)
    const final = { ...s, depart: today() > s.arrive ? today() : addDays(s.arrive, 1) }
    const owing = bill(final).owing
    const why = text(b.reason, 300)
    must(owing <= 0 || why, `${(owing / 100).toFixed(2)} is owing: take payment or give a reason`, 409)
    run("UPDATE stays SET stage='departed', depart=? WHERE id=?", final.depart, s.id)
    audit(user.name, `${s.boat} departed${why ? ': ' + why : ''}`)
  })
  const cancel = (sid) => { const s = stay(sid); must(s.stage === 'reserved', 'Only a reservation can be cancelled', 409); run("UPDATE stays SET stage='cancelled' WHERE id=?", s.id) }
  const pay = (sid, amount, user) => tx(() => { const s = stay(sid); const n = int(amount, 'Amount', 1, 1e10); must(n <= bill(s).owing, 'That is more than is owed', 409); run('UPDATE stays SET paid=paid+? WHERE id=?', n, s.id); audit(user.name, `received ${(n / 100).toFixed(2)} from ${s.boat}`) })
  const shape = ({ token, ...s }) => ({ ...s, token, bill: bill(s), overdue: s.stage === 'moored' && s.depart < today() })
  const overview = () => {
    const live = all("SELECT * FROM stays WHERE stage IN ('reserved','moored') ORDER BY arrive").map(shape)
    return { today: today(), berths: all('SELECT * FROM berths ORDER BY pontoon, code').map((b) => { const moored = live.find((s) => s.berth === b.code && s.stage === 'moored'); const next = live.find((s) => s.berth === b.code && s.stage === 'reserved'); return { ...b, status: moored ? (moored.depart <= today() ? 'due out' : 'moored') : next && next.arrive <= today() ? 'reserved' : 'empty', stay: moored ?? next ?? null } }), stays: live }
  }

  route('GET', '/api/harbour', 'staff', overview)
  route('GET', '/api/free', 'staff', ({ query }) => { const { arrive: a, depart: d, length } = parse(query.lengthCm ? { ...query, lengthCm: Number(query.lengthCm) } : query); return fits(length, a, d) })
  route('POST', '/api/stays', 'staff', ({ body }) => { const r = reserve(body); return { id: r.id, berth: r.berth } })
  route('POST', '/api/stays/:id/arrive', 'staff', ({ params, user }) => arrive(params.id, user))
  route('POST', '/api/stays/:id/depart', 'staff', ({ params, body, user }) => depart(params.id, body, user))
  route('POST', '/api/stays/:id/extend', 'staff', ({ params, body }) => extend(params.id, body.depart))
  route('POST', '/api/stays/:id/move', 'staff', ({ params, body, user }) => move(params.id, body.berth, user))
  route('POST', '/api/stays/:id/cancel', 'staff', ({ params }) => cancel(params.id))
  route('POST', '/api/stays/:id/extra', 'staff', ({ params, body }) => { const s = stay(params.id); must(s.stage !== 'cancelled', 'That stay was cancelled', 409); run('INSERT INTO extras VALUES(?,?,?,?)', id(), s.id, str(body.what, 'What', 80), int(body.amount, 'Amount', 1, 1e9)) })
  route('POST', '/api/stays/:id/pay', 'staff', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/berths', 'owner', ({ body }) => { const code = str(body.code, 'Berth', 8).toUpperCase(); must(!get('SELECT 1 FROM berths WHERE code=?', code), 'That berth exists', 409); run('INSERT INTO berths VALUES(?,?,?,?)', code, str(body.pontoon, 'Pontoon', 20), int(body.maxCm, 'Longest boat in cm', 200, 6000), body.power ? 1 : 0) })

  route('GET', '/api/public/marina', 'anyone', () => ({ marina: setting('marina'), currency: setting('currency'), rate: Number(setting('rate')), today: today() }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('reserve:' + req.socket.remoteAddress, 5); reserve({ ...body, berth: undefined }); return { ok: true } })
  route('GET', '/api/public/stay/:token', 'anyone', ({ params }) => { const s = get('SELECT * FROM stays WHERE token=?', params.token); must(s, 'That link does not work', 404); return { marina: setting('marina'), currency: setting('currency'), boat: s.boat, berth: s.berth, arrive: s.arrive, depart: s.depart, stage: s.stage, paid: s.paid, bill: bill(s) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'harbour', description: 'Each berth and who is in it or due', inputSchema: object({}), run: () => overview().berths.map((b) => ({ code: b.code, maxCm: b.max_cm, status: b.status, boat: b.stay?.boat ?? null, depart: b.stay?.depart ?? null })) },
    { name: 'free_berths', description: 'Berths free for a boat length between two dates', inputSchema: object({ arrive: s, depart: s, lengthCm: i }, ['arrive', 'depart', 'lengthCm']), run: (a) => { const x = parse(a); return fits(x.length, x.arrive, x.depart) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Dockside is running: http://localhost:${await build().listen()}`)
