// Gymkit Outlet: refurbished weights. Each item is logged in, tested against a
// checklist, listed only if it passes, reserved for a short time, sold with a
// warranty, and claims are tracked against the serial.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, serial TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, kg REAL NOT NULL, grade TEXT, price INTEGER, cost INTEGER NOT NULL, source TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'to test', checks TEXT, tested_by TEXT, tested TEXT, hold_name TEXT, hold_email TEXT, hold_until TEXT, sold TEXT, buyer TEXT, buyer_email TEXT, token TEXT UNIQUE, added TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS claims(id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id), what TEXT NOT NULL, opened TEXT NOT NULL, outcome TEXT, closed TEXT);
`
export const CHECKS = { weights: ['No cracks or deep rust', 'Within 2% of marked weight', 'Grip and knurl sound', 'Collars lock'], machines: ['Frame welds sound', 'Cables and pulleys run freely', 'Bolts tight', 'Upholstery intact'], racks: ['Uprights straight', 'Pins and hooks seat', 'Welds sound', 'All fixings present'] }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gymkit-outlet', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3119), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Gymkit Outlet', currency: 'USD', holdDays: '2', warrantyDays: '90' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'holdDays', 'warrantyDays'] })
  const today = () => isoDay(now())
  const lapse = () => run("UPDATE items SET state='listed', hold_name=NULL, hold_email=NULL, hold_until=NULL WHERE state='reserved' AND hold_until<?", today())
  const item = (i) => { lapse(); const x = get('SELECT * FROM items WHERE id=?', String(i)); must(x, 'Item not found', 404); return x }

  const intake = (b, user) => tx(() => { must(CHECKS[b.category], 'Weights, machines or racks'); const serial = 'GK' + String(get('SELECT COUNT(*) n FROM items').n + 5001); const kg = Number(b.kg); must(kg > 0 && kg < 2000, 'Weight in kg'); run('INSERT INTO items(id,serial,name,category,kg,cost,source,added) VALUES(?,?,?,?,?,?,?,?)', id(), serial, str(b.name, 'What is it', 100), b.category, kg, int(b.cost, 'Paid', 0, 1e8), str(b.source, 'From', 100), today()); audit(user.name, `took in ${serial}`); return { serial } })
  // Every check must pass to list; a failure sends it to repair with a note.
  const check = (iid, b, user) => tx(() => { const x = item(iid); must(['to test', 'repair'].includes(x.state), 'Not waiting for a test', 409); const passed = Array.isArray(b.passed) ? b.passed : []; const failed = CHECKS[x.category].filter((c) => !passed.includes(c)); if (failed.length) { run("UPDATE items SET state='repair', note=?, tested_by=?, tested=? WHERE id=?", `Failed: ${failed.join(', ')}. ${text(b.note, 200)}`, user.name, today(), x.id); audit(user.name, `${x.serial} failed test`); return { state: 'repair', failed } } must(['A', 'B', 'C'].includes(b.grade), 'Grade A, B or C'); run("UPDATE items SET state='listed', grade=?, price=?, note=?, checks=?, tested_by=?, tested=? WHERE id=?", b.grade, int(b.price, 'Price', 1, 1e8), text(b.note, 200), JSON.stringify(CHECKS[x.category]), user.name, today(), x.id); audit(user.name, `listed ${x.serial}`); emit('item.listed', { serial: x.serial, name: x.name }); return { state: 'listed', failed } })
  const reserve = (b) => tx(() => { const x = item(b.item); must(x.state === 'listed', 'No longer available', 409); const to = email(b.email); must(get("SELECT COUNT(*) n FROM items WHERE state='reserved' AND hold_email=?", to).n < 6, 'Six items at once is the limit', 409); const until = addDays(today(), Number(setting('holdDays'))); run("UPDATE items SET state='reserved', hold_name=?, hold_email=?, hold_until=? WHERE id=?", str(b.name, 'Name', 60), to, until, x.id); notify(to, `Reserved: ${x.name}`, `${x.serial}, until ${until}.`); return { serial: x.serial, until } })
  const sell = (iid, b, user) => tx(() => { const x = item(iid); must(['listed', 'reserved'].includes(x.state), 'Not for sale', 409); const buyer = str(b.name ?? x.hold_name, 'Buyer', 60), mail = email(b.email ?? x.hold_email), token = id() + id(); run("UPDATE items SET state='sold', sold=?, price=?, buyer=?, buyer_email=?, token=?, hold_name=NULL, hold_email=NULL, hold_until=NULL WHERE id=?", today(), b.price === undefined ? x.price : int(b.price, 'Sold for', 0, 1e8), buyer, mail, token, x.id); notify(mail, `Warranty for ${x.serial}`, `/?warranty=${token}`); audit(user.name, `sold ${x.serial}`); return { token } })
  const covered = (x) => x.state === 'sold' && addDays(x.sold, Number(setting('warrantyDays'))) >= today()
  const claim = (x, what) => { must(covered(x), 'The warranty has ended', 409); must(!get('SELECT 1 FROM claims WHERE item=? AND closed IS NULL', x.id), 'A claim is already open', 409); run('INSERT INTO claims(id,item,what,opened) VALUES(?,?,?,?)', id(), x.id, str(what, 'What is wrong', 500), today()); emit('claim.opened', { serial: x.serial }) }
  const closeClaim = (cid, b, user) => { const c = get('SELECT * FROM claims WHERE id=? AND closed IS NULL', String(cid)); must(c, 'Claim not found', 404); must(['repaired', 'replaced', 'refunded', 'not covered'].includes(b.outcome), 'Choose the outcome'); run('UPDATE claims SET outcome=?, closed=? WHERE id=?', b.outcome, today(), c.id); const x = get('SELECT * FROM items WHERE id=?', c.item); if (b.outcome === 'refunded') run("UPDATE items SET state='repair', note='Returned under warranty' WHERE id=?", x.id); notify(x.buyer_email, `Claim on ${x.serial}: ${b.outcome}`, ''); audit(user.name, `claim ${b.outcome} ${x.serial}`) }
  const listed = () => { lapse(); return all("SELECT id, serial, name, category, kg, grade, price, note, state, tested FROM items WHERE state IN ('listed','reserved') ORDER BY category, name, kg") }
  const money_ = () => { const from = addDays(today(), -30); return { ...get('SELECT COUNT(*) sold, COALESCE(SUM(price),0) takings, COALESCE(SUM(price-cost),0) margin FROM items WHERE sold>=?', from), stock: get("SELECT COALESCE(SUM(cost),0) n FROM items WHERE state<>'sold'").n, sources: all('SELECT source name, SUM(price-cost) value FROM items WHERE sold>=? GROUP BY source ORDER BY value DESC', from) } }

  route('GET', '/api/floor', 'staff', () => { lapse(); return { today: today(), currency: setting('currency'), checks: CHECKS, items: all("SELECT id, serial, name, category, kg, grade, price, state, note, hold_name, hold_email, hold_until, tested_by FROM items WHERE state<>'sold' ORDER BY serial DESC"), sold: all('SELECT serial, name, sold, price, buyer, token FROM items WHERE sold IS NOT NULL ORDER BY sold DESC, serial DESC LIMIT 30'), claims: all('SELECT c.*, i.serial, i.name FROM claims c JOIN items i ON i.id=c.item ORDER BY c.closed IS NOT NULL, c.opened DESC LIMIT 40') } })
  route('GET', '/api/money', 'owner', () => money_())
  route('POST', '/api/items', 'staff', ({ body, user }) => intake(body, user))
  route('POST', '/api/items/:id/test', 'staff', ({ params, body, user }) => check(params.id, body, user))
  route('POST', '/api/items/:id/sell', 'staff', ({ params, body, user }) => sell(params.id, body, user))
  route('POST', '/api/items/:id/release', 'staff', ({ params }) => { const x = item(params.id); must(x.state === 'reserved', 'Not reserved', 409); run("UPDATE items SET state='listed', hold_name=NULL, hold_email=NULL, hold_until=NULL WHERE id=?", x.id) })
  route('POST', '/api/claims/:id', 'owner', ({ params, body, user }) => closeClaim(params.id, body, user))

  route('GET', '/api/public/stock', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), holdDays: Number(setting('holdDays')), warrantyDays: Number(setting('warrantyDays')), items: listed() }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('res:' + req.socket.remoteAddress, 15); return reserve(body) })
  const byToken = (t) => { const x = get('SELECT * FROM items WHERE token=?', t); must(x, 'Not found', 404); return x }
  const warranty = (x) => ({ shop: setting('shop'), serial: x.serial, name: x.name, grade: x.grade, sold: x.sold, until: addDays(x.sold, Number(setting('warrantyDays'))), covered: covered(x), checks: JSON.parse(x.checks ?? '[]'), tested: x.tested, claims: all('SELECT what, opened, outcome FROM claims WHERE item=? ORDER BY opened DESC', x.id) })
  route('GET', '/api/public/warranty/:token', 'anyone', ({ params }) => warranty(byToken(params.token)))
  route('POST', '/api/public/warranty/:token', 'anyone', ({ params, body, req }) => { limit('claim:' + req.socket.remoteAddress, 6); claim(byToken(params.token), body.what); return warranty(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'listed_stock', description: 'Tested items for sale or reserved', inputSchema: object({}), run: () => listed().map(({ id: _, ...x }) => x) },
    { name: 'workshop_queue', description: 'Items waiting for test or repair, and open claims', inputSchema: object({}), run: () => ({ items: all("SELECT serial, name, state, note FROM items WHERE state IN ('to test','repair') ORDER BY serial"), claims: all('SELECT i.serial, c.what, c.opened FROM claims c JOIN items i ON i.id=c.item WHERE c.closed IS NULL') }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gymkit Outlet is running: http://localhost:${await build().listen()}`)
