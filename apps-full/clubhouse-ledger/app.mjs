// Clubhouse Ledger: member accounts. Subscriptions charged once a season, bar tab
// with a limit, fixtures with availability and match fees, payments and reminders.
// A ledger of entries: nothing is edited, mistakes are reversed.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, grade TEXT NOT NULL, reminded TEXT);
CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id), date TEXT NOT NULL, kind TEXT NOT NULL, what TEXT NOT NULL, amount INTEGER NOT NULL, ref TEXT, reverses TEXT UNIQUE, who TEXT NOT NULL, UNIQUE(member, ref));
CREATE TABLE IF NOT EXISTS grades(name TEXT PRIMARY KEY, subs INTEGER NOT NULL, fee INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bar(name TEXT PRIMARY KEY, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fixtures(id TEXT PRIMARY KEY, date TEXT NOT NULL, opponent TEXT NOT NULL, place TEXT NOT NULL, played INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS availability(fixture TEXT NOT NULL, member TEXT NOT NULL, answer TEXT NOT NULL, PRIMARY KEY(fixture, member));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'clubhouse-ledger', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3094), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { club: 'Old Mill Cricket Club', currency: 'USD', limit: '5000' })
      for (const [n, s, f] of [['Senior', 12000, 800], ['Junior', 4000, 300], ['Social', 2500, 0]]) run('INSERT OR IGNORE INTO grades VALUES(?,?,?)', n, s, f)
      for (const [n, p] of [['Pint', 550], ['Half', 300], ['Soft drink', 200], ['Crisps', 100]]) run('INSERT OR IGNORE INTO bar VALUES(?,?)', n, p)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency', 'limit'] })
  const today = () => isoDay(now())

  const member = (m) => { const x = get('SELECT * FROM members WHERE id=?', String(m)); must(x, 'Member not found', 404); return x }
  const grade = (g) => { const x = get('SELECT * FROM grades WHERE name=?', String(g)); must(x, 'Choose a grade'); return x }
  // Positive is owed to the club, negative is credit.
  const balance = (mid) => get('SELECT COALESCE(SUM(amount),0) n FROM entries WHERE member=?', mid).n
  const post = (mid, kind, what, amount, who, extra = {}) => run('INSERT OR IGNORE INTO entries(id,member,date,kind,what,amount,ref,reverses,who) VALUES(?,?,?,?,?,?,?,?,?)', id(), mid, today(), kind, what, amount, extra.ref ?? null, extra.reverses ?? null, who).changes
  const stage = (m) => { const b = balance(m.id); if (b <= 0) return 'settled'; const paid = get("SELECT 1 FROM entries WHERE member=? AND kind='payment' AND date>=?", m.id, addDays(today(), -60)); if (paid) return 'part paid'; return m.reminded && m.reminded >= addDays(today(), -30) ? 'reminded' : 'open' }
  const shape = (m) => ({ ...m, balance: balance(m.id), stage: stage(m) })
  const members = () => all('SELECT * FROM members ORDER BY name').map(shape)

  const tab = (mid, b, who) => tx(() => { const m = member(mid); const items = (Array.isArray(b.items) ? b.items : []).filter((i) => Number(i.qty) > 0).map((i) => { const x = get('SELECT * FROM bar WHERE name=?', String(i.name)); must(x, 'Not on the bar list'); return { ...x, qty: int(i.qty, 'Quantity', 1, 50) } }); must(items.length, 'Nothing chosen'); const total = items.reduce((a, i) => a + i.price * i.qty, 0); must(balance(m.id) + total <= Number(setting('limit')), 'Over the tab limit: take a payment first', 409); post(m.id, 'bar', items.map((i) => `${i.qty} × ${i.name}`).join(', '), total, who) })
  const pay = (mid, b, who) => { const m = member(mid); const amount = int(b.amount, 'Amount', 1, 1e9); must(['cash', 'card', 'bank'].includes(b.method), 'Cash, card or bank'); post(m.id, 'payment', `Paid by ${b.method}`, -amount, who) }
  const reverse = (eid, reason, who) => tx(() => { const e = get('SELECT * FROM entries WHERE id=?', String(eid)); must(e, 'Entry not found', 404); must(!e.reverses && !get('SELECT 1 FROM entries WHERE reverses=?', e.id), 'Already reversed', 409); post(e.member, 'reversal', `Reversed: ${e.what} (${str(reason, 'Why', 200)})`, -e.amount, who, { reverses: e.id }); audit(who, `reversed ${e.what}`) })
  const subs = (season, who) => tx(() => { const s = str(season, 'Season', 20); let n = 0; for (const m of all('SELECT * FROM members')) n += post(m.id, 'subscription', `${s} subscription (${m.grade})`, grade(m.grade).subs, who, { ref: 'subs:' + s }); audit(who, `raised ${n} subscriptions for ${s}`); return { raised: n } })
  // Match fees go to whoever actually played, once per fixture.
  const played = (fid, ids, who) => tx(() => { const f = get('SELECT * FROM fixtures WHERE id=?', String(fid)); must(f, 'Fixture not found', 404); must(!f.played, 'Fees already charged', 409); must(f.date <= today(), 'Not played yet', 409); const team = [...new Set(Array.isArray(ids) ? ids.map(String) : [])]; must(team.length, 'Choose who played'); for (const mid of team) { const m = member(mid), fee = grade(m.grade).fee; if (fee) post(m.id, 'match fee', `Match v ${f.opponent}`, fee, who, { ref: 'match:' + f.id }) } run('UPDATE fixtures SET played=1 WHERE id=?', f.id) })
  const remind = (who) => tx(() => { let n = 0; for (const m of members().filter((x) => x.balance > 0 && x.stage !== 'reminded')) { notify(m.email, `Your ${setting('club')} account`, `There is a balance to pay: /?me=${m.token}`); run('UPDATE members SET reminded=? WHERE id=?', today(), m.id); n++ } audit(who, `sent ${n} reminders`); emit('reminders.sent', { count: n }); return { reminded: n } })
  const fixtures = () => all('SELECT * FROM fixtures WHERE date>=? OR played=0 ORDER BY date', addDays(today(), -14)).map((f) => ({ ...f, answers: all('SELECT a.answer, a.member, m.name FROM availability a JOIN members m ON m.id=a.member WHERE fixture=? ORDER BY m.name', f.id) }))

  route('GET', '/api/club', 'staff', () => ({ today: today(), currency: setting('currency'), members: members(), grades: all('SELECT * FROM grades ORDER BY subs DESC'), bar: all('SELECT * FROM bar ORDER BY price DESC'), fixtures: fixtures() }))
  route('GET', '/api/members/:id', 'staff', ({ params }) => ({ ...shape(member(params.id)), entries: all('SELECT e.*, (SELECT 1 FROM entries r WHERE r.reverses=e.id) reversed FROM entries e WHERE member=? ORDER BY rowid DESC', params.id) }))
  route('POST', '/api/members', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM members WHERE email=?', to), 'Already a member', 409); run('INSERT INTO members(id,token,name,email,grade) VALUES(?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), to, grade(body.grade).name) })
  route('POST', '/api/members/:id/tab', 'staff', ({ params, body, user }) => tab(params.id, body, user.name))
  route('POST', '/api/members/:id/pay', 'staff', ({ params, body, user }) => pay(params.id, body, user.name))
  route('POST', '/api/entries/:id/reverse', 'owner', ({ params, body, user }) => reverse(params.id, body.reason, user.name))
  route('POST', '/api/subs', 'owner', ({ body, user }) => subs(body.season, user.name))
  route('POST', '/api/remind', 'owner', ({ user }) => remind(user.name))
  route('POST', '/api/fixtures', 'staff', ({ body }) => run('INSERT INTO fixtures(id,date,opponent,place) VALUES(?,?,?,?)', id(), day(body.date), str(body.opponent, 'Opponent', 80), str(body.place, 'Where', 120)))
  route('POST', '/api/fixtures/:id/played', 'staff', ({ params, body, user }) => played(params.id, body.members, user.name))

  const byToken = (t) => { const m = get('SELECT * FROM members WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const mine = (m) => ({ club: setting('club'), currency: setting('currency'), name: m.name, balance: balance(m.id), entries: all('SELECT date, what, amount FROM entries WHERE member=? ORDER BY rowid DESC LIMIT 40', m.id), fixtures: all('SELECT f.id, f.date, f.opponent, f.place, a.answer FROM fixtures f LEFT JOIN availability a ON a.fixture=f.id AND a.member=? WHERE f.date>=? AND f.played=0 ORDER BY f.date', m.id, today()) })
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 60); const m = byToken(params.token); must(['yes', 'no', 'maybe'].includes(body.answer), 'Yes, no or maybe'); must(get('SELECT 1 FROM fixtures WHERE id=? AND date>=? AND played=0', String(body.fixture), today()), 'That fixture is closed', 409); run('INSERT INTO availability VALUES(?,?,?) ON CONFLICT(fixture,member) DO UPDATE SET answer=excluded.answer', body.fixture, m.id, body.answer); return mine(m) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'who_owes', description: 'Members owing money, largest first, in cents', inputSchema: object({}), run: () => members().filter((m) => m.balance > 0).sort((a, b) => b.balance - a.balance).map((m) => ({ name: m.name, balance: m.balance, stage: m.stage })) },
    { name: 'availability', description: 'Upcoming fixtures with who is available', inputSchema: object({}), run: () => fixtures().filter((f) => !f.played).map((f) => ({ date: f.date, opponent: f.opponent, yes: f.answers.filter((a) => a.answer === 'yes').map((a) => a.name), maybe: f.answers.filter((a) => a.answer === 'maybe').map((a) => a.name) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Clubhouse Ledger is running: http://localhost:${await build().listen()}`)
