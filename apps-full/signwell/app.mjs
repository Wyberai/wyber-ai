// Signwell: contracts from draft to signed. Versions, internal approval, signing
// links bound to the exact wording, a fingerprint of it, and renewal notice dates.
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS contracts(id TEXT PRIMARY KEY, n INTEGER NOT NULL, title TEXT NOT NULL, party TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'drafting', ends TEXT, notice INTEGER NOT NULL DEFAULT 30, auto INTEGER NOT NULL DEFAULT 0, signed_at INTEGER, fingerprint TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS versions(contract TEXT NOT NULL REFERENCES contracts(id), v INTEGER NOT NULL, body TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, approved_by TEXT, PRIMARY KEY(contract, v));
CREATE TABLE IF NOT EXISTS signers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, contract TEXT NOT NULL REFERENCES contracts(id), name TEXT NOT NULL, email TEXT NOT NULL, signed TEXT, signed_at INTEGER, ip TEXT, declined TEXT);
`
export const fingerprint = (title, body) => createHash('sha256').update(title + '\n' + body).digest('hex')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'signwell', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3065), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Fernway Studio', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const contract = (c) => { const x = get('SELECT * FROM contracts WHERE id=?', String(c)); must(x, 'Contract not found', 404); return x }
  const latest = (c) => get('SELECT * FROM versions WHERE contract=? ORDER BY v DESC', c)
  const signersOf = (c) => all('SELECT * FROM signers WHERE contract=? ORDER BY rowid', c)
  const watch = (c) => {
    if (c.stage !== 'active' || !c.ends) return null
    const by = addDays(c.ends, -c.notice)
    return { noticeBy: by, state: c.ends < today() ? (c.auto ? 'renewed' : 'ended') : by <= today() ? 'act now' : by <= addDays(today(), 30) ? 'soon' : 'fine' }
  }
  const shape = (c) => ({ ...c, v: latest(c.id).v, approved: !!latest(c.id).approved_by, signed: signersOf(c.id).filter((s) => s.signed).length, signers: signersOf(c.id).length, watch: watch(c) })
  const list = () => all('SELECT * FROM contracts ORDER BY n DESC').map(shape)
  const full = (cid) => { const c = contract(cid); return { ...shape(c), versions: all('SELECT v, who, at, approved_by FROM versions WHERE contract=? ORDER BY v DESC', c.id), body: latest(c.id).body, people: signersOf(c.id) } }

  const terms = (b) => ({ title: str(b.title, 'Title', 160), party: str(b.party, 'Other party', 160), value: int(b.value ?? 0, 'Value', 0, 1e12), ends: b.ends ? day(b.ends) : null, notice: int(b.notice ?? 30, 'Notice days', 0, 730), auto: b.auto ? 1 : 0 })
  const create = (b, user) => tx(() => { const t = terms(b), cid = id(), n = get('SELECT COALESCE(MAX(n),1000)+1 n FROM contracts').n; run('INSERT INTO contracts(id,n,title,party,value,ends,notice,auto,created) VALUES(?,?,?,?,?,?,?,?,?)', cid, n, t.title, t.party, t.value, t.ends, t.notice, t.auto, now().getTime()); run('INSERT INTO versions(contract,v,body,who,at) VALUES(?,1,?,?,?)', cid, str(b.body, 'Wording', 100000), user.name, now().getTime()); return { id: cid } })
  // Any edit is a new version and needs approval again. Sent wording is frozen.
  const revise = (cid, body, user) => tx(() => { const c = contract(cid); must(['drafting', 'in review'].includes(c.stage), 'The wording is frozen once it is out to sign', 409); const last = latest(c.id), wording = str(body, 'Wording', 100000); must(wording !== last.body, 'Nothing changed', 409); run('INSERT INTO versions(contract,v,body,who,at) VALUES(?,?,?,?,?)', c.id, last.v + 1, wording, user.name, now().getTime()); run("UPDATE contracts SET stage='drafting' WHERE id=?", c.id) })
  const submit = (cid) => { const c = contract(cid); must(c.stage === 'drafting', 'Not a draft', 409); run("UPDATE contracts SET stage='in review' WHERE id=?", c.id) }
  // The person who wrote the wording cannot be the one who approves it, unless they are the owner.
  const approve = (cid, user) => tx(() => { const c = contract(cid); must(c.stage === 'in review', 'Not waiting for review', 409); const l = latest(c.id); must(user.role === 'owner' || l.who !== user.name, 'Someone else must approve your wording', 403); run('UPDATE versions SET approved_by=? WHERE contract=? AND v=?', user.name, c.id, l.v); audit(user.name, `approved ${c.n} v${l.v}`) })
  const send = (cid, people, user) => tx(() => {
    const c = contract(cid); const l = latest(c.id)
    must(c.stage === 'in review' && l.approved_by, 'Approve the wording first', 409)
    must(Array.isArray(people) && people.length >= 1 && people.length <= 10, 'Add one to ten signers')
    const print = fingerprint(c.title, l.body)
    for (const p of people) { const token = id() + id(), to = email(p.email); run('INSERT INTO signers(id,token,contract,name,email) VALUES(?,?,?,?,?)', id(), token, c.id, str(p.name, 'Signer', 120), to); notify(to, `Please sign: ${c.title}`, `/?sign=${token}`) }
    run("UPDATE contracts SET stage='out to sign', fingerprint=? WHERE id=?", print, c.id)
    audit(user.name, `sent ${c.n} to sign`)
  })
  const recall = (cid, user) => tx(() => { const c = contract(cid); must(c.stage === 'out to sign', 'Not out to sign', 409); run('DELETE FROM signers WHERE contract=?', c.id); run("UPDATE contracts SET stage='drafting', fingerprint=NULL WHERE id=?", c.id); audit(user.name, `withdrew ${c.n}`) })
  const bySigner = (token) => { const s = get('SELECT * FROM signers WHERE token=?', token); must(s, 'That link does not work', 404); return s }
  const view = (s) => { const c = contract(s.contract); return { company: setting('company'), title: c.title, party: c.party, body: latest(c.id).body, fingerprint: c.fingerprint, stage: c.stage, name: s.name, signed: s.signed, signedAt: s.signed_at, declined: s.declined, waiting: signersOf(c.id).filter((x) => !x.signed).length } }
  const sign = (token, b, ip) => tx(() => {
    const s = bySigner(token), c = contract(s.contract)
    must(c.stage === 'out to sign', 'This is no longer open for signing', 409)
    must(!s.signed && !s.declined, 'You have already answered', 409)
    must(b.fingerprint === c.fingerprint, 'The wording changed: reload and read it again', 409)
    if (b.decline) { run('UPDATE signers SET declined=? WHERE id=?', str(b.decline, 'Reason', 500), s.id); run("UPDATE contracts SET stage='drafting' WHERE id=?", c.id); emit('contract.declined', { number: c.n }); return }
    must(b.agree === true || b.agree === 'on', 'Tick that you agree')
    run('UPDATE signers SET signed=?, signed_at=?, ip=? WHERE id=?', str(b.signature, 'Your name', 120), now().getTime(), ip, s.id)
    if (!get('SELECT 1 FROM signers WHERE contract=? AND signed IS NULL', c.id)) { run("UPDATE contracts SET stage='active', signed_at=? WHERE id=?", now().getTime(), c.id); emit('contract.signed', { number: c.n, title: c.title }); for (const p of signersOf(c.id)) notify(p.email, `Signed by everyone: ${c.title}`, `/?sign=${p.token}`) }
  })

  route('GET', '/api/contracts', 'staff', () => ({ today: today(), contracts: list() }))
  route('GET', '/api/contracts/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/contracts', 'staff', ({ body, user }) => create(body, user))
  route('POST', '/api/contracts/:id/revise', 'staff', ({ params, body, user }) => revise(params.id, body.body, user))
  route('POST', '/api/contracts/:id/submit', 'staff', ({ params }) => submit(params.id))
  route('POST', '/api/contracts/:id/approve', 'staff', ({ params, user }) => approve(params.id, user))
  route('POST', '/api/contracts/:id/send', 'staff', ({ params, body, user }) => send(params.id, body.signers, user))
  route('POST', '/api/contracts/:id/recall', 'staff', ({ params, user }) => recall(params.id, user))
  route('PATCH', '/api/contracts/:id', 'owner', ({ params, body, user }) => { const c = contract(params.id); must(c.stage === 'active', 'Only for signed contracts', 409); run('UPDATE contracts SET ends=?, notice=?, auto=? WHERE id=?', body.ends ? day(body.ends) : null, int(body.notice ?? c.notice, 'Notice days', 0, 730), body.auto ? 1 : 0, c.id); audit(user.name, `changed the dates on ${c.n}`) })
  route('GET', '/api/public/sign/:token', 'anyone', ({ params }) => view(bySigner(params.token)))
  route('POST', '/api/public/sign/:token', 'anyone', ({ params, body, req }) => { limit('sign:' + req.socket.remoteAddress, 20); sign(params.token, body, req.socket.remoteAddress); return view(bySigner(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'contracts', description: 'Contracts with stage, signatures and renewal state', inputSchema: object({}), run: () => list().map((c) => ({ number: c.n, title: c.title, party: c.party, stage: c.stage, signed: `${c.signed}/${c.signers}`, watch: c.watch })) },
    { name: 'dates_to_act_on', description: 'Signed contracts whose notice date is near or passed', inputSchema: object({}), run: () => list().filter((c) => ['act now', 'soon'].includes(c.watch?.state)).map((c) => ({ number: c.n, title: c.title, ends: c.ends, noticeBy: c.watch.noticeBy })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Signwell is running: http://localhost:${await build().listen()}`)
