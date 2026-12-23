// Marlowe and Finch: plain answers about your will. A free first call booked in a
// real slot, a conflict check against everyone already acted for, a written fixed
// fee the client signs for, the papers still needed, and drafts approved.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, area TEXT NOT NULL, fee INTEGER NOT NULL, includes TEXT NOT NULL, papers TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS matters(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, service TEXT NOT NULL REFERENCES services(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, others TEXT NOT NULL, about TEXT NOT NULL, call TEXT, state TEXT NOT NULL DEFAULT 'call', fee INTEGER, terms TEXT NOT NULL DEFAULT '', signed TEXT, signed_on TEXT, draft TEXT NOT NULL DEFAULT '', comment TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY, matter TEXT NOT NULL REFERENCES matters(id) ON DELETE CASCADE, label TEXT NOT NULL, received TEXT);
`
const ID = 'Photo identification\nProof of address'
const STARTERS = [['Single will', 'Wills', 18000, 'One meeting, one draft and witnessing guidance.', `${ID}\nList of what you own`], ['Mirror wills', 'Wills', 28000, 'Two matching wills for a couple.', `${ID}\nList of what you own`], ['Power of attorney', 'Wills', 25000, 'Both kinds, with registration forms.', `${ID}\nAttorney details`], ['Probate help', 'Wills', 120000, 'The application and estate account.', `${ID}\nDeath certificate\nOriginal will\nBank statements`], ['House purchase', 'Property', 95000, 'Searches, contract and completion.', `${ID}\nProof of funds\nEstate agent details`], ['House sale', 'Property', 85000, 'Contract pack through to completion.', `${ID}\nTitle number\nLender details`], ['Separation agreement', 'Family', 90000, 'Drafting one side’s agreement.', `${ID}\nFinancial summary`], ['Lease review', 'Property', 35000, 'Plain summary and the clauses to query.', `${ID}\nThe lease`]]
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim()
const names = (s) => String(s).split(/[\n,;]/).map(norm).filter((x) => x.length > 2)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'marlowe-and-finch', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3304), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { firm: 'Marlowe and Finch', phone: '01234 000000', currency: 'GBP' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of STARTERS) run('INSERT INTO services VALUES(?,?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'phone', 'currency'] })
  const today = () => isoDay(now())
  const services = () => all('SELECT * FROM services ORDER BY rowid')
  // Half-hour calls, four a weekday, for the next two weeks.
  const calls = () => { const out = []; for (let i = 1; i <= 14; i++) { const d = addDays(today(), i); if ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue; for (const t of ['09:30', '11:00', '14:00', '16:00']) if (!get("SELECT 1 FROM matters WHERE call=? AND state<>'closed'", `${d} ${t}`)) out.push(`${d} ${t}`) } return out }
  // Acting against someone we act for, or for someone we act against, must be
  // looked at by a solicitor before anything goes out.
  const conflicts = (m) => { const mine = [norm(m.name), ...names(m.others)]; return all('SELECT id, name, others FROM matters WHERE id<>?', m.id).flatMap((x) => { const hits = []; if (names(x.others).includes(mine[0])) hits.push(`${m.name} is the other side in ${x.name}’s matter`); if (names(m.others).includes(norm(x.name))) hits.push(`${x.name} is already a client`); return hits }) }
  const view = (m) => { const { token, ...rest } = m; const s = get('SELECT name, area FROM services WHERE id=?', m.service); return { ...rest, service_name: s.name, area: s.area, conflicts: conflicts(m), papers: all('SELECT * FROM papers WHERE matter=? ORDER BY rowid', m.id) } }
  const matter = (mid) => { const m = get('SELECT * FROM matters WHERE id=?', String(mid)); must(m, 'Matter not found', 404); return m }
  const enquire = (b) => tx(() => {
    const s = get('SELECT * FROM services WHERE id=?', String(b.service)); must(s, 'Choose a service', 404)
    must(calls().includes(b.call), 'That call time has gone', 409)
    const token = id() + id()
    run('INSERT INTO matters(id,token,service,name,email,phone,others,about,call,created) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, s.id, str(b.name, 'Your name', 80), email(b.email), str(b.phone, 'Phone', 30), text(b.others, 300), text(b.about, 800), b.call, now().getTime())
    emit('call.booked', { at: b.call, service: s.name })
    return { token }
  })
  const quote = (mid, b, user) => tx(() => {
    const m = matter(mid); must(['call', 'quoted'].includes(m.state), 'Already signed', 409)
    must(!conflicts(m).length || b.cleared === true, 'Check the conflict and tick that you have', 409)
    const fee = int(b.fee, 'Fee', 0, 1e9), s = get('SELECT * FROM services WHERE id=?', m.service)
    run("UPDATE matters SET state='quoted', fee=?, terms=? WHERE id=?", fee, str(b.terms || s.includes, 'What is included', 1500), m.id)
    if (conflicts(m).length) audit(user.name, `cleared a conflict for ${m.name}`)
    notify(m.email, 'Your written quote', 'Open your page to read it and sign.')
    audit(user.name, `quoted ${m.name}`)
  })
  const staff = (mid, b, user) => tx(() => {
    const m = matter(mid)
    if (b.what === 'paper') { const p = get('SELECT * FROM papers WHERE id=? AND matter=?', String(b.paper), m.id); must(p, 'Not found', 404); run('UPDATE papers SET received=? WHERE id=?', p.received ? null : today(), p.id) }
    else if (b.what === 'ask') { must(m.state !== 'call', 'Quote first', 409); run('INSERT INTO papers VALUES(?,?,?,NULL)', id(), m.id, str(b.label, 'What is needed', 120)) }
    else if (b.what === 'draft') { must(['signed', 'drafted'].includes(m.state), 'The client has not signed our terms', 409); must(!get('SELECT 1 FROM papers WHERE matter=? AND received IS NULL', m.id), 'Papers are still missing', 409); run("UPDATE matters SET state='drafted', draft=?, comment='' WHERE id=?", str(b.draft, 'Draft', 20000), m.id); notify(m.email, 'A draft to read', 'Please read it and approve or tell us what to change.') }
    else if (b.what === 'complete') { must(m.state === 'approved', 'The draft is not approved', 409); run("UPDATE matters SET state='done' WHERE id=?", m.id) }
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE matters SET state='closed' WHERE id=?", m.id) }
    audit(user.name, `${b.what} ${m.name}`)
  })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), services: services().map(({ papers, ...s }) => s), calls: calls() }))
  route('POST', '/api/public/matters', 'anyone', ({ body, req }) => { limit('enq:' + req.socket.remoteAddress, 5); return enquire(body) })
  const own = (token) => { const m = get('SELECT * FROM matters WHERE token=?', token); must(m, 'Not found', 404); return m }
  // The client never sees the other parties list, conflict results or notes.
  const theirs = (m) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), name: m.name, service: get('SELECT name FROM services WHERE id=?', m.service).name, state: m.state, call: m.call, fee: m.fee, terms: m.terms, signed: m.signed, signed_on: m.signed_on, draft: m.draft, comment: m.comment, papers: all('SELECT label, received FROM papers WHERE matter=? ORDER BY rowid', m.id) })
  route('GET', '/api/public/matter/:token', 'anyone', ({ params, req }) => { limit('m:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/matter/:token', 'anyone', ({ params, body, req }) => { limit('mw:' + req.socket.remoteAddress, 10); tx(() => { const m = own(params.token)
    if (body.what === 'sign') { must(m.state === 'quoted', 'Nothing to sign', 409); must(norm(body.signature) === norm(m.name), `Type your name exactly: ${m.name}`); run("UPDATE matters SET state='signed', signed=?, signed_on=? WHERE id=?", str(body.signature, 'Signature', 80), now().toISOString(), m.id); for (const label of get('SELECT papers FROM services WHERE id=?', m.service).papers.split('\n')) run('INSERT INTO papers VALUES(?,?,?,NULL)', id(), m.id, label); emit('terms.signed', { matter: m.id }) }
    else { must(m.state === 'drafted', 'No draft to answer', 409); if (body.what === 'approve') run("UPDATE matters SET state='approved' WHERE id=?", m.id); else { must(body.what === 'change', 'Unknown action'); run("UPDATE matters SET state='signed', comment=? WHERE id=?", str(body.comment, 'What should change', 1000), m.id) } } }); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => ({ currency: setting('currency'), services: services(), matters: all("SELECT * FROM matters WHERE state<>'closed' ORDER BY call, created").map(view) }))
  route('POST', '/api/matters/:id/quote', 'owner', ({ params, body, user }) => quote(params.id, body, user))
  route('POST', '/api/matters/:id', 'staff', ({ params, body, user }) => staff(params.id, body, user))
  route('POST', '/api/services/:id', 'owner', ({ params, body }) => { must(run('UPDATE services SET fee=?, includes=?, papers=? WHERE id=?', int(body.fee, 'Fee', 0, 1e9), str(body.includes, 'What is included', 500), str(body.papers, 'Papers', 500), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'matter_status', description: 'Open matters by stage and what is still missing. No client details beyond name.', inputSchema: object({}), run: () => all("SELECT * FROM matters WHERE state NOT IN ('closed','done') ORDER BY created").map(view).map((m) => ({ client: m.name, service: m.service_name, stage: m.state, first_call: m.state === 'call' ? m.call : null, missing_papers: m.papers.filter((p) => !p.received).map((p) => p.label) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Marlowe and Finch is running: http://localhost:${await build().listen()}`)
