// Driftwood Gallery: art made within sight of the sea. Each work is one of one:
// reserved for three days, bought outright or in interest free instalments,
// delivered or collected, and the maker paid their share once it is paid for.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS makers(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, share INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY, maker TEXT NOT NULL REFERENCES makers(id), title TEXT NOT NULL, medium TEXT NOT NULL, price INTEGER NOT NULL, size TEXT NOT NULL, hue INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'wall', settled TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, work TEXT NOT NULL REFERENCES works(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, months INTEGER NOT NULL, delivery TEXT NOT NULL, address TEXT NOT NULL, total INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'held', until TEXT, sent TEXT, date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events_(id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, places INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visits(event TEXT NOT NULL REFERENCES events_(id) ON DELETE CASCADE, name TEXT NOT NULL, email TEXT NOT NULL, people INTEGER NOT NULL, UNIQUE(event, email));
`
export const MEDIA = ['Painting', 'Ceramic', 'Print']
const DELIVERY = 2500, SPREAD_FROM = 25000, HOLD = 3
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'driftwood-gallery', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3357), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => defaults(run, { gallery: 'Driftwood Gallery', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['gallery', 'currency', 'phone'] })
  const today = () => isoDay(now())
  // A hold nobody paid towards goes back on the wall.
  const lapse = () => { for (const s of all("SELECT id, work FROM sales WHERE state='held' AND paid=0 AND until<?", today())) { run("UPDATE sales SET state='lapsed' WHERE id=?", s.id); run("UPDATE works SET state='wall' WHERE id=?", s.work) } }
  const works = () => all('SELECT w.id, w.title, w.medium, w.price, w.size, w.hue, w.state, m.name maker FROM works w JOIN makers m ON m.id=w.maker ORDER BY w.state DESC, w.at DESC')
  const events = () => all('SELECT e.id, e.title, e.date, e.places - COALESCE((SELECT SUM(people) FROM visits v WHERE v.event=e.id),0) left_ FROM events_ e WHERE e.date>=? ORDER BY e.date', today()).map(({ left_, ...e }) => ({ ...e, left: left_ }))
  const reserve = (b) => tx(() => { lapse(); const w = get('SELECT * FROM works WHERE id=?', String(b.work)); must(w && w.state === 'wall', 'That piece is taken', 409); const months = int(b.months || 1, 'Instalments', 1, 10); must(months === 1 || w.price >= SPREAD_FROM, 'Instalments are for larger pieces'); const post = b.delivery === 'deliver'; const address = post ? str(b.address, 'Address', 300) : ''; const token = id() + id(), mail = email(b.email), until = addDays(today(), HOLD); run('INSERT INTO sales(id,token,work,name,email,phone,months,delivery,address,total,until,date) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, w.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), months, post ? 'deliver' : 'collect', address, w.price + (post ? DELIVERY : 0), until, today()); run("UPDATE works SET state='held' WHERE id=?", w.id); notify(mail, `${w.title} is held for you`, `Until ${until}. /?sale=${token}`); emit('work.reserved', { title: w.title }); return { token } })
  const visit = (b) => tx(() => { const e = events().find((x) => x.id === b.event); must(e, 'No such date', 404); const people = int(b.people, 'People', 1, 6); must(people <= e.left, 'Not enough places', 409); const mail = email(b.email); must(!get('SELECT 1 FROM visits WHERE event=? AND email=?', e.id, mail), 'You are already on the list', 409); run('INSERT INTO visits VALUES(?,?,?,?)', e.id, str(b.name, 'Your name', 80), mail, people); notify(mail, e.title, `${e.date}. See you there.`); return { ok: true } })
  const move = (sid, b, user) => tx(() => {
    const s = get('SELECT * FROM sales WHERE id=?', sid)
    must(s && ['held', 'paying', 'paid'].includes(s.state), 'Not an open sale', 409)
    if (b.what === 'payment') { must(s.paid < s.total, 'Paid in full', 409); const amount = int(b.amount, 'Amount', 1, s.total - s.paid); const least = Math.min(s.total - s.paid, Math.ceil(s.total / s.months)); must(amount >= least, `An instalment is at least ${least} pence`); const paid = s.paid + amount; run('UPDATE sales SET paid=?, state=? WHERE id=?', paid, paid === s.total ? 'paid' : 'paying', s.id); run('UPDATE works SET state=? WHERE id=?', paid === s.total ? 'sold' : 'held', s.work) }
    else if (b.what === 'sent') { must(s.state === 'paid', 'Pieces leave when paid for', 409); run("UPDATE sales SET state='done', sent=? WHERE id=?", today(), s.id); notify(s.email, s.delivery === 'deliver' ? 'On its way' : 'Collected', 'Thank you.') }
    else { must(b.what === 'release', 'Unknown action'); must(s.paid === 0, 'Money has been taken: refund first', 409); run("UPDATE sales SET state='lapsed' WHERE id=?", s.id); run("UPDATE works SET state='wall' WHERE id=?", s.work) }
    audit(user.name, `${b.what} ${s.name}`)
  })
  // What each maker is owed: their share of sold work not yet settled.
  const owed = () => all("SELECT m.id, m.name, m.share, COUNT(w.id) pieces, COALESCE(SUM(w.price*m.share/100),0) due FROM makers m LEFT JOIN works w ON w.maker=m.id AND w.state='sold' AND w.settled IS NULL GROUP BY m.id ORDER BY m.name")
  const sale = (token) => { const s = get('SELECT * FROM sales WHERE token=?', token); must(s, 'Not found', 404); const w = get('SELECT w.title, w.size, w.medium, w.hue, m.name maker FROM works w JOIN makers m ON m.id=w.maker WHERE w.id=?', s.work); return { gallery: setting('gallery'), phone: setting('phone'), currency: setting('currency'), name: s.name, work: w, total: s.total, paid: s.paid, months: s.months, instalment: Math.ceil(s.total / s.months), delivery: s.delivery, address: s.address, state: s.state, until: s.until, sent: s.sent } }

  route('GET', '/api/public/gallery', 'anyone', () => { lapse(); return { gallery: setting('gallery'), phone: setting('phone'), currency: setting('currency'), media: MEDIA, delivery: DELIVERY, spreadFrom: SPREAD_FROM, works: works(), events: events() } })
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 20); return reserve(body) })
  route('POST', '/api/public/visit', 'anyone', ({ body, req }) => { limit('e:' + req.socket.remoteAddress, 20); return visit(body) })
  route('GET', '/api/public/sale/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); lapse(); return sale(params.token) })
  route('GET', '/api/office', 'staff', () => { lapse(); return { currency: setting('currency'), media: MEDIA, today: today(), makers: owed(), works: works(), sales: all("SELECT s.id, s.name, s.email, s.phone, s.total, s.paid, s.months, s.delivery, s.address, s.state, s.until, w.title FROM sales s JOIN works w ON w.id=s.work WHERE s.state IN ('held','paying','paid') ORDER BY s.date"), events: events().map((e) => ({ ...e, guests: all('SELECT name, people FROM visits WHERE event=?', e.id) })) } })
  route('POST', '/api/makers', 'owner', ({ body, user }) => { const name = str(body.name, 'Maker', 80); must(!get('SELECT 1 FROM makers WHERE name=?', name), 'Already listed', 409); run('INSERT INTO makers VALUES(?,?,?)', id(), name, int(body.share, 'Maker share', 1, 100)); audit(user.name, `added maker ${name}`) })
  route('POST', '/api/works', 'staff', ({ body }) => { must(get('SELECT 1 FROM makers WHERE id=?', String(body.maker)), 'Choose the maker'); must(MEDIA.includes(body.medium), 'Painting, ceramic or print'); run('INSERT INTO works(id,maker,title,medium,price,size,hue,at) VALUES(?,?,?,?,?,?,?,?)', id(), body.maker, str(body.title, 'Title', 100), body.medium, int(body.price, 'Price', 0, 1e8), str(body.size, 'Size', 60), int(body.hue ?? 200, 'Colour', 0, 359), now().getTime()) })
  route('POST', '/api/events', 'staff', ({ body }) => { const date = day(body.date); must(date >= today(), 'Not in the past'); run('INSERT INTO events_ VALUES(?,?,?,?)', id(), str(body.title, 'Title', 100), date, int(body.places, 'Places', 1, 200)) })
  route('POST', '/api/sales/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/makers/:id/settle', 'owner', ({ params, user }) => { const n = run("UPDATE works SET settled=? WHERE maker=? AND state='sold' AND settled IS NULL", today(), params.id).changes; must(n, 'Nothing to settle', 409); audit(user.name, `settled ${n} pieces`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'works_for_sale', description: 'Pieces on the wall with price in pence', inputSchema: object({ medium: { type: 'string', enum: MEDIA } }), run: (a) => { lapse(); return works().filter((w) => w.state === 'wall' && (!a.medium || w.medium === a.medium)).map(({ title, maker, medium, price, size }) => ({ title, maker, medium, price, size })) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Driftwood Gallery is running: http://localhost:${await build().listen()}`)
