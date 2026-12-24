// Primrose Celebrants: a ceremony that sounds like the two of you. One ceremony
// a day, their stories gathered in their own words, numbered script drafts they
// comment on and approve, and a balance that is due before the day.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS ceremonies(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, names TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, place TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', fee INTEGER, deposit INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, met TEXT NOT NULL DEFAULT '', said TEXT NOT NULL DEFAULT '', loved TEXT NOT NULL DEFAULT '', avoid TEXT NOT NULL DEFAULT '', approved INTEGER);
CREATE TABLE IF NOT EXISTS drafts(ceremony TEXT NOT NULL REFERENCES ceremonies(id) ON DELETE CASCADE, n INTEGER NOT NULL, body TEXT NOT NULL, comment TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, PRIMARY KEY(ceremony, n));
`
export const KINDS = ['Wedding ceremony', 'Vow renewal', 'Naming day', 'Memorial', 'Elopement words', 'Bilingual ceremony', 'Script only']
const BALANCE = 14
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'primrose-celebrants', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3349), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { business: 'Primrose Celebrants', currency: 'GBP' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['business', 'currency'] })
  const today = () => isoDay(now())
  const taken = (date, except = '') => !!get("SELECT 1 FROM ceremonies WHERE date=? AND state='held' AND id<>? AND kind<>'Script only'", date, except)
  const one = (cid) => { const c = get('SELECT * FROM ceremonies WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const drafts = (c) => all('SELECT n, body, comment, at FROM drafts WHERE ceremony=? ORDER BY n DESC', c.id)
  const owing = (c) => (c.fee ?? 0) - c.paid
  const ask = (b) => tx(() => { must(KINDS.includes(b.kind), 'What sort of ceremony?'); const date = day(b.date); must(date > today() && date <= addDays(today(), 1095), 'A date in the next three years'); must(b.kind === 'Script only' || !taken(date), 'That day is already taken', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO ceremonies(id,token,names,email,phone,kind,date,place) VALUES(?,?,?,?,?,?,?,?)', id(), token, str(b.names, 'Your names', 120), mail, str(b.phone, 'Phone', 30), b.kind, date, str(b.place, 'Where', 200)); notify(mail, 'Shall we have coffee?', `We will be in touch. Your page: /?ours=${token}`); emit('ceremony.asked', { date }); return { token } })
  const move = (cid, b, user) => tx(() => {
    const c = one(cid)
    must(c.state !== 'released', 'Released', 409)
    if (b.what === 'quote') { must(c.state === 'asked', 'Already held', 409); const fee = int(b.fee, 'Fee', 1, 1e7), deposit = int(b.deposit, 'Deposit', 0, fee); run('UPDATE ceremonies SET fee=?, deposit=? WHERE id=?', fee, deposit, c.id); notify(c.email, 'Your fee', 'The date is held once the deposit is in.') }
    else if (b.what === 'payment') { must(c.fee, 'Quote them first', 409); const amount = int(b.amount, 'Amount', 1, owing(c)); const paid = c.paid + amount; if (c.state === 'asked' && paid >= c.deposit) { must(c.kind === 'Script only' || !taken(c.date, c.id), 'Another ceremony holds that day', 409); run("UPDATE ceremonies SET state='held' WHERE id=?", c.id); notify(c.email, `${c.date} is yours`, 'Tell us your stories on your page.') } run('UPDATE ceremonies SET paid=? WHERE id=?', paid, c.id) }
    else if (b.what === 'draft') { must(c.state === 'held', 'Hold the date first', 409); must(c.approved == null, 'They have approved it', 409); const n = (get('SELECT MAX(n) n FROM drafts WHERE ceremony=?', c.id).n ?? 0) + 1; run('INSERT INTO drafts(ceremony,n,body,at) VALUES(?,?,?,?)', c.id, n, str(b.body, 'The script', 20000), today()); notify(c.email, `Draft ${n} is ready`, 'Read it aloud and tell us what sounds wrong.') }
    else if (b.what === 'done') { must(c.state === 'held' && c.date <= today(), 'Not yet', 409); must(!owing(c), 'There is money owing', 409); run("UPDATE ceremonies SET state='done' WHERE id=?", c.id) }
    else { must(b.what === 'release', 'Unknown action'); run("UPDATE ceremonies SET state='released' WHERE id=?", c.id); notify(c.email, 'We have released the date', 'Get in touch if this is a surprise.') }
    audit(user.name, `${b.what} ${c.names}`)
  })
  const own = (token) => { const c = get('SELECT * FROM ceremonies WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ business: setting('business'), currency: setting('currency'), names: c.names, kind: c.kind, date: c.date, place: c.place, state: c.state, fee: c.fee, deposit: c.deposit, paid: c.paid, balanceBy: addDays(c.date, -BALANCE), met: c.met, said: c.said, loved: c.loved, avoid: c.avoid, approved: c.approved, drafts: drafts(c) })

  route('GET', '/api/public/celebrant', 'anyone', () => ({ business: setting('business'), kinds: KINDS, today: today(), taken: all("SELECT date FROM ceremonies WHERE state='held' AND date>=? AND kind<>'Script only'", today()).map((r) => r.date) }))
  route('POST', '/api/public/ceremonies', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/ceremony/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/ceremony/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const c = own(params.token); tx(() => { must(['asked', 'held'].includes(c.state), 'This is closed', 409); if (body.what === 'stories') { must(c.approved == null, 'The script is approved', 409); run('UPDATE ceremonies SET met=?, said=?, loved=?, avoid=? WHERE id=?', text(body.met, 3000), text(body.said, 3000), text(body.loved, 3000), text(body.avoid, 1500), c.id) } else { const d = drafts(c)[0]; must(d && c.approved == null, 'Nothing to answer', 409); must(Number(body.n) === d.n, 'There is a newer draft', 409); if (body.what === 'comment') { run('UPDATE drafts SET comment=? WHERE ceremony=? AND n=?', str(body.comment, 'Your notes', 3000), c.id, d.n); emit('draft.commented', { n: d.n }) } else { must(body.what === 'approve', 'Unknown action'); run('UPDATE ceremonies SET approved=? WHERE id=?', d.n, c.id); emit('draft.approved', { n: d.n }) } } }); return theirs(own(params.token)) })
  route('GET', '/api/diary', 'staff', () => ({ today: today(), currency: setting('currency'), ceremonies: all("SELECT * FROM ceremonies WHERE state IN ('asked','held') ORDER BY date").map(({ token, ...c }) => ({ ...c, drafts: drafts(c), owing: owing(c), balanceLate: c.state === 'held' && owing(c) > 0 && today() > addDays(c.date, -BALANCE) })) }))
  route('POST', '/api/ceremonies/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'date_free', description: 'Whether a ceremony date is free', inputSchema: object({ date: { type: 'string' } }, ['date']), run: (a) => ({ date: day(a.date), free: a.date > today() && !taken(a.date) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Primrose Celebrants is running: http://localhost:${await build().listen()}`)
