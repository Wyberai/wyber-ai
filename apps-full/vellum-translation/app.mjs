// Vellum Translation: meaning kept, not just words. A quote from the word count,
// only translators working into their mother tongue, a second reader on anything
// official who is never the translator, and versions the client can approve.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS linguists(id TEXT PRIMARY KEY, name TEXT NOT NULL, tongue TEXT NOT NULL, fromlangs TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, title TEXT NOT NULL, service TEXT NOT NULL, src TEXT NOT NULL, dst TEXT NOT NULL, body TEXT NOT NULL, words INTEGER NOT NULL, price INTEGER NOT NULL, due TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'quoted', translator TEXT, reader TEXT, work TEXT NOT NULL DEFAULT '', readnote TEXT NOT NULL DEFAULT '', feedback TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
`
export const LANGS = ['English', 'French', 'German', 'Spanish', 'Italian', 'Polish', 'Arabic', 'Mandarin']
export const SERVICES = { Certified: { rate: 16, min: 3500, second: true }, Business: { rate: 12, min: 4500, second: false }, Creative: { rate: 20, min: 9000, second: true } }
export const words = (t) => (String(t).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length + (String(t).match(/\p{Script=Han}/gu) ?? []).length
export const quote = (service, n) => Math.max(SERVICES[service].min, n * SERVICES[service].rate)
// Working days: about 2000 words a day, plus one for the second reader.
export const dueOn = (from, n, second) => { let left = Math.max(1, Math.ceil(n / 2000)) + (second ? 1 : 0), d = from; while (left) { d = addDays(d, 1); if (![0, 6].includes(new Date(d + 'T12:00:00').getDay())) left-- } return d }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'vellum-translation', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3379), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { studio: 'Vellum Translation', currency: 'GBP', sequence: '700' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency'] })
  const today = () => isoDay(now())
  const doc = (did) => { const d = get('SELECT * FROM docs WHERE id=?', String(did)); must(d, 'Not found', 404); return d }
  const person = (pid) => pid ? get('SELECT * FROM linguists WHERE id=? AND active=1', String(pid)) : null
  const can = (l, d) => l.tongue === d.dst && l.fromlangs.split(',').includes(d.src)
  const price = (b) => { must(Object.hasOwn(SERVICES, b.service), 'Certified, business or creative'); must(LANGS.includes(b.src) && LANGS.includes(b.dst) && b.src !== b.dst, 'Choose two different languages'); const body = str(b.body, 'The text', 30000), n = words(body); must(n > 0, 'There are no words in that'); return { body, words: n, price: quote(b.service, n), due: dueOn(today(), n, SERVICES[b.service].second) } }
  const send = (b) => tx(() => { const p = price(b); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email); run('INSERT INTO docs(id,token,ref,name,email,title,service,src,dst,body,words,price,due,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, `VT-${seq}`, str(b.name, 'Your name', 80), mail, str(b.title, 'What is it', 120), b.service, b.src, b.dst, p.body, p.words, p.price, p.due, now().getTime()); notify(mail, `Quote VT-${seq}`, `Accept it on your page: /?doc=${token}`); emit('document.quoted', { words: p.words }); return { token } })
  const own = (token) => { const d = get('SELECT * FROM docs WHERE token=?', token); must(d, 'Not found', 404); return d }
  const ready = (d) => ['delivered', 'approved'].includes(d.state)
  const theirs = (d) => ({ studio: setting('studio'), currency: setting('currency'), ref: d.ref, title: d.title, service: d.service, src: d.src, dst: d.dst, words: d.words, price: d.price, due: d.due, state: d.state, paid: !!d.paid, secondReader: !!d.reader, translation: ready(d) ? d.work : null, translator: ready(d) ? person(d.translator)?.name ?? '' : null })
  const client = (d, b) => tx(() => {
    if (b.what === 'accept') { must(d.state === 'quoted', 'Already accepted', 409); run("UPDATE docs SET state='accepted', due=? WHERE id=?", dueOn(today(), d.words, SERVICES[d.service].second), d.id) }
    else if (b.what === 'approve') { must(d.state === 'delivered', 'Nothing to approve', 409); run("UPDATE docs SET state='approved' WHERE id=?", d.id) }
    else { must(b.what === 'query' && d.state === 'delivered', 'Unknown action', 409); run("UPDATE docs SET state='translating', feedback=? WHERE id=?", str(b.note, 'What should change', 600), d.id) }
  })
  const move = (did, b, user) => tx(() => {
    const d = doc(did)
    if (b.what === 'assign') { must(['accepted', 'translating'].includes(d.state), 'Not waiting for a translator', 409); const t = person(b.translator); must(t && can(t, d), `Needs a ${d.dst} native who reads ${d.src}`, 409); const second = SERVICES[d.service].second; const r = person(b.reader); if (second) { must(r && r.tongue === d.dst, `A ${d.dst} second reader is required`, 409); must(r.id !== t.id, 'The second reader cannot be the translator', 409) } run("UPDATE docs SET translator=?, reader=?, state='translating' WHERE id=?", t.id, second ? r.id : null, d.id) }
    else if (b.what === 'translate') { must(d.state === 'translating', 'Assign it first', 409); const work = str(b.work, 'Translation', 60000); run('UPDATE docs SET work=?, state=? WHERE id=?', work, d.reader ? 'reading' : 'checked', d.id) }
    else if (b.what === 'read') { must(d.state === 'reading', 'Not with the reader', 409); if (b.pass) run("UPDATE docs SET state='checked', work=?, readnote=? WHERE id=?", str(b.work || d.work, 'Translation', 60000), text(b.note, 600), d.id); else run("UPDATE docs SET state='translating', readnote=? WHERE id=?", str(b.note, 'What needs fixing', 600), d.id) }
    else if (b.what === 'deliver') { must(d.state === 'checked', 'Not checked yet', 409); must(d.paid, 'Payment first', 409); run("UPDATE docs SET state='delivered' WHERE id=?", d.id); notify(d.email, `${d.ref} is ready`, 'Read it on your page.') }
    else { must(b.what === 'paid' && !d.paid && d.state !== 'quoted', 'Nothing to take', 409); run('UPDATE docs SET paid=1 WHERE id=?', d.id) }
    audit(user.name, `${b.what} ${d.ref}`)
  })

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), langs: LANGS, services: SERVICES }))
  route('POST', '/api/public/price', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 60); const { body: _, ...p } = price(body); return p })
  route('POST', '/api/public/docs', 'anyone', ({ body, req }) => { limit('d:' + req.socket.remoteAddress, 20); return send(body) })
  route('GET', '/api/public/doc/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/doc/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); client(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), langs: LANGS, linguists: all('SELECT * FROM linguists WHERE active=1 ORDER BY tongue, name'), docs: all("SELECT * FROM docs ORDER BY state IN ('approved','delivered'), due").map(({ token, ...d }) => ({ ...d, can: all('SELECT * FROM linguists WHERE active=1').filter((l) => can(l, d)).map((l) => ({ id: l.id, name: l.name })), readers: all('SELECT id,name FROM linguists WHERE active=1 AND tongue=?', d.dst), needsReader: SERVICES[d.service].second, late: d.due < today() && !['delivered', 'approved', 'quoted'].includes(d.state) })) }))
  route('POST', '/api/docs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/linguists', 'staff', ({ body }) => { must(LANGS.includes(body.tongue), 'Which mother tongue?'); const from = (Array.isArray(body.from) ? body.from : []).filter((l) => LANGS.includes(l) && l !== body.tongue); must(from.length, 'Which languages do they read?'); run('INSERT INTO linguists(id,name,tongue,fromlangs) VALUES(?,?,?,?)', id(), str(body.name, 'Name', 80), body.tongue, from.join(',')) })
  route('POST', '/api/linguists/:id/remove', 'staff', ({ params }) => { must(run('UPDATE linguists SET active=0 WHERE id=?', params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'translation_price', description: 'Price in pence for a word count', inputSchema: object({ service: { type: 'string', enum: Object.keys(SERVICES) }, words: { type: 'integer' } }, ['service', 'words']), run: (a) => { must(Object.hasOwn(SERVICES, a.service), 'Unknown service'); const n = int(a.words, 'Words', 1, 200000); return { pence: quote(a.service, n), second_reader: SERVICES[a.service].second, due: dueOn(today(), n, SERVICES[a.service].second) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Vellum Translation is running: http://localhost:${await build().listen()}`)
