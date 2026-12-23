// Allotment Swap: surplus veg to neighbours. A plot holder offers what they have
// too much of, neighbours claim part of it from a link, the offer counts down and
// goes stale when the veg would, and collection is ticked off.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS growers(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, plot TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY, grower TEXT NOT NULL REFERENCES growers(id) ON DELETE CASCADE, what TEXT NOT NULL, qty INTEGER NOT NULL, unit TEXT NOT NULL, where_ TEXT NOT NULL, until TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS claims(id TEXT PRIMARY KEY, offer TEXT NOT NULL REFERENCES offers(id) ON DELETE CASCADE, grower TEXT NOT NULL REFERENCES growers(id) ON DELETE CASCADE, qty INTEGER NOT NULL, collected TEXT, UNIQUE(offer, grower));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'allotment-swap', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3296), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { site: 'Allotment Swap' }) })
  const { route, all, get, run, tx, audit, now, limit } = app
  const { setting } = common(app, { editable: ['site'] })
  const today = () => isoDay(now())
  const shape = (o) => { const claims = all('SELECT c.*, g.name, g.plot FROM claims c JOIN growers g ON g.id=c.grower WHERE c.offer=?', o.id); const left = o.qty - claims.reduce((t, c) => t + c.qty, 0); const stage = claims.length && claims.every((c) => c.collected) && !left ? 'collected' : !left ? 'claimed' : o.until < today() ? 'gone over' : 'offered'; return { ...o, left, stage, claims } }
  const offers = () => all('SELECT o.*, g.name, g.plot FROM offers o JOIN growers g ON g.id=o.grower ORDER BY o.created DESC').map(shape)
  const member = (token) => { const g = get('SELECT * FROM growers WHERE token=?', token); must(g, 'Not found', 404); return g }
  // Names and plots only; a neighbour sees claimants only on their own offers.
  const view = (g) => ({ site: setting('site'), today: today(), name: g.name, approved: !!g.approved, offers: !g.approved ? [] : offers().filter((o) => o.grower === g.id || o.claims.some((c) => c.grower === g.id) || (o.stage === 'offered')).map((o) => ({ id: o.id, what: o.what, qty: o.qty, unit: o.unit, where: o.where_, until: o.until, left: o.left, stage: o.stage, from: `${o.name}, plot ${o.plot}`, mine: o.grower === g.id, claimed: o.claims.find((c) => c.grower === g.id)?.qty ?? 0, collected: !!o.claims.find((c) => c.grower === g.id)?.collected, claims: o.grower === g.id ? o.claims.map((c) => ({ id: c.id, who: `${c.name}, plot ${c.plot}`, qty: c.qty, collected: !!c.collected })) : [] })) })
  const act = (g, b) => tx(() => {
    must(g.approved, 'Waiting for the secretary to approve you', 403)
    if (b.what === 'offer') { must(get('SELECT COUNT(*) n FROM offers WHERE grower=? AND until>=?', g.id, today()).n < 20, 'Too many open offers', 409); return run('INSERT INTO offers VALUES(?,?,?,?,?,?,?,?)', id(), g.id, str(b.veg, 'What', 60), int(b.qty, 'How many', 1, 999), text(b.unit, 20) || 'portions', str(b.where, 'Where to collect', 120), addDays(today(), int(b.days || 3, 'Good for how many days', 1, 30)), now().getTime()) && undefined }
    const o = offers().find((x) => x.id === b.offer); must(o, 'Offer not found', 404)
    if (b.what === 'claim') { must(o.grower !== g.id, 'That one is yours'); must(o.stage === 'offered', 'No longer on offer', 409); const qty = int(b.qty, 'How many', 1, 999); must(qty <= o.left, `Only ${o.left} left`, 409); run('INSERT INTO claims(id,offer,grower,qty) VALUES(?,?,?,?) ON CONFLICT(offer,grower) DO UPDATE SET qty=qty+excluded.qty, collected=NULL', id(), o.id, g.id, qty); return }
    if (b.what === 'unclaim') { must(run('DELETE FROM claims WHERE offer=? AND grower=? AND collected IS NULL', o.id, g.id).changes, 'Nothing to give back', 409); return }
    if (b.what === 'collected') { const c = o.claims.find((x) => x.id === b.claim); must(c && (o.grower === g.id || c.grower === g.id), 'Not found', 404); run('UPDATE claims SET collected=? WHERE id=?', today(), c.id); return }
    must(b.what === 'withdraw' && o.grower === g.id, 'Unknown action'); run('DELETE FROM offers WHERE id=?', o.id)
  })

  route('POST', '/api/public/join', 'anyone', ({ body, req }) => { limit('join:' + req.socket.remoteAddress, 10); const token = id() + id(); run('INSERT INTO growers(id,token,name,plot) VALUES(?,?,?,?)', id(), token, str(body.name, 'Your name', 40), str(body.plot, 'Plot number', 10)); return { token } })
  route('GET', '/api/public/me/:token', 'anyone', ({ params, req }) => { limit('me:' + req.socket.remoteAddress, 180); return view(member(params.token)) })
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('mw:' + req.socket.remoteAddress, 60); const g = member(params.token); act(g, body); return view(g) })
  route('GET', '/api/board', 'staff', () => { const list = offers(); return { today: today(), offers: list, growers: all('SELECT id, name, plot, approved FROM growers ORDER BY approved, name'), shared: all('SELECT o.what, o.unit, SUM(c.qty) n FROM claims c JOIN offers o ON o.id=c.offer WHERE c.collected IS NOT NULL GROUP BY o.what, o.unit ORDER BY n DESC LIMIT 10') } })
  route('POST', '/api/growers/:id', 'owner', ({ params, body, user }) => { if (body.remove) must(run('DELETE FROM growers WHERE id=?', params.id).changes, 'Not found', 404); else must(run('UPDATE growers SET approved=1 WHERE id=?', params.id).changes, 'Not found', 404); audit(user.name, body.remove ? 'removed a grower' : 'approved a grower') })
  route('DELETE', '/api/offers/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM offers WHERE id=?', params.id).changes, 'Not found', 404); audit(user.name, 'took down an offer') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'surplus_on_offer', description: 'Vegetables still on offer across the site and when they need collecting by', inputSchema: object({}), run: () => offers().filter((o) => o.stage === 'offered').map((o) => ({ what: o.what, left: o.left, unit: o.unit, collect_by: o.until, where: o.where_, plot: o.plot })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Allotment Swap is running: http://localhost:${await build().listen()}`)
