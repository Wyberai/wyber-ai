// Vendorfile: suppliers. Documents that expire, side-by-side scoring of offers
// with agreed weights, and contracts with notice dates that cannot be missed.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS vendors(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', email TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'prospect', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE, kind TEXT NOT NULL, ref TEXT NOT NULL, expires TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS comparisons(id TEXT PRIMARY KEY, title TEXT NOT NULL, criteria TEXT NOT NULL, chosen TEXT, reason TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS offers(comparison TEXT NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE, vendor_id TEXT NOT NULL REFERENCES vendors(id), price INTEGER NOT NULL, PRIMARY KEY(comparison, vendor_id));
CREATE TABLE IF NOT EXISTS scores(comparison TEXT NOT NULL, vendor_id TEXT NOT NULL, criterion INTEGER NOT NULL, user_id TEXT NOT NULL, score INTEGER NOT NULL, PRIMARY KEY(comparison, vendor_id, criterion, user_id));
CREATE TABLE IF NOT EXISTS contracts(id TEXT PRIMARY KEY, vendor_id TEXT NOT NULL REFERENCES vendors(id), title TEXT NOT NULL, yearly INTEGER NOT NULL, ends TEXT NOT NULL, notice INTEGER NOT NULL, renews INTEGER NOT NULL DEFAULT 1, cancelled TEXT);
`
export const REQUIRED = ['Insurance', 'Tax certificate']

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'vendorfile', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3018), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => defaults(run, { company: 'Meridian Works', currency: 'USD' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['company', 'currency'] })
  const today = () => isoDay(now())

  const vendor = (vid) => { const v = get('SELECT * FROM vendors WHERE id=?', String(vid)); must(v, 'Supplier not found', 404); return v }
  const docs = (vid) => all('SELECT id, kind, ref, expires, checked FROM docs WHERE vendor_id=? ORDER BY expires DESC', vid)
  // A supplier is compliant when each required paper is checked and still in date.
  const compliance = (vid) => {
    const list = docs(vid)
    const missing = REQUIRED.filter((k) => !list.some((d) => d.kind === k && d.checked && d.expires >= today()))
    const soon = list.filter((d) => d.checked && d.expires >= today() && d.expires <= addDays(today(), 30)).map((d) => d.kind)
    return { ok: !missing.length, missing, soon }
  }
  const vendors = () => all('SELECT * FROM vendors ORDER BY name').map(({ token, ...v }) => ({ ...v, ...compliance(v.id) }))

  function approve(vid, status, user) {
    const v = vendor(vid)
    must(['prospect', 'approved', 'blocked'].includes(status), 'Unknown status')
    if (status === 'approved') { const c = compliance(v.id); must(c.ok, `Missing or out of date: ${c.missing.join(', ')}`, 409) }
    run('UPDATE vendors SET status=? WHERE id=?', status, v.id)
    audit(user.name, `${v.name}: ${status}`)
    emit('vendor.' + status, { name: v.name })
  }

  function compare(body) {
    const criteria = (Array.isArray(body.criteria) ? body.criteria : []).map((x) => ({ name: str(x.name, 'Criterion', 60), weight: int(x.weight, 'Weight', 1, 100) }))
    must(criteria.length >= 1 && criteria.length <= 8, 'Give between one and eight criteria')
    const offers = Array.isArray(body.offers) ? body.offers : []
    must(offers.length >= 2 && new Set(offers.map((o) => o.vendorId)).size === offers.length, 'Compare at least two different suppliers')
    const priceWeight = int(body.priceWeight ?? 40, 'Price weight', 0, 100)
    return tx(() => {
      const cid = id()
      // The weights are fixed here, before anyone scores.
      run('INSERT INTO comparisons(id,title,criteria,created) VALUES(?,?,?,?)', cid, str(body.title, 'Title', 160), JSON.stringify({ list: criteria, priceWeight }), now().getTime())
      for (const o of offers) { vendor(o.vendorId); run('INSERT INTO offers VALUES(?,?,?)', cid, o.vendorId, int(o.price, 'Price', 1, 1e11)) }
      return { id: cid }
    })
  }
  // Stored as {list, priceWeight}; handed around as an array carrying the price weight.
  // Price is scored by arithmetic (cheapest gets full marks), the rest by people.
  const comparisonOf = (cid) => { const c = get('SELECT * FROM comparisons WHERE id=?', String(cid)); must(c, 'Comparison not found', 404); const j = JSON.parse(c.criteria); return { ...c, criteria: Object.assign(j.list, { priceWeight: j.priceWeight }) } }
  function score(cid, body, user) {
    const c = comparisonOf(cid)
    must(!c.chosen, 'This comparison is decided', 409)
    must(!user.viaKey, 'Scores come from people', 403)
    must(get('SELECT 1 FROM offers WHERE comparison=? AND vendor_id=?', c.id, String(body.vendorId)), 'That supplier is not in this comparison')
    const i = int(body.criterion, 'Criterion', 0, c.criteria.length - 1)
    run('INSERT INTO scores VALUES(?,?,?,?,?) ON CONFLICT(comparison,vendor_id,criterion,user_id) DO UPDATE SET score=excluded.score', c.id, body.vendorId, i, user.id, int(body.score, 'Score', 1, 5))
  }
  function choose(cid, body, user) {
    const r = resultsOf(cid)
    must(!r.chosen, 'Already decided', 409)
    const pick = r.rows.find((x) => x.vendorId === body.vendorId)
    must(pick, 'Choose one of the suppliers compared')
    must(r.rows.every((x) => x.score != null), 'Score every supplier on every criterion first', 409)
    must(pick.compliant, `${pick.name} is missing required documents`, 409)
    // Going against the scores is allowed, but has to be explained.
    const reason = pick.score < r.rows[0].score ? str(body.reason, 'A reason for not taking the top score', 500) : text(body.reason, 500)
    run('UPDATE comparisons SET chosen=?, reason=? WHERE id=?', pick.vendorId, reason, r.id)
    audit(user.name, `${r.title}: chose ${pick.name}`)
    emit('comparison.decided', { title: r.title, supplier: pick.name })
  }
  const resultsOf = (cid) => {
    const c = comparisonOf(cid)
    const offers = all('SELECT o.vendor_id vendorId, o.price, v.name FROM offers o JOIN vendors v ON v.id=o.vendor_id WHERE o.comparison=?', c.id)
    const low = Math.min(...offers.map((o) => o.price))
    const total = c.criteria.reduce((s, x) => s + x.weight, 0) + c.criteria.priceWeight
    const rows = offers.map((o) => {
      const marks = c.criteria.map((x, i) => get('SELECT AVG(score) a, COUNT(*) n FROM scores WHERE comparison=? AND vendor_id=? AND criterion=?', c.id, o.vendorId, i))
      const complete = marks.every((m) => m.n > 0)
      const priceMark = low / o.price * 5
      const s = complete ? Math.round((priceMark * c.criteria.priceWeight + marks.reduce((n, m, i) => n + m.a * c.criteria[i].weight, 0)) / total * 20) : null
      return { ...o, marks: marks.map((m) => (m.n ? Math.round(m.a * 10) / 10 : null)), priceMark: Math.round(priceMark * 10) / 10, score: s, compliant: compliance(o.vendorId).ok }
    }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    return { id: c.id, title: c.title, criteria: [...c.criteria], priceWeight: c.criteria.priceWeight, chosen: c.chosen, reason: c.reason, rows }
  }

  const contracts = () => all('SELECT c.*, v.name vendor FROM contracts c JOIN vendors v ON v.id=c.vendor_id').map((c) => {
    // A self-renewing contract rolls on a year each time its notice date passes unused.
    let ends = c.ends
    if (c.renews && !c.cancelled) while (ends < today()) ends = `${Number(ends.slice(0, 4)) + 1}${ends.slice(4)}`
    const noticeBy = addDays(ends, -c.notice)
    const state = c.cancelled ? (ends < today() ? 'ended' : 'cancelled') : ends < today() ? 'ended' : noticeBy < today() ? (c.renews ? 'will renew' : 'ending') : noticeBy <= addDays(today(), 45) ? 'decide now' : 'running'
    return { ...c, ends, noticeBy, state }
  }).sort((a, b) => a.noticeBy.localeCompare(b.noticeBy))
  const cancel = (cid, user) => { const c = contracts().find((x) => x.id === cid); must(c, 'Contract not found', 404); must(!c.cancelled, 'Already cancelled', 409); must(!c.renews || c.noticeBy >= today(), 'The notice date has passed for this term', 409); run('UPDATE contracts SET cancelled=?, ends=? WHERE id=?', today(), c.ends, c.id); audit(user.name, `notice given: ${c.title}`); emit('contract.cancelled', { title: c.title }) }

  route('GET', '/api/vendors', 'staff', vendors)
  route('POST', '/api/vendors', 'staff', ({ body }) => { const vid = id(); run('INSERT INTO vendors(id,token,name,category,contact,email,note) VALUES(?,?,?,?,?,?,?)', vid, id() + id(), str(body.name, 'Name', 120), str(body.category, 'Category', 60), text(body.contact, 120), email(body.email), text(body.note, 2000)); return { id: vid } })
  route('GET', '/api/vendors/:id', 'staff', ({ params }) => { const v = vendor(params.id); return { ...v, ...compliance(v.id), docs: docs(v.id) } })
  route('PATCH', '/api/vendors/:id', 'owner', ({ params, body, user }) => approve(params.id, body.status, user))
  route('POST', '/api/docs/:id/check', 'owner', ({ params, user }) => { const d = get('SELECT * FROM docs WHERE id=?', params.id); must(d, 'Document not found', 404); run('UPDATE docs SET checked=1 WHERE id=?', d.id); audit(user.name, `checked ${d.kind}`) })
  route('GET', '/api/comparisons', 'staff', () => all('SELECT id FROM comparisons ORDER BY created DESC').map((c) => resultsOf(c.id)))
  route('POST', '/api/comparisons', 'staff', ({ body }) => compare(body))
  route('POST', '/api/comparisons/:id/score', 'staff', ({ params, body, user }) => score(params.id, body, user))
  route('POST', '/api/comparisons/:id/choose', 'owner', ({ params, body, user }) => choose(params.id, body, user))
  route('GET', '/api/contracts', 'staff', contracts)
  route('POST', '/api/contracts', 'owner', ({ body }) => { vendor(body.vendorId); run('INSERT INTO contracts(id,vendor_id,title,yearly,ends,notice,renews) VALUES(?,?,?,?,?,?,?)', id(), body.vendorId, str(body.title, 'Title', 160), int(body.yearly, 'Yearly cost', 0, 1e11), day(body.ends), int(body.notice, 'Notice days', 0, 365), body.renews === false || body.renews === 'false' ? 0 : 1) })
  route('POST', '/api/contracts/:id/cancel', 'owner', ({ params, user }) => cancel(params.id, user))

  // A supplier keeps their own papers up to date; someone here checks them.
  const byToken = (t) => { const v = get('SELECT * FROM vendors WHERE token=?', t); must(v, 'That link does not match a supplier', 404); return v }
  const portal = (v) => ({ company: setting('company'), name: v.name, required: REQUIRED, ...compliance(v.id), docs: docs(v.id).map(({ id: _, ...d }) => d) })
  route('GET', '/api/public/vendor/:token', 'anyone', ({ params }) => portal(byToken(params.token)))
  route('POST', '/api/public/vendor/:token', 'anyone', ({ params, body, req }) => {
    limit('doc:' + req.socket.remoteAddress, 15)
    const v = byToken(params.token)
    const expires = day(body.expires)
    must(expires >= today(), 'That document has already expired')
    run('INSERT INTO docs(id,vendor_id,kind,ref,expires,added) VALUES(?,?,?,?,?,?)', id(), v.id, str(body.kind, 'Kind', 60), str(body.ref, 'Reference or link', 300), expires, now().getTime())
    emit('vendor.document', { name: v.name, kind: body.kind })
    return portal(v)
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'suppliers', description: 'Suppliers with compliance state', inputSchema: object({}), run: () => vendors() },
    { name: 'contract_dates', description: 'Contracts with the date notice must be given by', inputSchema: object({}), run: () => contracts() },
    { name: 'comparisons', description: 'Offer comparisons with weighted scores out of 100', inputSchema: object({}), run: () => all('SELECT id FROM comparisons').map((c) => resultsOf(c.id)) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Vendorfile is running: http://localhost:${await build().listen()}`)
