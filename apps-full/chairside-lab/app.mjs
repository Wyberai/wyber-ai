// Chairside Lab: a dental laboratory's cases. Practices send prescriptions with
// patient references only, work moves through stages against a fit date, remakes
// are counted, and each dispatched case is billed once.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS practices(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, email TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products(name TEXT PRIMARY KEY, price INTEGER NOT NULL, days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, practice TEXT NOT NULL REFERENCES practices(id), patient TEXT NOT NULL, product TEXT NOT NULL, teeth TEXT NOT NULL, shade TEXT NOT NULL, instructions TEXT NOT NULL, due TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'received', tech TEXT, price INTEGER NOT NULL, remake TEXT, reason TEXT NOT NULL DEFAULT '', shipped TEXT, question TEXT, answer TEXT);
CREATE TABLE IF NOT EXISTS steps(case_id TEXT NOT NULL, stage TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
export const STAGES = ['received', 'design', 'milling', 'finishing', 'shipped']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'chairside-lab', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3084), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { lab: 'Arc Dental Laboratory', currency: 'USD' }); for (const [n, p, d] of [['Zirconia crown', 14000, 7], ['E-max veneer', 16000, 10], ['Night guard', 8000, 5], ['Full denture', 32000, 14]]) run('INSERT OR IGNORE INTO products VALUES(?,?,?)', n, p, d) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['lab', 'currency'] })
  const today = () => isoDay(now())

  const practice = (p) => { const x = get('SELECT * FROM practices WHERE id=?', String(p)); must(x, 'Choose a practice'); return x }
  const product = (n) => { const x = get('SELECT * FROM products WHERE name=?', String(n)); must(x, 'Choose a product'); return x }
  const one = (c) => { const x = get('SELECT * FROM cases WHERE id=?', String(c)); must(x, 'Case not found', 404); return x }
  const shape = (c) => ({ ...c, practiceName: practice(c.practice).name, late: c.stage !== 'shipped' && c.due < today(), held: !!c.question && !c.answer })
  const cases = () => all("SELECT * FROM cases WHERE stage<>'shipped' OR shipped>=? ORDER BY due, ref", addDays(today(), -30)).map(shape)

  // The patient is identified by the practice's own reference, never a full name.
  const patientRef = (v) => { const s = str(v, 'Patient reference', 20); must(!/\s.*\s/.test(s) && !/^[A-Za-z]{3,}\s+[A-Za-z]{3,}$/.test(s), 'Use initials or your patient number, not a full name'); return s }
  const receive = (pid, b) => tx(() => {
    const p = practice(pid), pr = product(b.product)
    const earliest = addDays(today(), pr.days)
    const due = b.due ? day(b.due) : earliest
    must(due >= earliest || b.rush, `${pr.name} needs ${pr.days} days: earliest ${earliest}`)
    let remake = null, price = pr.price
    if (b.remakeOf) { const old = get('SELECT * FROM cases WHERE ref=? AND practice=?', String(b.remakeOf).toUpperCase(), p.id); must(old, 'No such case for this practice'); must(old.stage === 'shipped', 'That case has not been sent out yet', 409); remake = old.ref; price = 0 }
    const ref = 'C' + String(get('SELECT COUNT(*) n FROM cases').n + 1001)
    const cid = id()
    run('INSERT INTO cases(id,ref,practice,patient,product,teeth,shade,instructions,due,price,remake,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', cid, ref, p.id, patientRef(b.patient), pr.name, str(b.teeth, 'Teeth', 60), text(b.shade, 10), text(b.instructions, 1000), due, price, remake, remake ? str(b.reason, 'Why it needs remaking', 300) : '')
    emit('case.received', { ref, product: pr.name, due })
    return { ref, id: cid, due }
  })
  const advance = (cid, user) => tx(() => { const c = one(cid); must(c.stage !== 'shipped', 'Already sent', 409); must(!shape(c).held, 'Waiting for the practice to answer', 409); const next = STAGES[STAGES.indexOf(c.stage) + 1]; run('UPDATE cases SET stage=?, tech=?, shipped=? WHERE id=?', next, user.name, next === 'shipped' ? today() : null, c.id); run('INSERT INTO steps VALUES(?,?,?,?)', c.id, next, user.name, now().getTime()); if (next === 'shipped') { const p = practice(c.practice); notify(p.email, `Case ${c.ref} is on its way`, `/?practice=${p.token}`); emit('case.shipped', { ref: c.ref }) } })
  const ask = (cid, question, user) => { const c = one(cid); must(c.stage !== 'shipped', 'Already sent', 409); run('UPDATE cases SET question=?, answer=NULL WHERE id=?', str(question, 'Question', 500), c.id); const p = practice(c.practice); notify(p.email, `A question about case ${c.ref}`, `/?practice=${p.token}`); audit(user.name, `queried ${c.ref}`) }
  const answer = (p, b) => { const c = one(b.id); must(c.practice === p.id, 'Case not found', 404); must(c.question && !c.answer, 'There is no open question', 409); run('UPDATE cases SET answer=? WHERE id=?', str(b.answer, 'Answer', 500), c.id); emit('case.answered', { ref: c.ref }) }
  const billing = (month) => all('SELECT p.name practice, c.ref, c.product, c.shipped, c.price, c.remake FROM cases c JOIN practices p ON p.id=c.practice WHERE c.shipped LIKE ? ORDER BY p.name, c.shipped', month + '%')
  const quality = () => { const from = addDays(today(), -90); const t = get("SELECT COALESCE(SUM(remake IS NULL),0) made, COALESCE(SUM(remake IS NOT NULL),0) remakes, COALESCE(SUM(shipped<=due),0) ontime, COUNT(*) sent FROM cases WHERE shipped>=?", from); return { sent: t.sent, remakeRate: t.sent ? Math.round(t.remakes / t.sent * 100) : 0, onTime: t.sent ? Math.round(t.ontime / t.sent * 100) : null, byProduct: all('SELECT product name, COUNT(*) value FROM cases WHERE shipped>=? AND remake IS NOT NULL GROUP BY product ORDER BY value DESC', from) } }

  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), cases: cases(), practices: all('SELECT * FROM practices ORDER BY name'), products: all('SELECT * FROM products ORDER BY name') }))
  route('POST', '/api/practices', 'owner', ({ body }) => { const name = str(body.name, 'Practice', 120); must(!get('SELECT 1 FROM practices WHERE name=?', name), 'Already added', 409); run('INSERT INTO practices VALUES(?,?,?,?)', id(), id() + id(), name, email(body.email)) })
  route('POST', '/api/products', 'owner', ({ body }) => run('INSERT INTO products VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price, days=excluded.days', str(body.name, 'Product', 80), int(body.price, 'Price', 0, 1e9), int(body.days, 'Days needed', 1, 90)))
  route('POST', '/api/cases', 'staff', ({ body }) => receive(body.practice, body))
  route('POST', '/api/cases/:id/advance', 'staff', ({ params, user }) => advance(params.id, user))
  route('POST', '/api/cases/:id/ask', 'staff', ({ params, body, user }) => ask(params.id, body.question, user))
  route('GET', '/api/billing', 'owner', ({ query }) => billing(/^\d{4}-\d{2}$/.test(query.month ?? '') ? query.month : today().slice(0, 7)))
  route('GET', '/api/quality', 'staff', quality)

  const byToken = (t) => { const p = get('SELECT * FROM practices WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const view = (p) => ({ lab: setting('lab'), name: p.name, today: today(), products: all('SELECT name, days FROM products ORDER BY name'), cases: all('SELECT id, ref, patient, product, teeth, due, stage, question, answer, shipped FROM cases WHERE practice=? ORDER BY due DESC LIMIT 40', p.id) })
  route('GET', '/api/public/practice/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/practice/:token', 'anyone', ({ params, body, req }) => { limit('practice:' + req.socket.remoteAddress, 30); const p = byToken(params.token); if (body.answer !== undefined) answer(p, body); else receive(p.id, { ...body, rush: false }); return view(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_cases', description: 'Cases not yet sent, soonest due first', inputSchema: object({}), run: () => cases().filter((c) => c.stage !== 'shipped').map((c) => ({ ref: c.ref, practice: c.practiceName, product: c.product, stage: c.stage, due: c.due, late: c.late, waitingOnAnswer: c.held })) },
    { name: 'quality', description: 'Last 90 days: cases sent, remake rate, on time rate', inputSchema: object({}), run: () => quality() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Chairside Lab is running: http://localhost:${await build().listen()}`)
