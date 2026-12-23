// Declutter Sale: list it in thirty seconds. A photo, a name and a price make a
// listing on your own stall page; buyers make offers there, you accept one and
// the rest are told, and the money made adds up.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS listings(id TEXT PRIMARY KEY, title TEXT NOT NULL, price INTEGER NOT NULL, lowest INTEGER NOT NULL, about TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'listed', sold_for INTEGER, sold TEXT, made TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY, listing TEXT NOT NULL REFERENCES listings(id), name TEXT NOT NULL, email TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
`
const picture = (v) => { const s = String(v ?? ''); if (!s) return ''; must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 700_000, 'A JPEG, PNG or WebP photo under 500 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'declutter-sale', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 800_000, port: options.port ?? Number(process.env.PORT || 3247), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { stall: 'My clear-out', collect: 'Collect from the porch, cash or transfer.', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['stall', 'collect', 'currency'] })
  const today = () => isoDay(now())
  const one = (lid) => { const l = get('SELECT * FROM listings WHERE id=? AND gone=0', String(lid)); must(l, 'Listing not found', 404); return l }
  const view = (l) => { const offers = all('SELECT * FROM offers WHERE listing=? ORDER BY amount DESC, at', l.id); return { ...l, offers, stage: l.state === 'sold' ? 'sold' : offers.some((o) => !o.answer) ? 'offer in' : 'listed' } }
  const listings = () => all('SELECT * FROM listings WHERE gone=0 ORDER BY rowid DESC').map(view)
  const made = () => get("SELECT COALESCE(SUM(sold_for),0) n, COUNT(*) c FROM listings WHERE state='sold'")
  const add = (b) => { const price = int(b.price, 'Price', 0, 1e8); const lowest = b.lowest ? int(b.lowest, 'Lowest you would take', 0, price) : 0; run('INSERT INTO listings(id,title,price,lowest,about,photo,made) VALUES(?,?,?,?,?,?,?)', id(), str(b.title, 'What is it', 80), price, lowest, text(b.about, 300), picture(b.photo), today()) }
  const sold = (l, amount) => run("UPDATE listings SET state='sold', sold_for=?, sold=? WHERE id=?", amount, today(), l.id)
  // Accepting one offer declines every other open one, and all are told.
  const answer = (oid, b, user) => tx(() => { const o = get('SELECT * FROM offers WHERE id=?', String(oid)); must(o, 'Offer not found', 404); const l = one(o.listing); must(l.state !== 'sold', 'Already sold', 409); must(!o.answer, 'Already answered', 409); if (b.accept) { sold(l, o.amount); run("UPDATE offers SET answer='accepted' WHERE id=?", o.id); notify(o.email, `Yours: ${l.title}`, setting('collect')); for (const other of all("SELECT * FROM offers WHERE listing=? AND answer=''", l.id)) { run("UPDATE offers SET answer='declined' WHERE id=?", other.id); notify(other.email, `Gone: ${l.title}`, 'It went to another buyer. Thanks for the offer.') } emit('item.sold', { title: l.title }) } else { run("UPDATE offers SET answer='declined' WHERE id=?", o.id); notify(o.email, `About ${l.title}`, 'Thanks, but not at that price.') } audit(user.name, `${b.accept ? 'accepted' : 'declined'} an offer on ${l.title}`) })

  route('GET', '/api/sale', 'staff', () => ({ stall: setting('stall'), currency: setting('currency'), listings: listings(), made: made() }))
  route('POST', '/api/listings', 'staff', ({ body }) => add(body))
  route('POST', '/api/listings/:id/price', 'staff', ({ params, body }) => { const l = one(params.id); must(l.state !== 'sold', 'Already sold', 409); const price = int(body.price, 'Price', 0, 1e8); run('UPDATE listings SET price=?, lowest=MIN(lowest,?) WHERE id=?', price, price, l.id) })
  route('POST', '/api/listings/:id/sold', 'staff', ({ params, body }) => tx(() => { const l = one(params.id); must(l.state !== 'sold', 'Already sold', 409); sold(l, int(body.amount, 'Amount', 0, 1e8)); run("UPDATE offers SET answer='declined' WHERE listing=? AND answer=''", l.id) }))
  route('POST', '/api/offers/:id', 'staff', ({ params, body, user }) => answer(params.id, body, user))
  route('DELETE', '/api/listings/:id', 'staff', ({ params, user }) => { const l = one(params.id); run('UPDATE listings SET gone=1 WHERE id=?', l.id); audit(user.name, `took down ${l.title}`) })

  // The stall page buyers see: no offers, names or lowest prices.
  route('GET', '/api/public/stall', 'anyone', ({ req }) => { limit('stall:' + req.socket.remoteAddress, 120); return { stall: setting('stall'), collect: setting('collect'), currency: setting('currency'), listings: listings().slice(0, 100).map(({ id: lid, title, price, about, photo, state }) => ({ id: lid, title, price, about, photo, sold: state === 'sold' })) } })
  route('POST', '/api/public/stall/:id/offer', 'anyone', ({ params, body, req }) => { limit('offer:' + req.socket.remoteAddress, 10); const l = one(params.id); must(l.state !== 'sold', 'Already sold', 409); const amount = int(body.amount, 'Offer', 1, 1e8); const who = email(body.email); must(!get("SELECT 1 FROM offers WHERE listing=? AND email=? AND answer=''", l.id, who), 'You already have an offer in', 409); const low = l.lowest && amount < l.lowest; run('INSERT INTO offers VALUES(?,?,?,?,?,?,?,?)', id(), l.id, str(body.name, 'Name', 60), who, amount, text(body.note, 200), low ? 'declined' : '', now().getTime()); return { message: low ? 'That is below what the seller will take.' : 'Offer sent. You will hear by email.' } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'offers_waiting', description: 'Listings with offers not yet answered', inputSchema: object({}), run: () => listings().filter((l) => l.stage === 'offer in').map((l) => ({ title: l.title, asking: l.price / 100, offers: l.offers.filter((o) => !o.answer).map((o) => o.amount / 100) })) },
    { name: 'sale_total', description: 'Money made and items sold', inputSchema: object({}), run: () => ({ total: made().n / 100, sold: made().c, listed: listings().filter((l) => l.state !== 'sold').length }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Declutter Sale is running: http://localhost:${await build().listen()}`)
