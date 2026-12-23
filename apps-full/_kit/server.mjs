// Shared server foundation: accounts, roles, sessions, API keys, webhooks, MCP,
// static files. Each app adds its own tables, rules and routes on top.
// Node 22.13+, no packages to install.
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual, createHash, createHmac } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, extname, normalize } from 'node:path'

export const id = () => randomBytes(9).toString('base64url')
const sha = (s) => createHash('sha256').update(s).digest('hex')
const hashPassword = (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pw, salt, 64).toString('hex')}`
const passwordMatches = (pw, stored) => {
  const [salt, hex] = stored.split(':')
  return timingSafeEqual(scryptSync(pw, salt, 64), Buffer.from(hex, 'hex'))
}

export class Fail extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export const must = (ok, message, status = 400) => { if (!ok) throw new Fail(status, message) }

// Small input checks, so bad data never reaches the database.
export const str = (v, name, max = 200) => { v = String(v ?? '').trim(); must(v, `${name} is required`); must(v.length <= max, `${name} is too long`); return v }
export const text = (v, max = 2000) => String(v ?? '').slice(0, max)
export const int = (v, name, min, max) => { const n = Number(v); must(Number.isInteger(n) && n >= min && n <= max, `${name} must be a whole number from ${min} to ${max}`); return n }
export const day = (v) => { must(/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), 'Date must look like 2027-01-31'); return v }
export const email = (v) => { v = str(v, 'Email', 200).toLowerCase(); must(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'That email address does not look right'); return v }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' }
const WEAKEST = 8

export function createApp({ name, dir, dataDir, schema, seed, port = 3000, host = '127.0.0.1', tools = [], now = () => new Date(), maxBody = 200_000 }) {
  mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(join(dataDir, 'app.db'))
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS api_keys(id TEXT PRIMARY KEY, label TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS webhooks(id TEXT PRIMARY KEY, url TEXT NOT NULL, secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL);
    ${schema}`)

  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try { const out = fn(); db.exec('COMMIT'); return out } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  const audit = (who, what) => run('INSERT INTO audit(at, who, what) VALUES(?,?,?)', now().getTime(), who, what)
  const emit = (event, data) => {
    const body = JSON.stringify({ event, data, at: now().toISOString() })
    for (const h of all('SELECT * FROM webhooks')) {
      const signature = createHmac('sha256', h.secret).update(body).digest('hex')
      fetch(h.url, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-signature': signature }, signal: AbortSignal.timeout(5000) }).catch(() => {})
    }
  }

  const ctx = { db, all, get, run, tx, audit, emit, now }
  if (seed && !get('SELECT 1 FROM users')) seed(ctx)

  const hits = new Map()
  const limit = (key, max, windowMs = 60_000) => {
    const t = Date.now()
    const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs)
    recent.push(t)
    hits.set(key, recent)
    must(recent.length <= max, 'Too many tries. Wait a minute and try again.', 429)
  }

  const routes = []
  // who: 'anyone', 'staff' (any signed-in account or API key) or 'owner'.
  const route = (method, pattern, who, handler) => {
    const keys = []
    const regex = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([\\w-]+)')) + '$')
    routes.push({ method, regex, keys, who, handler })
  }

  const cookie = (req) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
  const whoIs = (req) => {
    const bearer = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1]
    if (bearer) {
      const key = get('SELECT * FROM api_keys WHERE hash=?', sha(bearer))
      return key ? { id: key.id, name: `API key ${key.label}`, role: 'owner', viaKey: true } : null
    }
    const sid = cookie(req)
    if (!sid) return null
    return get('SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1', sha(sid), Date.now()) ?? null
  }
  const startSession = (res, userId) => {
    const token = randomBytes(32).toString('base64url')
    run('DELETE FROM sessions WHERE expires<?', Date.now())
    run('INSERT INTO sessions VALUES(?,?,?)', sha(token), userId, Date.now() + 14 * 864e5)
    res.setHeader('set-cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600`)
  }
  const addUser = ({ email: mail, name: fullName, password, role }) => {
    must(String(password ?? '').length >= WEAKEST, `Password needs at least ${WEAKEST} characters`)
    must(!get('SELECT 1 FROM users WHERE email=?', email(mail)), 'That email already has an account', 409)
    const uid = id()
    run('INSERT INTO users(id, email, name, role, password) VALUES(?,?,?,?,?)', uid, email(mail), str(fullName, 'Name'), role, hashPassword(password))
    return uid
  }
  const needsOwner = () => !get("SELECT 1 FROM users WHERE role='owner'")

  route('GET', '/api/me', 'anyone', ({ user }) => ({ user, needsOwner: needsOwner(), app: name }))
  route('POST', '/api/setup', 'anyone', ({ body, res }) => {
    must(needsOwner(), 'The owner account already exists', 409)
    const uid = addUser({ ...body, role: 'owner' })
    startSession(res, uid)
    return { ok: true }
  })
  route('POST', '/api/login', 'anyone', ({ body, res, req }) => {
    limit('login:' + req.socket.remoteAddress, 8)
    const u = get('SELECT * FROM users WHERE email=? AND active=1', String(body.email ?? '').trim().toLowerCase())
    must(u && passwordMatches(String(body.password ?? ''), u.password), 'Email or password is wrong', 401)
    startSession(res, u.id)
    return { ok: true }
  })
  route('POST', '/api/logout', 'anyone', ({ req, res }) => {
    const sid = cookie(req)
    if (sid) run('DELETE FROM sessions WHERE token=?', sha(sid))
    res.setHeader('set-cookie', 'sid=; Path=/; Max-Age=0')
    return { ok: true }
  })
  route('POST', '/api/password', 'staff', ({ user, body }) => {
    must(!user.viaKey, 'API keys have no password', 403)
    const u = get('SELECT * FROM users WHERE id=?', user.id)
    must(passwordMatches(String(body.current ?? ''), u.password), 'Current password is wrong', 401)
    must(String(body.next ?? '').length >= WEAKEST, `Password needs at least ${WEAKEST} characters`)
    run('UPDATE users SET password=? WHERE id=?', hashPassword(body.next), user.id)
    return { ok: true }
  })

  route('GET', '/api/keys', 'owner', () => all('SELECT id, label, created FROM api_keys ORDER BY created DESC'))
  route('POST', '/api/keys', 'owner', ({ body, user }) => {
    const key = 'sk_' + randomBytes(24).toString('base64url')
    run('INSERT INTO api_keys VALUES(?,?,?,?)', id(), str(body.label, 'Label', 60), sha(key), Date.now())
    audit(user.name, 'created an API key')
    return { key, note: 'Copy it now. It is not shown again.' }
  })
  route('DELETE', '/api/keys/:id', 'owner', ({ params }) => { run('DELETE FROM api_keys WHERE id=?', params.id); return { ok: true } })
  route('GET', '/api/webhooks', 'owner', () => all('SELECT id, url FROM webhooks'))
  route('POST', '/api/webhooks', 'owner', ({ body }) => {
    const url = str(body.url, 'Address', 500)
    must(/^https?:\/\//.test(url), 'The address must start with http:// or https://')
    const hook = { id: id(), url, secret: randomBytes(24).toString('hex') }
    run('INSERT INTO webhooks VALUES(?,?,?)', hook.id, hook.url, hook.secret)
    return hook
  })
  route('DELETE', '/api/webhooks/:id', 'owner', ({ params }) => { run('DELETE FROM webhooks WHERE id=?', params.id); return { ok: true } })
  route('GET', '/api/audit', 'owner', () => all('SELECT at, who, what FROM audit ORDER BY n DESC LIMIT 200'))

  // MCP over HTTP: the app's own tools, for an assistant holding an API key.
  route('POST', '/mcp', 'owner', ({ body, user }) => {
    const reply = (result) => ({ jsonrpc: '2.0', id: body.id ?? null, result })
    if (body.method === 'initialize') return reply({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name, version: '1.0.0' } })
    if (body.method === 'tools/list') return reply({ tools: tools.map(({ name: n, description, inputSchema }) => ({ name: n, description, inputSchema })) })
    if (body.method === 'tools/call') {
      const tool = tools.find((t) => t.name === body.params?.name)
      if (!tool) return reply({ isError: true, content: [{ type: 'text', text: 'No such tool' }] })
      try { return reply({ content: [{ type: 'text', text: JSON.stringify(tool.run(body.params.arguments ?? {}, ctx, user)) }] }) }
      catch (e) { if (!(e instanceof Fail)) throw e; return reply({ isError: true, content: [{ type: 'text', text: e.message }] }) }
    }
    return reply({})
  })

  const publicDirs = [join(dir, 'public'), join(dir, '..', '_kit', 'public')]
  const serveFile = (res, path) => {
    const rel = normalize(path === '/' || !extname(path) ? 'index.html' : path.slice(1))
    if (rel.startsWith('..')) return false
    for (const root of publicDirs) {
      const file = join(root, rel)
      if (!existsSync(file)) continue
      res.writeHead(200, { 'content-type': (TYPES[extname(file)] ?? 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-cache' })
      res.end(readFileSync(file))
      return true
    }
    return false
  }

  const server = createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('x-frame-options', 'SAMEORIGIN')
    res.setHeader('referrer-policy', 'same-origin')
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'")
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)) }
    try {
      const url = new URL(req.url, 'http://local')
      const match = routes.find((r) => r.method === req.method && r.regex.test(url.pathname))
      if (!match) {
        if (req.method === 'GET' && !url.pathname.startsWith('/api/') && serveFile(res, url.pathname)) return
        return send(404, { error: 'Not found' })
      }
      // Another website cannot act for a signed-in visitor.
      const origin = req.headers.origin
      if (req.method !== 'GET' && origin) must(new URL(origin).host === req.headers.host, 'Request blocked', 403)
      const user = whoIs(req)
      if (match.who !== 'anyone') must(user, 'Sign in first', 401)
      if (match.who === 'owner') must(user.role === 'owner', 'Only the owner can do that', 403)
      let body = {}
      if (req.method !== 'GET' && req.method !== 'DELETE') {
        must((req.headers['content-type'] ?? '').startsWith('application/json'), 'Send JSON', 415)
        let raw = ''
        for await (const chunk of req) { raw += chunk; must(raw.length < maxBody, 'Too large', 413) }
        try { body = JSON.parse(raw || '{}') } catch { throw new Fail(400, 'That is not valid JSON') }
        must(body && typeof body === 'object', 'Send a JSON object')
      }
      const values = match.regex.exec(url.pathname).slice(1)
      const params = Object.fromEntries(match.keys.map((k, i) => [k, values[i]]))
      const out = await match.handler({ req, res, body, user, params, query: Object.fromEntries(url.searchParams), ...ctx })
      send(200, out ?? { ok: true })
    } catch (e) {
      if (e instanceof Fail) return send(e.status, { error: e.message })
      console.error(e)
      send(500, { error: 'Something went wrong' })
    }
  })

  return {
    ...ctx, name, route, addUser, limit, server,
    listen: () => new Promise((done) => server.listen(port, host, () => done(server.address().port))),
    close: () => new Promise((done) => server.close(() => { db.close(); done() })),
  }
}
