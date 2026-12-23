// Ordinance: permit applications. Completeness before the clock starts, statutory
// deadlines that pause for information, consultation, and a numbered decision.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS types(code TEXT PRIMARY KEY, name TEXT NOT NULL, days INTEGER NOT NULL, consult INTEGER NOT NULL, fee INTEGER NOT NULL, needs TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS permits(n INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, token TEXT UNIQUE NOT NULL, type TEXT NOT NULL REFERENCES types(code), applicant TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, proposal TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'lodged', lodged TEXT NOT NULL, due TEXT, paused TEXT, consult_ends TEXT, decision TEXT, conditions TEXT NOT NULL DEFAULT '', decided TEXT, officer_id TEXT);
CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, permit INTEGER NOT NULL REFERENCES permits(n), name TEXT NOT NULL, link TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY, permit INTEGER NOT NULL REFERENCES permits(n), name TEXT NOT NULL, stance TEXT NOT NULL, words TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, permit INTEGER NOT NULL REFERENCES permits(n), what TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
const between = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ordinance', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3045), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { council: 'Eastbrook Town Council', currency: 'USD' })
      if (process.env.SAMPLE !== 'off') for (const t of [['EXT', 'House extension', 56, 21, 20600, ['Location plan', 'Elevations', 'Floor plans']], ['SIGN', 'Shop sign', 28, 0, 8500, ['Sign drawing', 'Photo of frontage']], ['EVT', 'Street event', 35, 14, 6000, ['Route plan', 'Insurance certificate']]]) run('INSERT OR IGNORE INTO types VALUES(?,?,?,?,?,?)', t[0], t[1], t[2], t[3], t[4], JSON.stringify(t[5]))
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['council', 'currency'] })
  const today = () => isoDay(now())

  const type = (c) => { const t = get('SELECT * FROM types WHERE code=?', String(c)); must(t, 'Choose a type of permit'); return { ...t, needs: JSON.parse(t.needs) } }
  const permit = (n) => { const p = get('SELECT p.*, t.name typeName, t.consult, u.name officer FROM permits p JOIN types t ON t.code=p.type LEFT JOIN users u ON u.id=p.officer_id WHERE n=?', Number(n)); must(p, 'Application not found', 404); return p }
  const log = (n, what, who) => run('INSERT INTO events VALUES(?,?,?,?,?)', id(), n, what, who, now().getTime())
  const docs = (n) => all('SELECT id, name, link FROM documents WHERE permit=?', n)
  function lodge(b) {
    return tx(() => {
      const t = type(b.type)
      const year = today().slice(0, 4)
      const seq = get('SELECT COUNT(*) n FROM permits WHERE ref LIKE ?', `%/${year}/%`).n + 1
      const ref = `${t.code}/${year}/${String(seq).padStart(4, '0')}`
      const token = id() + id()
      const r = run('INSERT INTO permits(ref,token,type,applicant,email,address,proposal,lodged) VALUES(?,?,?,?,?,?,?,?)', ref, token, t.code, str(b.applicant, 'Name', 120), email(b.email), str(b.address, 'Site address', 300), str(b.proposal, 'What you want to do', 2000), today())
      const n = Number(r.lastInsertRowid)
      for (const name of t.needs) run('INSERT INTO documents(id,permit,name) VALUES(?,?,?)', id(), n, name)
      log(n, 'Application received', 'applicant')
      notify(b.email, `Application ${ref} received`, `Add your documents and follow it: /?application=${token}`)
      emit('permit.lodged', { ref })
      return { ref, token, number: n }
    })
  }
  const setDoc = (docId, link, who) => tx(() => {
    const d = get('SELECT * FROM documents WHERE id=?', String(docId))
    must(d, 'Document not found', 404)
    const p = permit(d.permit)
    must(['lodged', 'checking'].includes(p.stage) || p.paused, 'Documents are closed for this application', 409)
    const url = str(link, 'Link to the document', 500)
    must(/^https?:\/\//.test(url), 'The link must start with http:// or https://')
    run('UPDATE documents SET link=? WHERE id=?', url, d.id)
    log(p.n, `Received: ${d.name}`, who)
  })
  // The statutory clock starts only once everything needed is in.
  const validate = (n, user) => tx(() => {
    const p = permit(n)
    must(p.stage === 'lodged', 'Already checked', 409)
    const missing = docs(p.n).filter((d) => !d.link).map((d) => d.name)
    must(!missing.length, 'Still missing: ' + missing.join(', '), 409)
    const t = type(p.type)
    run("UPDATE permits SET stage='checking', due=?, officer_id=? WHERE n=?", addDays(today(), t.days), user.id, p.n)
    log(p.n, `Found complete; decision due ${addDays(today(), t.days)}`, user.name)
    audit(user.name, `validated ${p.ref}`)
  })
  const consult = (n, user) => tx(() => {
    const p = permit(n)
    must(p.stage === 'checking' && !p.paused, 'Not ready for consultation', 409)
    must(p.consult > 0, 'This type of permit is not consulted on', 409)
    const ends = addDays(today(), p.consult)
    run("UPDATE permits SET stage='consultation', consult_ends=? WHERE n=?", ends, p.n)
    log(p.n, `Open for public comment until ${ends}`, user.name)
  })
  // Asking for information stops the clock; the days are given back when it restarts.
  const pause = (n, question, user) => tx(() => {
    const p = permit(n)
    must(['checking', 'consultation'].includes(p.stage) && !p.paused, 'The clock cannot be stopped now', 409)
    const q = str(question, 'What do you need?', 1000)
    run('UPDATE permits SET paused=? WHERE n=?', today(), p.n)
    log(p.n, 'Information requested: ' + q, user.name)
    notify(p.email, `We need more for ${p.ref}`, q)
  })
  const resume = (n, user) => tx(() => {
    const p = permit(n)
    must(p.paused, 'The clock is running', 409)
    const days = between(p.paused, today())
    run('UPDATE permits SET paused=NULL, due=? WHERE n=?', addDays(p.due, days), p.n)
    log(p.n, `Clock restarted after ${days} day(s)`, user.name)
  })
  const decide = (n, b, user) => tx(() => {
    const p = permit(n)
    must(['checking', 'consultation'].includes(p.stage), 'Not ready for a decision', 409)
    must(!p.paused, 'Restart the clock first', 409)
    must(p.stage !== 'consultation' || p.consult_ends < today(), `Comments are open until ${p.consult_ends}`, 409)
    must(p.consult === 0 || p.stage === 'consultation', 'This needs public consultation first', 409)
    must(['granted', 'refused'].includes(b.decision), 'Granted or refused')
    const conditions = text(b.conditions, 4000)
    must(b.decision !== 'refused' || conditions, 'Give the reasons for refusal')
    run('UPDATE permits SET stage=?, decision=?, conditions=?, decided=? WHERE n=?', b.decision, b.decision, conditions, today(), p.n)
    log(p.n, `Permit ${b.decision}`, user.name)
    audit(user.name, `${b.decision} ${p.ref}`)
    notify(p.email, `Decision on ${p.ref}: ${b.decision}`, conditions || 'No conditions.')
    emit('permit.decided', { ref: p.ref, decision: b.decision })
  })
  const shape = ({ token, ...p }) => ({ ...p, daysLeft: p.due && !p.decision ? between(p.paused ?? today(), p.due) : null, missing: docs(p.n).filter((d) => !d.link).length, comments: get('SELECT COUNT(*) n FROM comments WHERE permit=?', p.n).n })
  const list = () => all('SELECT n FROM permits ORDER BY decision IS NOT NULL, due IS NULL, due, n').map((x) => shape(permit(x.n)))
  const full = (n) => { const p = permit(n); return { ...shape(p), documents: docs(p.n), commentList: all('SELECT name, stance, words, at FROM comments WHERE permit=? ORDER BY at', p.n), events: all('SELECT what, who, at FROM events WHERE permit=? ORDER BY at, rowid', p.n) } }

  route('GET', '/api/permits', 'staff', list)
  route('GET', '/api/permits/:n', 'staff', ({ params }) => ({ ...full(params.n), token: permit(params.n).token }))
  route('POST', '/api/permits', 'staff', ({ body }) => { const { token, ...r } = lodge(body); return r })
  route('POST', '/api/documents/:id', 'staff', ({ params, body, user }) => setDoc(params.id, body.link, user.name))
  route('POST', '/api/permits/:n/validate', 'staff', ({ params, user }) => validate(params.n, user))
  route('POST', '/api/permits/:n/consult', 'staff', ({ params, user }) => consult(params.n, user))
  route('POST', '/api/permits/:n/pause', 'staff', ({ params, body, user }) => pause(params.n, body.question, user))
  route('POST', '/api/permits/:n/resume', 'staff', ({ params, user }) => resume(params.n, user))
  route('POST', '/api/permits/:n/decide', 'owner', ({ params, body, user }) => { must(!user.viaKey, 'Decisions are made by a person', 403); decide(params.n, body, user) })
  route('GET', '/api/types', 'staff', () => all('SELECT code FROM types ORDER BY name').map((t) => type(t.code)))
  route('POST', '/api/types', 'owner', ({ body }) => { const code = str(body.code, 'Code', 6).toUpperCase(); must(/^[A-Z]+$/.test(code), 'Letters only'); must(!get('SELECT 1 FROM types WHERE code=?', code), 'That code exists', 409); const needs = (Array.isArray(body.needs) ? body.needs : String(body.needs ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean); must(needs.length, 'List the documents needed'); run('INSERT INTO types VALUES(?,?,?,?,?,?)', code, str(body.name, 'Name', 100), int(body.days, 'Days to decide', 1, 400), int(body.consult, 'Consultation days', 0, 120), int(body.fee, 'Fee', 0, 1e8), JSON.stringify(needs)) })

  // The public register: what is open for comment and what was decided. No names or emails.
  const register = () => all("SELECT n, ref, type, address, proposal, stage, consult_ends, decided FROM permits WHERE stage IN ('consultation','granted','refused') ORDER BY n DESC LIMIT 100").map((p) => ({ ...p, typeName: type(p.type).name, open: p.stage === 'consultation' && p.consult_ends >= today() }))
  route('GET', '/api/public/register', 'anyone', () => ({ council: setting('council'), currency: setting('currency'), types: all('SELECT code FROM types ORDER BY name').map((t) => type(t.code)), applications: register() }))
  route('POST', '/api/public/apply', 'anyone', ({ body, req }) => { limit('apply:' + req.socket.remoteAddress, 5); const { ref } = lodge(body); return { ref } })
  route('POST', '/api/public/comment', 'anyone', ({ body, req }) => tx(() => {
    limit('comment:' + req.socket.remoteAddress, 10)
    const p = get('SELECT * FROM permits WHERE ref=?', String(body.ref))
    must(p && p.stage === 'consultation' && p.consult_ends >= today(), 'Comments are closed', 409)
    must(['support', 'object', 'neutral'].includes(body.stance), 'Support, object or neutral')
    run('INSERT INTO comments VALUES(?,?,?,?,?,?)', id(), p.n, str(body.name, 'Name', 120), body.stance, str(body.words, 'Your comment', 2000), now().getTime())
    return { ok: true }
  }))
  const byToken = (t) => { const p = get('SELECT n FROM permits WHERE token=?', t); must(p, 'That link does not work', 404); return permit(p.n) }
  const view = (p) => ({ council: setting('council'), ref: p.ref, typeName: p.typeName, address: p.address, stage: p.stage, due: p.due, paused: !!p.paused, conditions: p.decision ? p.conditions : '', documents: docs(p.n), events: all('SELECT what, at FROM events WHERE permit=? ORDER BY at, rowid', p.n) })
  route('GET', '/api/public/application/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/application/:token', 'anyone', ({ params, body, req }) => { limit('docs:' + req.socket.remoteAddress, 30); const p = byToken(params.token); must(docs(p.n).some((d) => d.id === body.document), 'Document not found', 404); setDoc(body.document, body.link, 'applicant'); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const i = { type: 'integer' }
  tools.push(
    { name: 'applications', description: 'Permit applications with stage, days left and missing documents', inputSchema: object({}), run: () => list().map(({ email: e, ...p }) => p) },
    { name: 'application', description: 'One application with documents, comments and history', inputSchema: object({ number: i }, ['number']), run: (a) => { const { email: e, ...p } = full(a.number); return p } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ordinance is running: http://localhost:${await build().listen()}`)
