// Lowtide Seafood Shack: eat it on the wall. A board of what the boats brought
// in with portions that sell out, preorders by pickup time with a limit per
// quarter hour, a ticket number, and a hatch screen that moves orders along.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS dishes(name TEXT PRIMARY KEY, kind TEXT NOT NULL, price INTEGER NOT NULL, allergens TEXT NOT NULL, boat TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS board(date TEXT NOT NULL, dish TEXT NOT NULL REFERENCES dishes(name), portions INTEGER NOT NULL, PRIMARY KEY(date, dish));
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, number INTEGER NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued', UNIQUE(date, number));
CREATE TABLE IF NOT EXISTS bites(ticket TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, dish TEXT NOT NULL, qty INTEGER NOT NULL);
`
const DISHES = [['Crab roll', 'Shellfish', 950, 'crustaceans, gluten, egg', 'Kittiwake'], ['Fish bap', 'Fish', 750, 'fish, gluten', 'Provider'], ['Dressed crab', 'Shellfish', 1100, 'crustaceans', 'Kittiwake'], ['Oyster six', 'Shellfish', 1200, 'molluscs', ''], ['Chowder cup', 'Fish', 650, 'fish, milk, celery', 'Provider'], ['Prawn pint', 'Shellfish', 900, 'crustaceans', ''], ['Chips', 'Sides', 400, 'none', ''], ['Samphire butter', 'Sides', 350, 'milk', '']]
const OPEN = 12 * 60, CLOSE = 19 * 60, PER_QUARTER = 8
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'lowtide-seafood-shack', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3385), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { shack: 'Lowtide Seafood Shack', currency: 'GBP', phone: '01234 000000', open: 'yes' }); if (!get('SELECT 1 FROM dishes LIMIT 1')) for (const d of DISHES) run('INSERT INTO dishes VALUES(?,?,?,?,?)', ...d) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shack', 'currency', 'phone', 'open'] })
  const today = () => isoDay(now())
  const minutes = () => now().getHours() * 60 + now().getMinutes()
  const sold = (date, dish) => get("SELECT COALESCE(SUM(b.qty),0) n FROM bites b JOIN tickets t ON t.id=b.ticket WHERE t.date=? AND b.dish=? AND t.state<>'cancelled'", date, dish).n
  const menu = () => all('SELECT d.*, COALESCE(b.portions,0) portions FROM dishes d LEFT JOIN board b ON b.dish=d.name AND b.date=? ORDER BY d.kind, d.price', today()).map((d) => ({ ...d, left: Math.max(0, d.portions - sold(today(), d.name)) }))
  const slots = () => { if (setting('open') !== 'yes') return []; const out = []; for (let t = Math.max(OPEN, Math.ceil((minutes() + 20) / 15) * 15); t <= CLOSE; t += 15) if (get("SELECT COUNT(*) n FROM tickets WHERE date=? AND slot=? AND state<>'cancelled'", today(), clock(t)).n < PER_QUARTER) out.push(clock(t)); return out }
  const order = (b) => tx(() => {
    must(setting('open') === 'yes', 'The hatch is shut today', 409); must(slots().includes(b.slot), 'That time is full or gone', 409)
    const stock = menu(); const want = Object.entries(b.items ?? {}).map(([n, q]) => [n, int(q || 0, n, 0, 12)]).filter(([, q]) => q)
    must(want.length, 'Choose something'); let total = 0
    for (const [name, qty] of want) { const d = stock.find((x) => x.name === name); must(d, 'Not on the board', 404); must(qty <= d.left, d.left ? `Only ${d.left} ${name} left` : `${name} has sold out`, 409); total += qty * d.price }
    const number = get('SELECT COALESCE(MAX(number),0)+1 n FROM tickets WHERE date=?', today()).n, tid = id(), token = id() + id()
    run('INSERT INTO tickets(id,token,number,date,slot,name,phone,total) VALUES(?,?,?,?,?,?,?,?)', tid, token, number, today(), b.slot, str(b.name, 'Your name', 80), str(b.phone, 'Phone', 30), total)
    for (const [name, qty] of want) run('INSERT INTO bites VALUES(?,?,?)', tid, name, qty)
    emit('order.placed', { number, slot: b.slot }); return { token, number }
  })
  const bites = (t) => all('SELECT dish, qty FROM bites WHERE ticket=?', t.id)
  const own = (token) => { const t = get('SELECT * FROM tickets WHERE token=?', token); must(t, 'Not found', 404); return t }
  const ahead = (t) => get("SELECT COUNT(*) n FROM tickets WHERE date=? AND state IN ('queued','cooking') AND (slot<? OR (slot=? AND number<?))", t.date, t.slot, t.slot, t.number).n
  const theirs = (t) => ({ shack: setting('shack'), phone: setting('phone'), currency: setting('currency'), number: t.number, date: t.date, slot: t.slot, total: t.total, state: t.state, items: bites(t), ahead: ['queued', 'cooking'].includes(t.state) ? ahead(t) : 0, canCancel: t.state === 'queued' && t.date === today() })

  route('GET', '/api/public/board', 'anyone', () => ({ shack: setting('shack'), phone: setting('phone'), currency: setting('currency'), open: setting('open') === 'yes', dishes: menu().map(({ portions, ...d }) => d), slots: slots() }))
  route('POST', '/api/public/orders', 'anyone', ({ body, req }) => { limit('o:' + req.socket.remoteAddress, 20); return order(body) })
  route('GET', '/api/public/ticket/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 120); return theirs(own(params.token)) })
  route('POST', '/api/public/ticket/:token/cancel', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const t = own(params.token); must(theirs(t).canCancel, 'Already cooking', 409); run("UPDATE tickets SET state='cancelled' WHERE id=?", t.id) }); return theirs(own(params.token)) })
  route('GET', '/api/hatch', 'staff', () => ({ today: today(), currency: setting('currency'), open: setting('open') === 'yes', dishes: menu(), tickets: all("SELECT * FROM tickets WHERE date=? AND state<>'cancelled' ORDER BY state='collected', slot, number", today()).map(({ token, ...t }) => ({ ...t, items: bites(t) })), taken: get("SELECT COALESCE(SUM(total),0) n FROM tickets WHERE date=? AND state='collected'", today()).n }))
  route('POST', '/api/board', 'staff', ({ body, user }) => { const d = get('SELECT * FROM dishes WHERE name=?', String(body.dish)); must(d, 'Unknown dish', 404); const portions = int(body.portions, 'Portions', 0, 500); run('INSERT INTO board VALUES(?,?,?) ON CONFLICT(date,dish) DO UPDATE SET portions=excluded.portions', today(), d.name, portions); if (body.boat !== undefined) run('UPDATE dishes SET boat=? WHERE name=?', text(body.boat, 40), d.name); audit(user.name, `board ${d.name} ${portions}`) })
  route('POST', '/api/open', 'staff', ({ body }) => { run("UPDATE settings SET value=? WHERE key='open'", body.open ? 'yes' : 'no') })
  route('POST', '/api/tickets/:id', 'staff', ({ params, body }) => tx(() => { const t = get('SELECT * FROM tickets WHERE id=?', params.id); must(t, 'Not found', 404); const from = { cooking: ['queued'], ready: ['cooking'], collected: ['ready'], cancelled: ['queued', 'cooking', 'ready'] }[body.state]; must(from?.includes(t.state), 'Not at that stage', 409); run('UPDATE tickets SET state=? WHERE id=?', body.state, t.id) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'todays_catch', description: 'What is on the board today, portions left and allergens', inputSchema: object({}), run: () => menu().filter((d) => d.left).map((d) => ({ dish: d.name, pence: d.price, left: d.left, allergens: d.allergens, boat: d.boat })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Lowtide Seafood Shack is running: http://localhost:${await build().listen()}`)
