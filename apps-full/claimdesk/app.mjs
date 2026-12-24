// Claimdesk: insurance claim handling. Cover checked at notification, evidence
// needed before assessment, reserves, authority limits and a settlement trail.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS policies(number TEXT PRIMARY KEY, holder TEXT NOT NULL, email TEXT NOT NULL, type TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, cover INTEGER NOT NULL, excess INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS claims(n INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, policy TEXT NOT NULL REFERENCES policies(number), incident TEXT NOT NULL, happened TEXT NOT NULL, notified TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'notified', handler_id TEXT, reserve INTEGER NOT NULL DEFAULT 0, settlement INTEGER, recommended_by TEXT, reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY, claim INTEGER NOT NULL REFERENCES claims(n), name TEXT NOT NULL, received TEXT, link TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, claim INTEGER NOT NULL REFERENCES claims(n), who TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL);
`
const NEEDED = { home: ['Photos of the damage', 'Proof of ownership or value', 'Repair estimate'], motor: ['Photos of the damage', 'Driving licence', 'Repair estimate', 'Other party details'], travel: ['Booking confirmation', 'Receipts', 'Medical or carrier report'] }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'claimdesk', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3038), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { firm: 'Harbour Mutual', currency: 'USD', authority: '200000', ack: '3' })
      if (process.env.SAMPLE === 'off') return
      const d = new Date(), from = addDays(isoDay(d), -200), to = addDays(isoDay(d), 165)
      for (const p of [['HM-1001', 'Rita Sandhu', 'rita@example.test', 'home', 2500000, 25000], ['HM-1002', 'Owen Blake', 'owen@example.test', 'motor', 1800000, 50000], ['HM-1003', 'Yuki Tan', 'yuki@example.test', 'travel', 500000, 7500]]) run('INSERT OR IGNORE INTO policies VALUES(?,?,?,?,?,?,?,?)', p[0], p[1], p[2], p[3], from, to, p[4], p[5])
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'authority', 'ack'] })
  const today = () => isoDay(now())

  const policy = (n) => { const p = get('SELECT * FROM policies WHERE number=?', String(n).trim().toUpperCase()); must(p, 'No policy has that number', 404); return p }
  const claim = (n) => { const c = get('SELECT c.*, p.holder, p.email, p.type, p.cover, p.excess, u.name handler FROM claims c JOIN policies p ON p.number=c.policy LEFT JOIN users u ON u.id=c.handler_id WHERE n=?', Number(n)); must(c, 'Claim not found', 404); return c }
  const open = (c) => !['settled', 'declined'].includes(c.stage)
  const note = (n, who, words) => run('INSERT INTO notes VALUES(?,?,?,?,?)', id(), n, who, words, now().getTime())
  const paidBefore = (number) => get("SELECT COALESCE(SUM(settlement),0) n FROM claims WHERE policy=? AND stage='settled'", number).n
  function notifyClaim(p, b, who) {
    const happened = day(b.happened)
    must(happened <= today(), 'The incident date is in the future')
    must(happened >= p.starts && happened <= p.ends, 'The policy was not in force on that date', 409)
    must(!get("SELECT 1 FROM claims WHERE policy=? AND happened=? AND stage<>'declined'", p.number, happened), 'A claim for that date is already open', 409)
    const r = run('INSERT INTO claims(token,policy,incident,happened,notified) VALUES(?,?,?,?,?)', id() + id(), p.number, str(b.incident, 'What happened', 2000), happened, today())
    const n = Number(r.lastInsertRowid)
    for (const name of NEEDED[p.type]) run('INSERT INTO evidence(id,claim,name) VALUES(?,?,?)', id(), n, name)
    note(n, who, 'Claim notified')
    notify(p.email, `Claim ${n} received`, `Add your documents: /?claim=${claim(n).token}`)
    emit('claim.notified', { number: n, type: p.type })
    return n
  }
  const assess = (n, b, user) => tx(() => {
    const c = claim(n)
    must(c.stage === 'notified', 'Already under assessment', 409)
    const missing = get('SELECT COUNT(*) n FROM evidence WHERE claim=? AND received IS NULL', c.n).n
    must(!missing || b.waive === true, `${missing} document(s) still outstanding`, 409)
    must(!missing || user.role === 'owner', 'Only a manager can go ahead without them', 403)
    const reserve = int(b.reserve, 'Reserve', 0, c.cover)
    run("UPDATE claims SET stage='assessing', handler_id=?, reserve=? WHERE n=?", user.id, reserve, c.n)
    note(c.n, user.name, missing ? 'Assessment started with documents waived' : 'Assessment started')
  })
  // What is payable: the assessed loss less the excess, within the cover left.
  const payable = (c, loss) => Math.max(0, Math.min(loss - c.excess, c.cover - paidBefore(c.policy)))
  const recommend = (n, b, user) => tx(() => {
    const c = claim(n)
    must(c.stage === 'assessing', 'Assess it first', 409)
    const loss = int(b.loss, 'Assessed loss', 0, 1e10)
    const amount = payable(c, loss)
    const reason = str(b.reason, 'Reasoning', 2000)
    run("UPDATE claims SET settlement=?, reserve=?, reason=?, recommended_by=? WHERE n=?", amount, amount, reason, user.id, c.n)
    note(c.n, user.name, `Recommended ${(amount / 100).toFixed(2)} on an assessed loss of ${(loss / 100).toFixed(2)}`)
    return { amount }
  })
  // Larger amounts need a second person with authority.
  const approve = (n, user) => tx(() => {
    const c = claim(n)
    must(c.stage === 'assessing' && c.settlement != null, 'There is no recommendation to approve', 409)
    must(!user.viaKey, 'Approval is given by a person', 403)
    const large = c.settlement > Number(setting('authority'))
    must(!large || user.role === 'owner', 'This is above your authority', 403)
    must(!large || user.id !== c.recommended_by || all("SELECT id FROM users WHERE role='owner'").length === 1, 'Someone else must approve a large claim', 403)
    run("UPDATE claims SET stage='approved' WHERE n=?", c.n)
    note(c.n, user.name, 'Approved')
    notify(c.email, `Claim ${c.n} approved`, `We will pay ${(c.settlement / 100).toFixed(2)}.`)
    audit(user.name, `approved claim ${c.n}`)
  })
  const settle = (n, ref, user) => tx(() => {
    const c = claim(n)
    must(c.stage === 'approved', 'Not approved', 409)
    note(c.n, user.name, 'Paid, reference ' + str(ref, 'Payment reference', 60))
    run("UPDATE claims SET stage='settled', reserve=0 WHERE n=?", c.n)
    audit(user.name, `settled claim ${c.n}`)
    emit('claim.settled', { number: c.n, amount: c.settlement })
  })
  const decline = (n, reason, user) => tx(() => {
    const c = claim(n)
    must(['notified', 'assessing'].includes(c.stage), 'Too late to decline', 409)
    const why = str(reason, 'Reason', 2000)
    run("UPDATE claims SET stage='declined', reason=?, reserve=0, settlement=NULL WHERE n=?", why, c.n)
    note(c.n, user.name, 'Declined: ' + why)
    notify(c.email, `Claim ${c.n}`, `We cannot pay this claim. ${why}`)
    audit(user.name, `declined claim ${c.n}`)
  })
  const evidenceOf = (n) => all('SELECT id, name, received, link FROM evidence WHERE claim=?', n)
  const full = (n) => { const { token, ...c } = claim(n); return { ...c, excess: c.excess, coverLeft: c.cover - paidBefore(c.policy), evidence: evidenceOf(c.n), notes: all('SELECT who, note, at FROM notes WHERE claim=? ORDER BY at, rowid', c.n) } }
  const list = () => all('SELECT n FROM claims ORDER BY n DESC').map((x) => { const c = claim(x.n); const ev = evidenceOf(c.n); return { n: c.n, holder: c.holder, policy: c.policy, type: c.type, incident: c.incident, stage: c.stage, handler: c.handler, reserve: c.reserve, settlement: c.settlement, age: Math.round((new Date(today()) - new Date(c.notified)) / 864e5), missing: ev.filter((e) => !e.received).length, needsAck: c.stage === 'notified' && addDays(c.notified, Number(setting('ack'))) < today() } })
  const receive = (eid, link, who) => tx(() => {
    const e = get('SELECT * FROM evidence WHERE id=?', String(eid))
    must(e, 'Document not found', 404)
    must(open(claim(e.claim)), 'The claim is closed', 409)
    const url = text(link, 500)
    must(!url || /^https?:\/\//.test(url), 'The link must start with http:// or https://')
    run('UPDATE evidence SET received=?, link=? WHERE id=?', today(), url, e.id)
    note(e.claim, who, `Received: ${e.name}`)
  })

  route('GET', '/api/claims', 'staff', list)
  route('GET', '/api/claims/:n', 'staff', ({ params }) => ({ ...full(params.n), token: claim(params.n).token }))
  route('POST', '/api/claims', 'staff', ({ body, user }) => tx(() => ({ number: notifyClaim(policy(body.policy), body, user.name) })))
  route('POST', '/api/evidence/:id', 'staff', ({ params, body, user }) => receive(params.id, body.link, user.name))
  route('POST', '/api/claims/:n/assess', 'staff', ({ params, body, user }) => assess(params.n, body, user))
  route('POST', '/api/claims/:n/recommend', 'staff', ({ params, body, user }) => recommend(params.n, body, user))
  route('POST', '/api/claims/:n/approve', 'staff', ({ params, user }) => approve(params.n, user))
  route('POST', '/api/claims/:n/settle', 'owner', ({ params, body, user }) => settle(params.n, body.reference, user))
  route('POST', '/api/claims/:n/decline', 'owner', ({ params, body, user }) => decline(params.n, body.reason, user))
  route('POST', '/api/claims/:n/note', 'staff', ({ params, body, user }) => { note(claim(params.n).n, user.name, str(body.note, 'Note', 2000)) })
  route('GET', '/api/policies', 'staff', () => all('SELECT * FROM policies ORDER BY number'))
  route('POST', '/api/policies', 'owner', ({ body }) => { must(NEEDED[body.type], 'Home, motor or travel'); const number = str(body.number, 'Number', 40).toUpperCase(); must(!get('SELECT 1 FROM policies WHERE number=?', number), 'That number exists', 409); const starts = day(body.starts), ends = day(body.ends); must(ends > starts, 'It must end after it starts'); run('INSERT INTO policies VALUES(?,?,?,?,?,?,?,?)', number, str(body.holder, 'Holder', 120), email(body.email), body.type, starts, ends, int(body.cover, 'Cover', 1, 1e11), int(body.excess, 'Excess', 0, 1e9)) })
  route('GET', '/api/report', 'owner', () => ({ reserves: get('SELECT COALESCE(SUM(reserve),0) n FROM claims').n, paid: get("SELECT COALESCE(SUM(settlement),0) n FROM claims WHERE stage='settled'").n, byType: all("SELECT p.type, COUNT(*) claims, SUM(c.stage='declined') declined, COALESCE(SUM(CASE WHEN c.stage='settled' THEN c.settlement END),0) paid, COALESCE(SUM(c.reserve),0) reserve FROM claims c JOIN policies p ON p.number=c.policy GROUP BY p.type") }))

  route('GET', '/api/public/info', 'anyone', () => ({ firm: setting('firm') }))
  // The same answer for a wrong number or wrong email, so policies cannot be probed.
  route('POST', '/api/public/notify', 'anyone', ({ body, req }) => { limit('notify:' + req.socket.remoteAddress, 6); return tx(() => { const p = get('SELECT * FROM policies WHERE number=? AND email=?', String(body.policy ?? '').trim().toUpperCase(), String(body.email ?? '').trim().toLowerCase()); must(p, 'Those details do not match a policy', 404); return { number: notifyClaim(p, body, 'policyholder') } }) })
  const byToken = (t) => { const c = get('SELECT n FROM claims WHERE token=?', t); must(c, 'That link does not work', 404); return claim(c.n) }
  const view = (c) => ({ firm: setting('firm'), currency: setting('currency'), number: c.n, stage: c.stage, incident: c.incident, happened: c.happened, settlement: ['approved', 'settled'].includes(c.stage) ? c.settlement : null, reason: c.stage === 'declined' ? c.reason : '', evidence: evidenceOf(c.n) })
  route('GET', '/api/public/claim/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/claim/:token', 'anyone', ({ params, body, req }) => { limit('evidence:' + req.socket.remoteAddress, 20); const c = byToken(params.token); must(evidenceOf(c.n).some((e) => e.id === body.evidence && !e.received), 'Document not found', 404); must(text(body.link, 500), 'Add a link to the document'); receive(body.evidence, body.link, 'policyholder'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const i = { type: 'integer' }
  tools.push(
    { name: 'claims', description: 'Claims with stage, age in days, reserve and missing documents (amounts in cents)', inputSchema: object({}), run: () => list() },
    { name: 'claim', description: 'One claim with evidence and notes', inputSchema: object({ number: i }, ['number']), run: (a) => full(a.number) },
    { name: 'add_claim_note', description: 'Add a note to a claim', inputSchema: object({ number: i, note: { type: 'string' } }, ['number', 'note']), run: (a, _c, user) => { note(claim(a.number).n, user.name, str(a.note, 'Note', 2000)); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Claimdesk is running: http://localhost:${await build().listen()}`)
