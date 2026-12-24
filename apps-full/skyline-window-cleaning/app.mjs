// Skyline Window Cleaning: glass you stop noticing. A fixed price from the
// property, a regular round by area, a message the day before, payment only after
// the job is done, and rain days that move the whole day along.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS customers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, postcode TEXT NOT NULL, property TEXT NOT NULL, look TEXT NOT NULL, weeks INTEGER NOT NULL DEFAULT 4, price INTEGER, due TEXT, state TEXT NOT NULL DEFAULT 'asked', access TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, date TEXT NOT NULL, result TEXT NOT NULL, price INTEGER NOT NULL, note TEXT NOT NULL, paid TEXT);
`
export const PROPERTIES = { 'Terraced house': 1400, 'Semi detached': 1800, 'Detached': 2600, 'Conservatory roof': 4500, 'Shopfront weekly': 1200, 'Office block': 12000, 'Gutter clear': 6000, 'Solar panel rinse': 5500 }
const EVERY = [1, 4, 8, 12]
export const area = (postcode) => postcode.toUpperCase().replace(/\s+/g, '').slice(0, -3) || postcode.toUpperCase()
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'skyline-window-cleaning', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3361), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Skyline Window Cleaning', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const workday = (d) => { while ([0].includes(new Date(d + 'T12:00:00').getDay())) d = addDays(d, 1); return d }
  const customer = (cid) => { const c = get('SELECT * FROM customers WHERE id=?', String(cid)); must(c, 'Not found', 404); return c }
  const owing = (c) => get("SELECT COALESCE(SUM(price),0) n FROM visits WHERE customer=? AND result='done' AND paid IS NULL", c.id).n
  // A new customer goes on the first day already planned for their area.
  const areaDay = (postcode) => all("SELECT due, postcode FROM customers WHERE state='round' AND due>? ORDER BY due", today()).find((c) => area(c.postcode) === area(postcode))?.due ?? workday(addDays(today(), 2))
  const ask = (b) => tx(() => { must(Object.hasOwn(PROPERTIES, b.property), 'What are we cleaning?'); const weeks = int(b.weeks || 4, 'How often', 1, 12); must(EVERY.includes(weeks), 'Weekly, or every 4, 8 or 12 weeks'); const token = id() + id(), mail = email(b.email), postcode = str(b.postcode, 'Postcode', 10); must(postcode.replace(/\s+/g, '').length >= 5, 'Full postcode please'); run('INSERT INTO customers(id,token,name,email,phone,address,postcode,property,look,weeks,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), postcode.toUpperCase(), b.property, str(b.look, 'Describe the windows', 600), weeks, now().getTime()); notify(mail, 'We will price it', `Your page: /?round=${token}`); emit('round.asked', { area: area(postcode) }); return { token, guide: PROPERTIES[b.property] } })
  const move = (cid, b, user) => tx(() => {
    const c = customer(cid)
    must(c.state !== 'left', 'They have left the round', 409)
    if (b.what === 'price') { must(c.state !== 'round' || b.price, 'Price needed'); const price = int(b.price, 'Price', 100, 1e7); if (c.state === 'asked') { run("UPDATE customers SET price=?, state='priced' WHERE id=?", price, c.id); notify(c.email, 'Your fixed price', 'Say yes on your page.') } else { run('UPDATE customers SET price=? WHERE id=?', price, c.id); notify(c.email, 'A change of price', 'From your next clean.') } }
    else if (b.what === 'clean') { must(c.state === 'round', 'Not on the round', 409); must(c.due <= today(), 'Not due yet', 409); const result = b.result === 'missed' ? 'missed' : 'done'; const note = result === 'missed' ? str(b.note, 'Why it was missed', 200) : text(b.note, 200); run('INSERT INTO visits(id,customer,date,result,price,note) VALUES(?,?,?,?,?,?)', id(), c.id, today(), result, c.price, note); run('UPDATE customers SET due=? WHERE id=?', workday(addDays(today(), result === 'done' ? c.weeks * 7 : 7)), c.id); notify(c.email, result === 'done' ? 'Windows done' : 'We could not clean today', result === 'done' ? 'Payment on your page.' : note) }
    else if (b.what === 'paid') { must(run("UPDATE visits SET paid=? WHERE customer=? AND result='done' AND paid IS NULL", today(), c.id).changes, 'Nothing owing', 409) }
    else { must(b.what === 'move', 'Unknown action'); must(c.state === 'round', 'Not on the round', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run('UPDATE customers SET due=? WHERE id=?', date, c.id) }
    audit(user.name, `${b.what} ${c.address}`)
  })
  const own = (token) => { const c = get('SELECT * FROM customers WHERE token=?', token); must(c, 'Not found', 404); return c }
  const theirs = (c) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), name: c.name, address: c.address, property: c.property, weeks: c.weeks, price: c.price, due: c.due, state: c.state, access: c.access, owing: owing(c), every: EVERY, visits: all('SELECT date, result, price, note, paid FROM visits WHERE customer=? ORDER BY rowid DESC LIMIT 8', c.id) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), properties: PROPERTIES, every: EVERY }))
  route('POST', '/api/public/customers', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/round/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/round/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const c = own(params.token); tx(() => {
    if (body.what === 'join') { must(c.state === 'priced', 'No price to accept', 409); run("UPDATE customers SET state='round', due=? WHERE id=?", areaDay(c.postcode), c.id); emit('round.joined', {}) }
    else if (body.what === 'leave') { must(c.state === 'round' || c.state === 'priced', 'Not on the round', 409); run("UPDATE customers SET state='left', due=NULL WHERE id=?", c.id) }
    else if (body.what === 'skip') { must(c.state === 'round' && c.due > today(), 'Too late to skip this one', 409); run('UPDATE customers SET due=? WHERE id=?', workday(addDays(c.due, c.weeks * 7)), c.id) }
    else if (body.what === 'often') { const weeks = int(body.weeks, 'How often', 1, 12); must(EVERY.includes(weeks), 'Weekly, or every 4, 8 or 12 weeks'); run('UPDATE customers SET weeks=? WHERE id=?', weeks, c.id) }
    else { must(body.what === 'access', 'Unknown action'); run('UPDATE customers SET access=? WHERE id=?', text(body.access, 300), c.id) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/van', 'staff', () => { const t = today(); const customers = all("SELECT * FROM customers WHERE state<>'left' ORDER BY due, postcode, address").map(({ token, ...c }) => ({ ...c, area: area(c.postcode), owing: owing(c) })); return { today: t, currency: setting('currency'), customers, round: customers.filter((c) => c.state === 'round' && c.due <= t).sort((a, b) => a.postcode.localeCompare(b.postcode)) } })
  route('POST', '/api/customers/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/van/remind', 'staff', () => tx(() => { const tomorrow = addDays(today(), 1); const list = all("SELECT * FROM customers WHERE state='round' AND due=?", tomorrow); for (const c of list) notify(c.email, 'We are round tomorrow', 'Please leave the side gate open.'); return { sent: list.length } }))
  route('POST', '/api/van/rain', 'staff', ({ user }) => tx(() => { const next = workday(addDays(today(), 1)); const list = all("SELECT * FROM customers WHERE state='round' AND due<=?", today()); for (const c of list) { run('UPDATE customers SET due=? WHERE id=?', next, c.id); notify(c.email, 'Rained off', `Now ${next}.`) } audit(user.name, `rain day, moved ${list.length}`); return { moved: list.length, to: next } }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'round_by_day', description: 'How many cleans are due each day, by postcode area', inputSchema: object({}), run: () => { const out = {}; for (const c of all("SELECT due, postcode FROM customers WHERE state='round' ORDER BY due")) { const k = `${c.due} ${area(c.postcode)}`; out[k] = (out[k] ?? 0) + 1 } return out } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Skyline Window Cleaning is running: http://localhost:${await build().listen()}`)
