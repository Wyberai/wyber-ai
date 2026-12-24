// Pennyroyal Herbalist: plants with careful advice. A full history before
// anything, warning signs and medicines flagged for the herbalist, blends that
// cannot be made up over an unanswered caution, and a review after a month.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, born TEXT NOT NULL, history TEXT NOT NULL, medicines TEXT NOT NULL, allergies TEXT NOT NULL, pregnant INTEGER NOT NULL, date TEXT, time TEXT, how TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', referral TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS herbs(name TEXT PRIMARY KEY, caution TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS blends(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, herbs TEXT NOT NULL, directions TEXT NOT NULL, checked TEXT NOT NULL, price INTEGER NOT NULL, weeks INTEGER NOT NULL, date TEXT NOT NULL, review TEXT NOT NULL, repeats INTEGER NOT NULL, asked INTEGER NOT NULL DEFAULT 0, sent TEXT);
CREATE TABLE IF NOT EXISTS checkins(client TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, date TEXT NOT NULL, score INTEGER NOT NULL, note TEXT NOT NULL);
`
export const HOW = ['In person', 'Online']
const TIMES = ['10:00', '11:30', '14:00', '15:30']
// Words in a history that mean a doctor first.
const RED = ['chest pain', 'blood in', 'coughing blood', 'weight loss', 'fainting', 'suicid', 'new lump', 'black stool']
const HERBS = [['Chamomile', 'daisy family allergy'], ['Peppermint', 'can worsen reflux'], ['St John\'s wort', 'interacts with many medicines including the pill and antidepressants'], ['Valerian', 'adds to sedatives'], ['Ginger', 'care with blood thinners'], ['Liquorice', 'raises blood pressure'], ['Lemon balm', ''], ['Nettle', ''], ['Sage', 'avoid in pregnancy'], ['Fennel', '']]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pennyroyal-herbalist', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3358), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { practice: 'Pennyroyal Herbalist', currency: 'GBP', phone: '01234 000000', first: '6500', follow: '3500' }); if (!get('SELECT 1 FROM herbs LIMIT 1')) for (const x of HERBS) run('INSERT INTO herbs VALUES(?,?)', ...x) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['practice', 'currency', 'phone', 'first', 'follow'] })
  const today = () => isoDay(now())
  const slots = () => { const out = []; for (let i = 1; out.length < 16 && i < 30; i++) { const date = addDays(today(), i); if ([0, 6].includes(new Date(date + 'T12:00:00').getDay())) continue; for (const time of TIMES) if (!get("SELECT 1 FROM clients WHERE date=? AND time=? AND state='booked'", date, time)) out.push({ date, time }) } return out }
  const free = (b) => must(slots().some((s) => s.date === b.date && s.time === b.time), 'That time has gone', 409)
  const client = (cid) => { const c = get('SELECT * FROM clients WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const flags = (c) => { const out = RED.filter((w) => c.history.toLowerCase().includes(w)).map((w) => `Warning sign: "${w}". Refer to a doctor.`); if (c.medicines) out.push(`On medicines: ${c.medicines}`); if (c.allergies) out.push(`Allergies: ${c.allergies}`); if (c.pregnant) out.push('Pregnant or breastfeeding'); return out }
  const cautions = (c, names) => (c.medicines || c.allergies || c.pregnant) ? all('SELECT * FROM herbs').filter((x) => x.caution && names.includes(x.name)).map((x) => `${x.name}: ${x.caution}`) : []
  const blends = (c) => all('SELECT * FROM blends WHERE client=? ORDER BY date DESC, rowid DESC', c.id)
  const book = (b) => tx(() => { free(b); must(HOW.includes(b.how), 'In person or online?'); const born = day(b.born); must(born <= addDays(today(), -16 * 365 - 4), 'Under sixteens: please ring us'); must(b.consent === true || b.consent === 'on', 'We need your consent to keep your history'); const token = id() + id(), mail = email(b.email); run('INSERT INTO clients(id,token,name,email,phone,born,history,medicines,allergies,pregnant,date,time,how,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), born, str(b.history, 'What is going on', 2000), text(b.medicines, 500), text(b.allergies, 300), b.pregnant ? 1 : 0, b.date, b.time, b.how, now().getTime()); notify(mail, `${b.date} at ${b.time}`, `Your page: /?client=${token}`); emit('consultation.booked', { date: b.date }); return { token } })
  const move = (cid, b, user) => tx(() => {
    const c = client(cid)
    if (b.what === 'blend') {
      must(c.state !== 'referred', 'Referred to a doctor. Lift the referral first.', 409)
      const names = Array.isArray(b.herbs) ? b.herbs : []
      must(names.length && names.every((n) => get('SELECT 1 FROM herbs WHERE name=?', n)), 'Choose from the dispensary')
      const found = cautions(c, names)
      const checked = text(b.checked, 600)
      must(!found.length || checked.length >= 15, `Say how you checked: ${found.join('; ')}`, 409)
      const weeks = int(b.weeks, 'Weeks', 1, 12)
      run('INSERT INTO blends(id,client,herbs,directions,checked,price,weeks,date,review,repeats) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), c.id, names.join(', '), str(b.directions, 'Directions', 500), checked, int(b.price, 'Price', 0, 1e7), weeks, today(), addDays(today(), 30), int(b.repeats || 0, 'Repeats', 0, 6))
      run("UPDATE clients SET state='care', date=NULL, time=NULL WHERE id=?", c.id)
      notify(c.email, 'Your blend is being made', 'Directions are on your page.')
    } else if (b.what === 'refer') { const why = str(b.referral, 'What to tell their doctor', 600); run("UPDATE clients SET state='referred', referral=?, date=NULL, time=NULL WHERE id=?", why, c.id); run('UPDATE blends SET repeats=0, asked=0 WHERE client=?', c.id); notify(c.email, 'Please see your doctor', why) }
    else if (b.what === 'lift') { must(c.state === 'referred', 'Not referred', 409); run("UPDATE clients SET state='care' WHERE id=?", c.id) }
    else if (b.what === 'sent') { const x = get('SELECT * FROM blends WHERE client=? AND (sent IS NULL OR asked=1) ORDER BY rowid DESC LIMIT 1', c.id); must(x && c.state !== 'referred', 'Nothing to send', 409); if (x.asked) run('UPDATE blends SET asked=0, repeats=repeats-1, sent=? WHERE id=?', today(), x.id); else run('UPDATE blends SET sent=? WHERE id=?', today(), x.id) }
    else { must(b.what === 'medicines', 'Unknown action'); run('UPDATE clients SET medicines=? WHERE id=?', text(b.medicines, 500), c.id) }
    audit(user.name, `${b.what} ${c.name}`)
  })
  const own = (token) => { const c = get('SELECT * FROM clients WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ practice: setting('practice'), phone: setting('phone'), currency: setting('currency'), name: c.name, state: c.state, date: c.date, time: c.time, how: c.how, referral: c.referral, medicines: c.medicines, blends: blends(c).map((x) => ({ id: x.id, herbs: x.herbs, directions: x.directions, price: x.price, review: x.review, sent: x.sent, repeats: x.repeats, asked: !!x.asked })), checkins: all('SELECT date, score, note FROM checkins WHERE client=? ORDER BY rowid DESC LIMIT 6', c.id), slots: c.state === 'care' && !c.date ? slots() : [] })

  route('GET', '/api/public/practice', 'anyone', () => ({ practice: setting('practice'), currency: setting('currency'), first: Number(setting('first')), follow: Number(setting('follow')), how: HOW, slots: slots() }))
  route('POST', '/api/public/clients', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/client/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/client/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const c = own(params.token); tx(() => {
    if (body.what === 'checkin') { run('INSERT INTO checkins VALUES(?,?,?,?)', c.id, today(), int(body.score, 'Score', 1, 10), text(body.note, 500)) }
    else if (body.what === 'medicines') { run('UPDATE clients SET medicines=? WHERE id=?', str(body.medicines, 'Medicines', 500), c.id); run('UPDATE blends SET repeats=0, asked=0 WHERE client=?', c.id) }
    else if (body.what === 'repeat') { must(c.state === 'care' && run('UPDATE blends SET asked=1 WHERE id=? AND client=? AND repeats>0 AND asked=0 AND sent IS NOT NULL', String(body.blend), c.id).changes, 'Please book a review', 409) }
    else { must(body.what === 'follow' && c.state === 'care' && !c.date, 'Nothing to book', 409); free(body); run("UPDATE clients SET state='booked', date=?, time=? WHERE id=?", body.date, body.time, c.id) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/dispensary', 'staff', () => ({ today: today(), currency: setting('currency'), herbs: all('SELECT * FROM herbs ORDER BY name'), clients: all('SELECT * FROM clients ORDER BY date IS NULL, date, time, at').map(({ token, ...c }) => { const last = blends(c)[0]; return { ...c, flags: flags(c), blends: blends(c), checkins: all('SELECT date, score, note FROM checkins WHERE client=? ORDER BY rowid DESC LIMIT 3', c.id), reviewDue: !!last && c.state === 'care' && last.review <= today() } }) }))
  route('POST', '/api/clients/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/herbs', 'owner', ({ body }) => { run('INSERT INTO herbs VALUES(?,?) ON CONFLICT(name) DO UPDATE SET caution=excluded.caution', str(body.name, 'Herb', 60), text(body.caution, 300)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'herb_cautions', description: 'Dispensary herbs and their cautions. No client details.', inputSchema: object({}), run: () => all('SELECT * FROM herbs ORDER BY name') })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pennyroyal Herbalist is running: http://localhost:${await build().listen()}`)
