// The server that ships inside every downloaded app. No packages to install:
// it uses only what comes with Node 22.13 or newer.
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { randomBytes, scryptSync, timingSafeEqual, createHmac, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const spec = JSON.parse(readFileSync(join(here, 'spec.json'), 'utf8'))
// spec.json is the live copy: edit it (names, items, wording) and restart.
const safeSpec = JSON.stringify(spec).replace(/</g, '\\u003c')
const page = readFileSync(join(here, 'index.html'), 'utf8')
  .replace(/<script>window\.__SPEC__=.*?<\/script>/s, () => `<script>window.__SPEC__=${safeSpec}</script>`)
  .replace('<head>', '<head><script>window.__WYBER_SERVER__=true</script>')
const isSite = spec.kind === 'website'
const isShop = spec.kind === 'webapp'
const PORT = Number(process.env.PORT || 4321)
const HOST = process.env.HOST || '127.0.0.1'

const db = new DatabaseSync(process.env.DB_FILE || join(here, 'data.sqlite'))
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS enquiries(id TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY, pass TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS keys(hash TEXT PRIMARY KEY, label TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS hooks(id TEXT PRIMARY KEY, url TEXT NOT NULL, secret TEXT NOT NULL);
`)

const id = () => randomBytes(8).toString('hex')
const sha = (s) => createHash('sha256').update(s).digest('hex')
const hashPass = (p, salt = randomBytes(16).toString('hex')) => salt + ':' + scryptSync(p, salt, 64).toString('hex')
const checkPass = (p, stored) => timingSafeEqual(Buffer.from(hashPass(p, stored.split(':')[0])), Buffer.from(stored))

const list = (table) => db.prepare(`SELECT data FROM ${table} ORDER BY at DESC, rowid ASC`).all().map((r) => JSON.parse(r.data))
const get = (rid) => { const r = db.prepare('SELECT data FROM records WHERE id=?').get(rid); return r && JSON.parse(r.data) }
const put = (row) => db.prepare('INSERT INTO records(id,data,at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(row.id, JSON.stringify(row), Date.now())

const ALLOWED = ['id', 'title', 'stage', ...spec.fields.map((f) => f.key)]
function clean(input, base = {}) {
  const row = { ...base }
  for (const k of ALLOWED) if (input && k in input) row[k] = typeof input[k] === 'number' ? input[k] : String(input[k]).slice(0, 2000)
  if (!row.title || !String(row.title).trim()) throw Object.assign(new Error('title is required'), { code: 400 })
  if (!spec.stages.includes(row.stage)) row.stage = spec.stages[0]
  row.id = String(base.id || row.id || id())
  return row
}

async function emit(event, payload) {
  for (const h of db.prepare('SELECT * FROM hooks').all()) {
    const body = JSON.stringify({ event, app: spec.slug, payload, at: new Date().toISOString() })
    fetch(h.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': createHmac('sha256', h.secret).update(body).digest('hex') }, body, signal: AbortSignal.timeout(5000) }).catch(() => {})
  }
}

const tools = [
  { name: 'list_records', description: `List ${spec.plural}`, inputSchema: { type: 'object', properties: { stage: { type: 'string', enum: spec.stages } } } },
  { name: 'create_record', description: `Create a ${spec.noun}`, inputSchema: { type: 'object', properties: Object.fromEntries(ALLOWED.filter((k) => k !== 'id').map((k) => [k, {}])), required: ['title'] } },
  { name: 'update_record', description: `Update a ${spec.noun}`, inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'delete_record', description: `Delete a ${spec.noun}`, inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
]

function create(input) { const row = clean({ ...input, id: input.id }); put(row); emit('record.created', row); return row }
function update(rid, input) { const old = get(rid); if (!old) throw Object.assign(new Error('Not found'), { code: 404 }); const row = clean(input, old); put(row); emit('record.updated', row); return row }
function remove(rid) { if (!db.prepare('DELETE FROM records WHERE id=?').run(rid).changes) throw Object.assign(new Error('Not found'), { code: 404 }); emit('record.deleted', { id: rid }); return { ok: true } }

const price = spec.fields.find((f) => f.type === 'money')
// The total is worked out here from the catalogue, never taken from the browser.
function placeOrder(body) {
  const lines = Array.isArray(body.lines) ? body.lines.slice(0, 50) : []
  const items = lines.map((l) => ({ item: get(String(l.id)), n: Math.min(99, Math.max(1, Math.floor(Number(l.n) || 0))) })).filter((l) => l.item)
  const name = String(body.name || '').slice(0, 200), contact = String(body.contact || '').slice(0, 200)
  if (!name || !contact || !items.length) throw Object.assign(new Error('name, contact and at least one item are required'), { code: 400 })
  const order = { id: id(), name, contact, step: 0, lines: items.map((l) => `${l.n}× ${l.item.title}`), total: price ? items.reduce((s, l) => s + (Number(l.item[price.key]) || 0) * l.n, 0) : 0 }
  db.prepare('INSERT INTO orders VALUES(?,?,?)').run(order.id, JSON.stringify(order), Date.now())
  emit('order.created', order)
  return order
}
const getOrder = (oid) => { const r = db.prepare('SELECT data FROM orders WHERE id=?').get(oid); return r && JSON.parse(r.data) }

function mcp(msg) {
  const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result })
  if (msg.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: spec.slug, version: '1.0.0' } })
  if (msg.method === 'tools/list') return reply({ tools })
  if (msg.method === 'tools/call') {
    const a = msg.params?.arguments || {}
    try {
      const out = { list_records: () => list('records').filter((r) => !a.stage || r.stage === a.stage), create_record: () => create(a), update_record: () => update(a.id, a), delete_record: () => remove(a.id) }[msg.params?.name]
      if (!out) return { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Unknown tool' } }
      return reply({ content: [{ type: 'text', text: JSON.stringify(out()) }] })
    } catch (e) { return reply({ content: [{ type: 'text', text: e.message }], isError: true }) }
  }
  return msg.id === undefined ? null : { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Unknown method' } }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const shell = (title, body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{font:15px/1.5 system-ui;max-width:640px;margin:8vh auto;padding:0 20px}input,button{font:inherit;padding:10px;width:100%;margin:6px 0;box-sizing:border-box}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #ddd;padding:8px}</style><h1>${esc(title)}</h1>${body}`
const gate = (first, error = '') => shell(spec.name, `<p>${first ? 'Create the owner account. This happens once.' : 'Sign in to continue.'}</p><p style="color:#b00">${esc(error)}</p><form method="post" action="${first ? '/setup' : '/login'}"><input name="email" type="email" required placeholder="Email"><input name="password" type="password" minlength="8" required placeholder="Password (8 characters or more)"><button>${first ? 'Create account' : 'Sign in'}</button></form>`)

const attempts = new Map()
function limited(key, max) {
  const now = Date.now(), a = (attempts.get(key) || []).filter((t) => now - t < 60_000)
  a.push(now); attempts.set(key, a)
  return a.length > max
}

function who(req) {
  const bearer = (req.headers.authorization || '').replace(/^Bearer /, '')
  if (bearer && db.prepare('SELECT 1 FROM keys WHERE hash=?').get(sha(bearer))) return { role: 'api' }
  const token = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1]
  const s = token && db.prepare('SELECT email FROM sessions WHERE token=? AND expires>?').get(sha(token), Date.now())
  return s ? { role: 'owner', email: s.email } : null
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const send = (code, body, type = 'application/json', extra = {}) => { res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', ...extra }); res.end(type === 'application/json' ? JSON.stringify(body) : body) }
  try {
    let raw = ''
    for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) return send(413, { error: 'Too large' }) }
    // A browser on another site must not be able to act with this one's cookie.
    if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(403, { error: 'Cross-site request' })
    const form = (req.headers['content-type'] || '').includes('form-urlencoded')
    const body = raw ? (form ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw)) : {}
    const p = url.pathname
    const first = !db.prepare('SELECT 1 FROM users').get()

    if (p === '/health') return send(200, { ok: true, app: spec.slug })
    if (req.method === 'POST' && (p === '/setup' || p === '/login')) {
      if (limited('login:' + req.socket.remoteAddress, 8)) return send(429, gate(first, 'Too many tries. Wait a minute.'), 'text/html')
      if (!body.email || String(body.password || '').length < 8) return send(400, gate(first, 'Enter an email and a password of 8 characters or more.'), 'text/html')
      if (p === '/setup') {
        if (!first) return send(403, { error: 'Already set up' })
        db.prepare('INSERT INTO users VALUES(?,?,?)').run(body.email, hashPass(body.password), 'owner')
      } else {
        const u = db.prepare('SELECT * FROM users WHERE email=?').get(body.email)
        if (!u || !checkPass(body.password, u.pass)) return send(401, gate(false, 'That email and password do not match.'), 'text/html')
      }
      const token = randomBytes(32).toString('hex')
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), body.email, Date.now() + 30 * 864e5)
      return send(303, '', 'text/plain', { location: isSite ? '/admin' : '/', 'set-cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000` })
    }

    const user = who(req)
    if (isSite) {
      if (req.method === 'GET' && p === '/') return send(200, page.replace('window.__WYBER_SERVER__=true', 'window.__WYBER_SERVER__=' + !!user), 'text/html')
      if (req.method === 'POST' && p === '/api/enquiries') {
        if (limited('enq:' + req.socket.remoteAddress, 6)) return send(429, { error: 'Too many requests' })
        const row = Object.fromEntries(['item', 'name', 'contact', 'date'].map((k) => [k, String(body[k] || '').slice(0, 200)]))
        if (!row.name || !row.contact) return send(400, { error: 'name and contact are required' })
        db.prepare('INSERT INTO enquiries VALUES(?,?,?)').run(id(), JSON.stringify(row), Date.now())
        emit('enquiry.created', row)
        return send(201, { ok: true })
      }
      if (p === '/admin') {
        if (!user) return send(200, gate(first), 'text/html')
        return send(200, shell(spec.name + ' requests', `<table>${list('enquiries').map((e) => `<tr><td>${esc(e.name)}</td><td>${esc(e.contact)}</td><td>${esc(e.item)}</td><td>${esc(e.date)}</td></tr>`).join('') || '<tr><td>No requests yet.</td></tr>'}</table>`), 'text/html')
      }
    } else if (isShop) {
      if (req.method === 'GET' && p === '/') return send(200, first ? gate(true) : page.replace('<head>', `<head><script>window.__OWNER__=${!!user}</script>`), 'text/html')
      if (req.method === 'GET' && p === '/staff') return user ? send(303, '', 'text/plain', { location: '/' }) : send(200, gate(first), 'text/html')
      if (req.method === 'GET' && p === '/api/records' && !user) return send(200, list('records'))
      if (req.method === 'POST' && p === '/api/orders') {
        if (limited('order:' + req.socket.remoteAddress, 10)) return send(429, { error: 'Too many requests' })
        return send(201, placeOrder(body))
      }
      // A customer can follow only the orders whose unguessable ids they hold.
      if (req.method === 'GET' && p === '/api/order-status') return send(200, String(url.searchParams.get('ids') || '').split(',').slice(0, 30).map(getOrder).filter(Boolean).map((o) => ({ id: o.id, step: o.step })))
    } else if (req.method === 'GET' && p === '/') {
      return send(200, user ? page : gate(first), 'text/html')
    }

    if (!user) return send(401, { error: 'Sign in or send an API key' })
    if (p === '/mcp' && req.method === 'POST') { const out = mcp(body); return out ? send(200, out) : send(202, {}) }
    if (p === '/api/records' && req.method === 'GET') return send(200, list('records'))
    if (p === '/api/records' && req.method === 'POST') return send(201, create(body))
    if (p === '/api/records/import' && req.method === 'POST') {
      if (!Array.isArray(body) || body.length > 5000) return send(400, { error: 'Send up to 5000 records' })
      const rows = body.map((r) => clean(r))
      db.exec('BEGIN')
      try { db.exec('DELETE FROM records'); rows.forEach(put); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
      return send(200, { count: rows.length })
    }
    if (p === '/api/orders' && req.method === 'GET') return send(200, list('orders'))
    const order = /^\/api\/orders\/([\w-]+)$/.exec(p)
    if (order && req.method === 'PATCH') {
      const old = getOrder(order[1])
      if (!old) return send(404, { error: 'Not found' })
      old.step = Math.min(3, Math.max(0, Math.floor(Number(body.step) || 0)))
      db.prepare('UPDATE orders SET data=? WHERE id=?').run(JSON.stringify(old), old.id)
      emit('order.updated', old)
      return send(200, old)
    }
    const one = /^\/api\/records\/([\w-]+)$/.exec(p)
    if (one && req.method === 'PATCH') return send(200, update(one[1], body))
    if (one && req.method === 'DELETE') return send(200, remove(one[1]))

    // Only a signed-in person, not an API key, can mint keys or add webhooks.
    if (p === '/api/keys' && req.method === 'POST' && user.role === 'owner') {
      const key = 'sk_' + randomBytes(24).toString('hex')
      db.prepare('INSERT INTO keys VALUES(?,?,?)').run(sha(key), String(body.label || 'key'), Date.now())
      return send(201, { key })
    }
    if (p === '/api/webhooks' && req.method === 'POST' && user.role === 'owner') {
      if (!/^https?:\/\//.test(body.url || '')) return send(400, { error: 'url must start with http' })
      const secret = randomBytes(24).toString('hex'), hid = id()
      db.prepare('INSERT INTO hooks VALUES(?,?,?)').run(hid, body.url, secret)
      return send(201, { id: hid, secret })
    }
    return send(404, { error: 'Not found' })
  } catch (e) {
    send(e.code >= 400 && e.code < 600 ? e.code : 400, { error: e.message })
  }
})

server.listen(PORT, HOST, () => console.log(`${spec.name} is running at http://localhost:${PORT}`))
