// Coursemint: enrolments for short classes. Capacity with a fair waiting list,
// instalments, attendance, and a public timetable to apply from.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, title TEXT NOT NULL, tutor TEXT NOT NULL, start TEXT NOT NULL, sessions INTEGER NOT NULL, seats INTEGER NOT NULL, fee INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS enrolments(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, class_id TEXT NOT NULL REFERENCES classes(id), name TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL, fee INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, offer_until TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS marks(enrolment_id TEXT NOT NULL REFERENCES enrolments(id), session INTEGER NOT NULL, present INTEGER NOT NULL, PRIMARY KEY(enrolment_id, session));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'coursemint', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3029), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { school: 'The Making Rooms', currency: 'USD', hold: '3' })
      if (process.env.SAMPLE === 'off') return
      const start = addDays(isoDay(new Date()), 21)
      for (const c of [['c1', 'Pottery for beginners', 'Ines', 6, 8, 18000], ['c2', 'Conversational Spanish', 'Rafa', 8, 12, 14000], ['c3', 'Sourdough weekend', 'Bea', 2, 10, 9500]]) run('INSERT OR IGNORE INTO classes VALUES(?,?,?,?,?,?,?)', c[0], c[1], c[2], start, c[3], c[4], c[5])
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school', 'currency', 'hold'] })
  const today = () => isoDay(now())

  const klass = (cid) => { const c = get('SELECT * FROM classes WHERE id=?', String(cid)); must(c, 'Class not found', 404); return c }
  // A seat is taken by anyone placed, or holding an offer that has not run out.
  const taken = (cid) => get("SELECT COUNT(*) n FROM enrolments WHERE class_id=? AND (state='enrolled' OR (state='offered' AND offer_until>=?))", cid, today()).n
  function offerNext(cid) {
    const c = klass(cid)
    run("UPDATE enrolments SET state='lapsed' WHERE class_id=? AND state='offered' AND offer_until<?", cid, today())
    while (taken(cid) < c.seats) {
      const e = get("SELECT * FROM enrolments WHERE class_id=? AND state='waiting' ORDER BY created, rowid LIMIT 1", cid)
      if (!e) return
      const until = addDays(today(), Number(setting('hold')))
      run("UPDATE enrolments SET state='offered', offer_until=? WHERE id=?", until, e.id)
      notify(e.email, `A place on ${c.title}`, `It is yours until ${until}: /?place=${e.token}`)
      emit('place.offered', { class: c.title })
    }
  }
  const sweep = () => { for (const c of all('SELECT id FROM classes')) offerNext(c.id) }
  const classes = () => { sweep(); return all('SELECT * FROM classes ORDER BY start, title').map((c) => ({ ...c, taken: taken(c.id), left: Math.max(0, c.seats - taken(c.id)), waiting: get("SELECT COUNT(*) n FROM enrolments WHERE class_id=? AND state='waiting'", c.id).n })) }

  function apply(cid, b) {
    return tx(() => {
      offerNext(cid)
      const c = klass(cid)
      must(c.start > today(), 'This class has started', 409)
      const to = email(b.email)
      must(!get("SELECT 1 FROM enrolments WHERE class_id=? AND email=? AND state IN ('enrolled','offered','waiting')", cid, to), 'That address is already on this class', 409)
      const state = taken(cid) < c.seats ? 'enrolled' : 'waiting'
      const eid = id(), token = id() + id()
      run('INSERT INTO enrolments(id,token,class_id,name,email,state,fee,created) VALUES(?,?,?,?,?,?,?,?)', eid, token, cid, str(b.name, 'Name', 120), to, state, c.fee, now().getTime())
      notify(to, state === 'enrolled' ? `You are on ${c.title}` : `Waiting list: ${c.title}`, `Your place: /?place=${token}`)
      emit('enrolment.' + state, { class: c.title })
      return { id: eid, state, token }
    })
  }
  const withdraw = (eid, user) => tx(() => {
    const e = get('SELECT * FROM enrolments WHERE id=?', eid)
    must(e && ['enrolled', 'offered', 'waiting'].includes(e.state), 'Enrolment not found', 404)
    run("UPDATE enrolments SET state='withdrawn' WHERE id=?", e.id)
    audit(user, 'withdrew an enrolment')
    offerNext(e.class_id)
  })
  const pay = (eid, amount, user) => tx(() => {
    const e = get('SELECT * FROM enrolments WHERE id=?', eid)
    must(e, 'Enrolment not found', 404)
    const a = int(amount, 'Amount', -1e9, 1e9)
    must(a !== 0 && e.paid + a >= 0 && e.paid + a <= e.fee, 'That is more than is owed or was paid')
    must(a < 0 || e.state === 'enrolled', 'Only enrolled students pay', 409)
    run('UPDATE enrolments SET paid=paid+? WHERE id=?', a, e.id)
    audit(user.name, a > 0 ? 'payment' : 'refund')
  })
  const register = (cid) => {
    const c = klass(cid)
    const people = all("SELECT id, name, email, state, fee, paid, offer_until FROM enrolments WHERE class_id=? AND state IN ('enrolled','offered','waiting') ORDER BY state, created", cid)
    for (const p of people) p.marks = Object.fromEntries(all('SELECT session, present FROM marks WHERE enrolment_id=?', p.id).map((m) => [m.session, m.present]))
    return { ...c, people }
  }

  route('GET', '/api/classes', 'staff', classes)
  route('POST', '/api/classes', 'owner', ({ body }) => { const cid = id(); run('INSERT INTO classes VALUES(?,?,?,?,?,?,?)', cid, str(body.title, 'Title', 160), str(body.tutor, 'Tutor', 120), day(body.start), int(body.sessions, 'Sessions', 1, 60), int(body.seats, 'Seats', 1, 500), int(body.fee, 'Fee', 0, 1e9)); return { id: cid } })
  route('PATCH', '/api/classes/:id', 'owner', ({ params, body }) => { const c = klass(params.id); const seats = int(body.seats, 'Seats', 1, 500); must(seats >= taken(c.id), `${taken(c.id)} places are already given`, 409); tx(() => { run('UPDATE classes SET seats=? WHERE id=?', seats, c.id); offerNext(c.id) }) })
  route('GET', '/api/classes/:id', 'staff', ({ params }) => { offerNext(params.id); return register(params.id) })
  route('POST', '/api/classes/:id/enrol', 'staff', ({ params, body }) => { const { token, ...r } = apply(params.id, body); return r })
  route('POST', '/api/enrolments/:id/withdraw', 'staff', ({ params, user }) => withdraw(params.id, user.name))
  route('POST', '/api/enrolments/:id/pay', 'owner', ({ params, body, user }) => pay(params.id, body.amount, user))
  route('POST', '/api/enrolments/:id/mark', 'staff', ({ params, body }) => { const e = get("SELECT e.*, c.sessions FROM enrolments e JOIN classes c ON c.id=e.class_id WHERE e.id=? AND e.state='enrolled'", params.id); must(e, 'Not enrolled', 404); run('INSERT INTO marks VALUES(?,?,?) ON CONFLICT(enrolment_id,session) DO UPDATE SET present=excluded.present', e.id, int(body.session, 'Session', 1, e.sessions), body.present ? 1 : 0) })
  route('GET', '/api/money', 'owner', () => all("SELECT c.title, SUM(e.fee) due, SUM(e.paid) paid FROM enrolments e JOIN classes c ON c.id=e.class_id WHERE e.state='enrolled' GROUP BY c.id"))

  route('GET', '/api/public/classes', 'anyone', () => ({ school: setting('school'), currency: setting('currency'), classes: classes().filter((c) => c.start > today()).map(({ taken: _, waiting, ...c }) => c) }))
  route('POST', '/api/public/classes/:id', 'anyone', ({ params, body, req }) => { limit('apply:' + req.socket.remoteAddress, 8); const r = apply(params.id, body); return { state: r.state } })
  const byToken = (t) => { const e = get('SELECT * FROM enrolments WHERE token=?', t); must(e, 'That link does not work', 404); return e }
  const place = (t) => { const e = byToken(t); offerNext(e.class_id); const x = byToken(t); const c = klass(x.class_id); return { school: setting('school'), currency: setting('currency'), name: x.name, class: c.title, start: c.start, tutor: c.tutor, state: x.state, offerUntil: x.offer_until, owed: x.state === 'enrolled' ? x.fee - x.paid : 0 } }
  route('GET', '/api/public/place/:token', 'anyone', ({ params }) => place(params.token))
  route('POST', '/api/public/place/:token', 'anyone', ({ params, body }) => {
    const e = byToken(params.token)
    if (body.accept) tx(() => { offerNext(e.class_id); must(run("UPDATE enrolments SET state='enrolled', offer_until=NULL WHERE id=? AND state='offered'", e.id).changes, 'That offer is no longer open', 409) })
    else withdraw(e.id, e.name)
    return place(params.token)
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'classes', description: 'Classes with places left and waiting list length', inputSchema: object({}), run: () => classes() },
    { name: 'register', description: 'Who is on a class', inputSchema: object({ classId: s }, ['classId']), run: (a) => register(a.classId) },
    { name: 'enrol', description: 'Add a student; they join the waiting list if it is full', inputSchema: object({ classId: s, name: s, email: s }, ['classId', 'name', 'email']), run: (a) => { const { token, ...r } = apply(a.classId, a); return r } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Coursemint is running: http://localhost:${await build().listen()}`)
