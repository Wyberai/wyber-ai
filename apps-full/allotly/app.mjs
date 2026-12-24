// Allotly: allotment site. Plots, a fair waiting list, offers that expire, yearly
// rent, inspections with a warning before anyone loses a plot.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS plots(code TEXT PRIMARY KEY, size INTEGER NOT NULL, rent INTEGER NOT NULL, tenant TEXT, since TEXT, care TEXT NOT NULL DEFAULT 'good', warned TEXT, water INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS people_list(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, joined INTEGER, declined INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY, plot TEXT NOT NULL REFERENCES plots(code), person TEXT NOT NULL REFERENCES people_list(id), expires TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS charges(id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people_list(id), plot TEXT NOT NULL, year INTEGER NOT NULL, amount INTEGER NOT NULL, paid TEXT, UNIQUE(plot, year, person));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'allotly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3082), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { site: 'Long Meadow Allotments', currency: 'USD', offerDays: '14', warnDays: '56' })
      if (process.env.SAMPLE !== 'off') for (let i = 1; i <= 12; i++) run('INSERT OR IGNORE INTO plots(code,size,rent,water) VALUES(?,?,?,?)', 'P' + String(i).padStart(2, '0'), i % 3 ? 125 : 250, i % 3 ? 3500 : 6500, i % 4 ? 1 : 0)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['site', 'currency', 'offerDays', 'warnDays'] })
  const today = () => isoDay(now())

  const plot = (c) => { const x = get('SELECT * FROM plots WHERE code=?', String(c)); must(x, 'Plot not found', 404); return x }
  const person = (p) => { const x = get('SELECT * FROM people_list WHERE id=?', String(p)); must(x, 'Person not found', 404); return x }
  const expire = () => { for (const o of all("SELECT * FROM offers WHERE state='open' AND expires<?", today())) { run("UPDATE offers SET state='lapsed' WHERE id=?", o.id); run('UPDATE people_list SET declined=declined+1, joined=CASE WHEN declined>=1 THEN NULL ELSE ? END WHERE id=?', now().getTime(), o.person) } }
  // Longest wait first; a second refusal takes you off the list.
  const waiting = () => all("SELECT p.* FROM people_list p WHERE joined IS NOT NULL AND id NOT IN (SELECT person FROM offers WHERE state='open') ORDER BY joined, rowid")
  const stageOf = (p) => (p.tenant ? (p.care === 'good' ? 'tended' : 'needs care') : get("SELECT 1 FROM offers WHERE plot=? AND state='open'", p.code) ? 'offered' : 'vacant')
  const plots = () => all('SELECT * FROM plots ORDER BY code').map((p) => ({ ...p, stage: stageOf(p), tenantName: p.tenant ? person(p.tenant).name : null, owes: p.tenant ? get('SELECT COALESCE(SUM(amount),0) n FROM charges WHERE person=? AND paid IS NULL', p.tenant).n : 0 }))
  const overview = () => { expire(); return { today: today(), plots: plots(), waiting: waiting(), offers: all("SELECT o.*, p.name FROM offers o JOIN people_list p ON p.id=o.person WHERE state='open'"), unpaid: all('SELECT c.*, p.name FROM charges c JOIN people_list p ON p.id=c.person WHERE paid IS NULL ORDER BY year, plot') } }

  const apply = (b) => tx(() => { const to = email(b.email); must(!get('SELECT 1 FROM people_list WHERE email=? AND (joined IS NOT NULL OR id IN (SELECT tenant FROM plots WHERE tenant IS NOT NULL))', to), 'That email is already on the list', 409); const old = get('SELECT * FROM people_list WHERE email=?', to); const token = old?.token ?? id() + id(); if (old) run('UPDATE people_list SET joined=?, declined=0, name=? WHERE id=?', now().getTime(), str(b.name, 'Name', 80), old.id); else run('INSERT INTO people_list(id,token,name,email,joined) VALUES(?,?,?,?,?)', id(), token, str(b.name, 'Name', 80), to, now().getTime()); notify(to, `You are on the list for ${setting('site')}`, `/?me=${token}`); return { token } })
  const offer = (code, user) => tx(() => { expire(); const p = plot(code); must(stageOf(p) === 'vacant', 'Not vacant', 409); const next = waiting()[0]; must(next, 'Nobody is waiting', 409); const until = addDays(today(), Number(setting('offerDays'))); run('INSERT INTO offers(id,plot,person,expires) VALUES(?,?,?,?)', id(), p.code, next.id, until); notify(next.email, `Plot ${p.code} is yours if you want it`, `Answer by ${until}: /?me=${next.token}`); audit(user.name, `offered ${p.code} to ${next.name}`); return { name: next.name } })
  const answer = (who, b) => tx(() => { expire(); const o = get("SELECT * FROM offers WHERE person=? AND state='open'", who.id); must(o, 'There is no open offer', 409); const p = plot(o.plot); if (b.accept) { run("UPDATE offers SET state='accepted' WHERE id=?", o.id); run("UPDATE plots SET tenant=?, since=?, care='good', warned=NULL WHERE code=?", who.id, today(), p.code); run('UPDATE people_list SET joined=NULL WHERE id=?', who.id); run('INSERT OR IGNORE INTO charges(id,person,plot,year,amount) VALUES(?,?,?,?,?)', id(), who.id, p.code, Number(today().slice(0, 4)), p.rent); emit('plot.let', { plot: p.code }) } else { run("UPDATE offers SET state='declined' WHERE id=?", o.id); run('UPDATE people_list SET declined=declined+1, joined=CASE WHEN declined>=1 THEN NULL ELSE ? END WHERE id=?', now().getTime(), who.id) } })
  const inspect = (code, b, user) => tx(() => { const p = plot(code); must(p.tenant, 'Nobody holds it', 409); must(['good', 'poor'].includes(b.care), 'Good or poor'); if (b.care === 'good') run("UPDATE plots SET care='good', warned=NULL WHERE code=?", p.code); else { run("UPDATE plots SET care='poor', warned=COALESCE(warned,?) WHERE code=?", today(), p.code); if (!p.warned) notify(person(p.tenant).email, `Plot ${p.code} needs attention`, `${str(b.note, 'What needs doing', 500)}\nPlease put it right within ${setting('warnDays')} days.`) } audit(user.name, `inspected ${p.code}: ${b.care}`) })
  // A plot can only be taken back after a warning has had time to run.
  const release = (code, b, user) => tx(() => { const p = plot(code); must(p.tenant, 'Already vacant', 409); if (b.reason !== 'gave up') { must(p.warned, 'Record a warning first', 409); must(addDays(p.warned, Number(setting('warnDays'))) <= today(), `The notice runs until ${addDays(p.warned, Number(setting('warnDays')))}`, 409) } run("UPDATE plots SET tenant=NULL, since=NULL, care='good', warned=NULL WHERE code=?", p.code); audit(user.name, `${p.code} released: ${b.reason}`) })
  const raise = (user) => tx(() => { const year = Number(today().slice(0, 4)); let n = 0; for (const p of all('SELECT * FROM plots WHERE tenant IS NOT NULL')) n += run('INSERT OR IGNORE INTO charges(id,person,plot,year,amount) VALUES(?,?,?,?,?)', id(), p.tenant, p.code, year, p.rent).changes; audit(user.name, `raised ${n} rent charge(s) for ${year}`); return { raised: n } })

  route('GET', '/api/site', 'staff', overview)
  route('POST', '/api/plots', 'owner', ({ body }) => { const code = str(body.code, 'Plot', 8).toUpperCase(); must(!get('SELECT 1 FROM plots WHERE code=?', code), 'That plot exists', 409); run('INSERT INTO plots(code,size,rent) VALUES(?,?,?)', code, int(body.size, 'Size in m²', 5, 10000), int(body.rent, 'Yearly rent', 0, 1e9)) })
  route('POST', '/api/waiting', 'staff', ({ body }) => { apply(body) })
  route('POST', '/api/plots/:code/offer', 'staff', ({ params, user }) => offer(params.code, user))
  route('POST', '/api/plots/:code/inspect', 'staff', ({ params, body, user }) => inspect(params.code, body, user))
  route('POST', '/api/plots/:code/release', 'owner', ({ params, body, user }) => release(params.code, body, user))
  route('POST', '/api/rent', 'owner', ({ user }) => raise(user))
  route('POST', '/api/charges/:id/paid', 'owner', ({ params, user }) => { const r = run('UPDATE charges SET paid=? WHERE id=? AND paid IS NULL', today(), params.id); must(r.changes, 'Already paid', 409); audit(user.name, 'recorded rent paid') })

  route('GET', '/api/public/site', 'anyone', () => ({ site: setting('site'), waiting: waiting().length, vacant: plots().filter((p) => p.stage === 'vacant').length }))
  route('POST', '/api/public/apply', 'anyone', ({ body, req }) => { limit('apply:' + req.socket.remoteAddress, 5); apply(body); return { ok: true } })
  const byToken = (t) => { const p = get('SELECT * FROM people_list WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const mine = (who) => { expire(); const p = person(who.id); const o = get("SELECT * FROM offers WHERE person=? AND state='open'", p.id); const held = all('SELECT code, size, care, warned FROM plots WHERE tenant=?', p.id); const place = waiting().findIndex((w) => w.id === p.id); return { site: setting('site'), currency: setting('currency'), name: p.name, place: place < 0 ? null : place + 1, offer: o ? { plot: plot(o.plot), expires: o.expires } : null, plots: held, charges: all('SELECT plot, year, amount, paid FROM charges WHERE person=? ORDER BY year DESC', p.id) } }
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 20); const p = byToken(params.token); answer(p, body); return mine(p) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'plots', description: 'Plots with stage, tenant and rent owed (cents)', inputSchema: object({}), run: () => { expire(); return plots().map((p) => ({ code: p.code, stage: p.stage, tenant: p.tenantName, owes: p.owes })) } },
    { name: 'waiting_list', description: 'Who is next, in order', inputSchema: object({}), run: () => { expire(); return waiting().map((w, i) => ({ place: i + 1, name: w.name })) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Allotly is running: http://localhost:${await build().listen()}`)
