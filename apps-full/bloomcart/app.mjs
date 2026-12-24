// Bloomcart: a florist's delivery desk. Stems held in stock make up each
// bouquet, orders booked to a delivery day and window with a card message,
// a make-up list, and the driver's run.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS stems(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bouquets(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, colour TEXT NOT NULL, season TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recipe(bouquet TEXT NOT NULL, stem TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY(bouquet, stem));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, bouquet TEXT NOT NULL REFERENCES bouquets(id), date TEXT NOT NULL, window TEXT NOT NULL, recipient TEXT NOT NULL, address TEXT NOT NULL, card TEXT NOT NULL, buyer TEXT NOT NULL, email TEXT NOT NULL, total INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'booked', note TEXT NOT NULL DEFAULT '');
`
export const WINDOWS = ['9am to 1pm', '1pm to 6pm']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'bloomcart', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3103), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run, all }) => {
      defaults(run, { shop: 'Bloomcart', currency: 'USD', sameDayUntil: '12', perWindow: '10', delivery: '800' })
      if (process.env.SAMPLE === 'off' || all('SELECT 1 FROM stems').length) return
      const stem = {}
      for (const [n, q] of [['Rose', 80], ['Ranunculus', 40], ['Eucalyptus', 120], ['Tulip', 60], ['Delphinium', 24], ['Peony', 0]]) { stem[n] = id(); run('INSERT INTO stems VALUES(?,?,?)', stem[n], n, q) }
      for (const [n, a, p, c, sea, rec] of [['Blush', 'Roses and ranunculus', 4800, '#e8809a', 'all year', { Rose: 8, Ranunculus: 5, Eucalyptus: 6 }], ['Field day', 'Loose tulips and green', 3600, '#e9a23b', 'spring', { Tulip: 12, Eucalyptus: 5 }], ['Blue hour', 'Delphinium and white rose', 5400, '#6d7fd1', 'summer', { Delphinium: 6, Rose: 5, Eucalyptus: 4 }], ['Peony armful', 'When they are here', 6500, '#c2457a', 'early summer', { Peony: 9, Eucalyptus: 4 }]]) { const bid = id(); run('INSERT INTO bouquets VALUES(?,?,?,?,?,?)', bid, n, a, p, c, sea); for (const [s, q] of Object.entries(rec)) run('INSERT INTO recipe VALUES(?,?,?)', bid, stem[s], q) }
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'sameDayUntil', 'perWindow', 'delivery'] })
  const today = () => isoDay(now())

  const bouquet = (b) => { const x = get('SELECT * FROM bouquets WHERE id=?', String(b)); must(x, 'Bouquet not found', 404); return x }
  const recipe = (bid) => all('SELECT s.id, s.name, s.stock, r.qty FROM recipe r JOIN stems s ON s.id=r.stem WHERE r.bouquet=?', bid)
  const canMake = (bid) => { const r = recipe(bid); return r.length ? Math.min(...r.map((x) => Math.floor(x.stock / x.qty))) : 0 }
  const catalogue = () => all('SELECT * FROM bouquets ORDER BY price').map((b) => { const n = canMake(b.id); return { ...b, canMake: n, stage: n === 0 ? 'seasonal' : n <= 3 ? 'limited' : 'available', stems: recipe(b.id).map((x) => `${x.qty} ${x.name}`) } })
  const taken = (date, window) => get("SELECT COUNT(*) n FROM orders WHERE date=? AND window=? AND state<>'cancelled'", date, window).n
  const days = () => { const out = []; for (let i = 0; out.length < 10; i++) { const date = addDays(today(), i); if (i === 0 && now().getHours() >= Number(setting('sameDayUntil'))) continue; out.push({ date, windows: WINDOWS.filter((w) => taken(date, w) < Number(setting('perWindow'))) }) } return out.filter((d) => d.windows.length) }

  const place = (b) => tx(() => {
    const f = bouquet(b.bouquet), date = day(b.date), window = String(b.window)
    must(days().some((d) => d.date === date && d.windows.includes(window)), 'That delivery time is not available', 409)
    const needs = recipe(f.id)
    must(canMake(f.id) > 0, `${f.name} cannot be made right now`, 409)
    for (const s of needs) run('UPDATE stems SET stock=stock-? WHERE id=?', s.qty, s.id)
    const oid = id(), token = id() + id(), ref = 'B' + String(get('SELECT COUNT(*) n FROM orders').n + 2001), to = email(b.email), total = f.price + Number(setting('delivery'))
    run('INSERT INTO orders(id,token,ref,bouquet,date,window,recipient,address,card,buyer,email,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', oid, token, ref, f.id, date, window, str(b.recipient, 'Who it is for', 80), str(b.address, 'Delivery address', 300), text(b.card, 240), str(b.buyer, 'Your name', 80), to, total)
    notify(to, `${ref}: ${f.name} on ${date}`, `/?order=${token}`); emit('order.placed', { ref, date, window })
    return { token, ref }
  })
  const NEXT = { booked: 'made', made: 'out', out: 'delivered', failed: 'out' }
  const move = (oid, b, user) => tx(() => { const o = get('SELECT * FROM orders WHERE id=?', String(oid)); must(o, 'Order not found', 404)
    if (b.action === 'cancel') { must(o.state === 'booked', 'Already made up', 409); for (const s of recipe(o.bouquet)) run('UPDATE stems SET stock=stock+? WHERE id=?', s.qty, s.id); run("UPDATE orders SET state='cancelled' WHERE id=?", o.id) }
    else if (b.action === 'failed') { must(o.state === 'out', 'Not out for delivery', 409); run("UPDATE orders SET state='failed', note=? WHERE id=?", str(b.note, 'What happened', 200), o.id); notify(o.email, `We could not deliver ${o.ref}`, String(b.note)) }
    else { must(b.action === 'next', 'Unknown action'); const next = NEXT[o.state]; must(next, `Already ${o.state}`, 409); must(next === 'made' || o.date <= today(), 'Not due yet', 409); run('UPDATE orders SET state=? WHERE id=?', next, o.id); if (next === 'delivered') notify(o.email, `${o.ref} has arrived`, `/?order=${o.token}`) }
    audit(user.name, `${b.action} ${o.ref}`) })
  const orders = () => all("SELECT o.*, b.name bouquet_name FROM orders o JOIN bouquets b ON b.id=o.bouquet WHERE o.state<>'cancelled' AND (o.date>=? OR o.state NOT IN ('delivered')) ORDER BY o.date, o.window, o.ref", today())

  route('GET', '/api/desk', 'staff', () => ({ today: today(), currency: setting('currency'), orders: orders().map(({ token, ...o }) => o), bouquets: catalogue(), stems: all('SELECT * FROM stems ORDER BY name') }))
  route('POST', '/api/orders/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/stems', 'staff', ({ body, user }) => { const name = str(body.name, 'Stem', 40), add = int(body.add, 'Stems', -10000, 10000); tx(() => { run('INSERT OR IGNORE INTO stems VALUES(?,?,0)', id(), name); const r = run('UPDATE stems SET stock=stock+? WHERE name=? AND stock+?>=0', add, name, add); must(r.changes, 'Stock cannot go below nothing', 409); audit(user.name, `${add} ${name}`) }) })
  route('POST', '/api/bouquets', 'owner', ({ body }) => tx(() => { const parts = String(body.stems ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const m = s.match(/^(\d+)\s+(.+)$/); must(m, 'Write stems like: 8 Rose, 5 Tulip'); const stem = get('SELECT id FROM stems WHERE name=? COLLATE NOCASE', m[2]); must(stem, `No stem called ${m[2]}`); return [stem.id, int(Number(m[1]), 'Count', 1, 200)] }); must(parts.length, 'Which stems go in it?'); const name = str(body.name, 'Name', 60); const colour = /^#[0-9a-f]{6}$/i.test(body.colour) ? body.colour : '#c2457a'; run('INSERT INTO bouquets VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET about=excluded.about, price=excluded.price, colour=excluded.colour, season=excluded.season', id(), name, str(body.about, 'Description', 120), int(body.price, 'Price', 0, 1e7), colour, str(body.season, 'Season', 30)); const bid = get('SELECT id FROM bouquets WHERE name=?', name).id; run('DELETE FROM recipe WHERE bouquet=?', bid); for (const [s, q] of parts) run('INSERT OR REPLACE INTO recipe VALUES(?,?,?)', bid, s, q) }))

  route('GET', '/api/public/shop', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), delivery: Number(setting('delivery')), days: days(), bouquets: catalogue().map(({ canMake, ...b }) => b) }))
  route('POST', '/api/public/order', 'anyone', ({ body, req }) => { limit('order:' + req.socket.remoteAddress, 15); return place(body) })
  route('GET', '/api/public/order/:token', 'anyone', ({ params }) => { const o = get('SELECT o.*, b.name bouquet_name FROM orders o JOIN bouquets b ON b.id=o.bouquet WHERE o.token=?', params.token); must(o, 'Order not found', 404); return { shop: setting('shop'), currency: setting('currency'), ref: o.ref, bouquet: o.bouquet_name, date: o.date, window: o.window, recipient: o.recipient, card: o.card, state: o.state, note: o.note, total: o.total } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'deliveries', description: 'Deliveries for a day (YYYY-MM-DD, default today)', inputSchema: object({ date: { type: 'string' } }), run: (a) => { const date = a.date ? day(a.date) : today(); return all("SELECT o.ref, o.window, o.state, o.recipient, o.address, b.name bouquet FROM orders o JOIN bouquets b ON b.id=o.bouquet WHERE o.date=? AND o.state<>'cancelled' ORDER BY o.window", date) } },
    { name: 'stem_stock', description: 'Stems in stock and which bouquets can still be made', inputSchema: object({}), run: () => ({ stems: all('SELECT name, stock FROM stems ORDER BY name'), bouquets: catalogue().map((b) => ({ name: b.name, canMake: b.canMake })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Bloomcart is running: http://localhost:${await build().listen()}`)
