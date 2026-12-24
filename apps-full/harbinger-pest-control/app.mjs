// Harbinger Pest Control: gone, and the gap sealed. Signs described online,
// urgent cases first, an inspection with a price, visits that record the method
// and product used, proofing points that must be sealed, and business contracts.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS cases_(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, pest TEXT NOT NULL, signs TEXT NOT NULL, pets INTEGER NOT NULL, business INTEGER NOT NULL, urgent INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new', price INTEGER, accepted INTEGER NOT NULL DEFAULT 0, next TEXT, contract INTEGER, paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, case_ TEXT NOT NULL REFERENCES cases_(id) ON DELETE CASCADE, date TEXT NOT NULL, tech TEXT NOT NULL, method TEXT NOT NULL, product TEXT NOT NULL, note TEXT NOT NULL, activity TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gaps(id TEXT PRIMARY KEY, case_ TEXT NOT NULL REFERENCES cases_(id) ON DELETE CASCADE, place TEXT NOT NULL, fix TEXT NOT NULL, sealed TEXT);
`
export const PESTS = { Mice: 'Rodent', Rats: 'Rodent', 'Wasp nest': 'Insect', Ants: 'Insect', Moths: 'Insect', 'Bed bugs': 'Insect', 'Pigeon proofing': 'Bird', 'Business contract': 'Rodent' }
// Gentlest first. A poison is only offered once something gentler has been tried.
export const METHODS = ['Proofing', 'Traps', 'Heat or cold', 'Targeted insecticide', 'Rodenticide']
export const ACTIVITY = ['Heavy', 'Some', 'None seen']
export const isUrgent = (b) => b.pest === 'Wasp nest' && !!b.indoors || !!b.business && ['Mice', 'Rats'].includes(b.pest) || !!b.bitten
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'harbinger-pest-control', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3386), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Harbinger Pest Control', currency: 'GBP', phone: '01234 000000', sequence: '400' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const theCase = (cid) => { const c = get('SELECT * FROM cases_ WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const visits = (c) => all('SELECT date, tech, method, product, note, activity FROM visits WHERE case_=? ORDER BY date, rowid', c.id)
  const gaps = (c) => all('SELECT id, place, fix, sealed FROM gaps WHERE case_=? ORDER BY rowid', c.id)
  const report = (b) => tx(() => { must(Object.hasOwn(PESTS, b.pest), 'What have you seen?'); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email), urgent = isUrgent(b) ? 1 : 0; run('INSERT INTO cases_(id,token,ref,name,email,phone,address,pest,signs,pets,business,urgent,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, `HP-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.pest, str(b.signs, 'What have you noticed', 800), b.pets ? 1 : 0, b.business ? 1 : 0, urgent, now().getTime()); notify(mail, `HP-${seq}: we have your report`, `Your page: /?case=${token}`); emit('case.reported', { pest: b.pest, urgent: !!urgent }); return { token, urgent: !!urgent } })
  const move = (cid, b, user) => tx(() => {
    const c = theCase(cid); must(c.state !== 'closed', 'Closed', 409)
    if (b.what === 'inspect') { must(c.state === 'new' || c.state === 'quoted', 'Already under way', 409); const found = (Array.isArray(b.gaps) ? b.gaps : String(b.gaps ?? '').split('\n')).map((x) => String(x).trim()).filter(Boolean).slice(0, 20); run("UPDATE cases_ SET price=?, state='quoted' WHERE id=?", int(b.price, 'Price', 100, 1e7), c.id); run('DELETE FROM gaps WHERE case_=?', c.id); for (const g of found) { const [place, fix] = g.split(' - '); run('INSERT INTO gaps(id,case_,place,fix) VALUES(?,?,?,?)', id(), c.id, str(place, 'Where', 120), text(fix, 200) || 'Seal') } notify(c.email, 'Inspection and price', 'Accept it on your page.') }
    else if (b.what === 'visit') { must(c.accepted, 'Waiting for the customer to accept', 409); must(METHODS.includes(b.method), 'Which method?'); must(ACTIVITY.includes(b.activity), 'How much activity?'); must(b.method !== 'Rodenticide' || visits(c).some((v) => v.method !== 'Rodenticide'), 'Try a gentler method first', 409); const chemical = ['Targeted insecticide', 'Rodenticide'].includes(b.method); const product = chemical ? str(b.product, 'Product used', 120) : text(b.product, 120); must(!chemical || !c.pets || b.petsafe, 'There are pets: confirm the bait or spray is out of their reach'); run('INSERT INTO visits VALUES(?,?,?,?,?,?,?,?)', id(), c.id, today(), user.name, b.method, product, str(b.note, 'What you did', 800), b.activity); const next = b.next ? day(b.next) : null; must(!next || next > today(), 'Next visit is in the future'); run("UPDATE cases_ SET state='treating', next=? WHERE id=?", next, c.id); notify(c.email, 'Visit report', `${b.method}. ${b.activity} activity.`) }
    else if (b.what === 'seal') { must(run('UPDATE gaps SET sealed=? WHERE id=? AND case_=? AND sealed IS NULL', today(), String(b.gap), c.id).changes, 'Already sealed', 409) }
    else if (b.what === 'contract') { must(c.business, 'Contracts are for businesses', 409); const weeks = int(b.weeks, 'Every how many weeks', 2, 26); run('UPDATE cases_ SET contract=?, next=? WHERE id=?', weeks, c.next ?? addDays(today(), weeks * 7), c.id) }
    else if (b.what === 'paid') { must(c.accepted && !c.paid, 'Nothing to take', 409); run('UPDATE cases_ SET paid=1 WHERE id=?', c.id) }
    else { must(b.what === 'close', 'Unknown action'); if (c.accepted) { must(visits(c).at(-1)?.activity === 'None seen', 'The last visit still saw activity', 409); must(gaps(c).every((g) => g.sealed), 'Every gap must be sealed first', 409) } run("UPDATE cases_ SET state='closed', next=NULL WHERE id=?", c.id); notify(c.email, `${c.ref} closed`, 'Gone, and the gaps sealed.') }
    audit(user.name, `${b.what} ${c.ref}`)
  })
  const own = (token) => { const c = get('SELECT * FROM cases_ WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), today: today(), ref: c.ref, pest: c.pest, address: c.address, state: c.state, urgent: !!c.urgent, price: c.price, accepted: !!c.accepted, paid: !!c.paid, next: c.next, contract: c.contract, visits: visits(c), gaps: gaps(c) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), pests: Object.keys(PESTS) }))
  route('POST', '/api/public/cases', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return report(body) })
  route('GET', '/api/public/case/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/case/:token/accept', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const c = own(params.token); must(c.state === 'quoted' && !c.accepted, 'Nothing to accept', 409); run('UPDATE cases_ SET accepted=1 WHERE id=?', c.id); emit('case.accepted', { ref: c.ref }) }); return theirs(own(params.token)) })
  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), methods: METHODS, activity: ACTIVITY, cases: all("SELECT * FROM cases_ ORDER BY state='closed', urgent DESC, next IS NULL, next, at").map(({ token, ...c }) => ({ ...c, visits: visits(c), gaps: gaps(c), due: !!c.next && c.next <= today() })) }))
  route('POST', '/api/cases/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'treatment_log', description: 'Products and methods used by date, without customer details', inputSchema: object({}), run: () => all('SELECT v.date, v.method, v.product, v.tech, c.ref, c.pest FROM visits v JOIN cases_ c ON c.id=v.case_ ORDER BY v.date DESC LIMIT 100') })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Harbinger Pest Control is running: http://localhost:${await build().listen()}`)
