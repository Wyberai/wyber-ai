// Answers the same requests the login kit sends to Supabase (lib/login-kit/source.ts), so that kit works unchanged against the built-in
// database. Only the app's owner and the people the owner added can get in, and everyone let in shares the app's one set of records.
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { mergeValues } from './merge'

export interface Code { hash: string; expires: number; tries: number }
export interface Session { id: string; projectId: string; email: string; refreshHash: string; seen: Record<string, string>; expires: number }
export interface Row { key: string; value: string; version: number }
export interface Store {
  isMember(projectId: string, email: string): Promise<boolean>
  code(projectId: string, email: string): Promise<Code | null>
  saveCode(projectId: string, email: string, code: Code | null): Promise<void>
  session(id: string): Promise<Session | null>
  saveSession(session: Session): Promise<void>
  endSession(id: string): Promise<void>
  rows(projectId: string): Promise<Row[]>
  /** Writes only if the stored version is still `was` (0: not there yet). False means someone else wrote first. */
  write(projectId: string, key: string, value: string, was: number): Promise<boolean>
  remove(projectId: string, key: string): Promise<void>
}
export interface Ctx {
  store: Store
  secret: string
  project: { id: string; name: string; ownerEmail: string }
  now: number
  /** False when this key has had too many tries. */
  allow: (key: string, max: number, seconds: number) => Promise<boolean>
  send: (to: string, subject: string, html: string) => Promise<void>
}
export interface Reply { status: number; json?: unknown }

const ACCESS_SECONDS = 3600
const SESSION_MS = 90 * 24 * 3600_000
const CODE_MS = 600_000
const CODE_TRIES = 5
export const MAX_KEYS = 100
export const MAX_VALUE = 900_000
export const MAX_TOTAL = 5_000_000

const fail = (status: number, msg: string): Reply => ({ status, json: { msg } })
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const equal = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const escape = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

const allowed = async (ctx: Ctx, email: string) =>
  email === ctx.project.ownerEmail.toLowerCase() || ctx.store.isMember(ctx.project.id, email)

const sign = (ctx: Ctx, body: string) => createHmac('sha256', ctx.secret).update(body).digest('base64url')
function accessToken(ctx: Ctx, s: Session): string {
  const body = Buffer.from(JSON.stringify({ p: s.projectId, s: s.id, x: ctx.now + ACCESS_SECONDS * 1000 })).toString('base64url')
  return `${body}.${sign(ctx, body)}`
}

/** The session behind a token, only for this app and only while the person is still allowed in. */
async function signedIn(ctx: Ctx, token: string | null): Promise<Session | null> {
  const [body, mac] = (token ?? '').split('.')
  if (!body || !mac || !equal(mac, sign(ctx, body))) return null
  const claim = JSON.parse(Buffer.from(body, 'base64url').toString()) as { p: string; s: string; x: number }
  if (claim.p !== ctx.project.id || claim.x < ctx.now) return null
  const s = await ctx.store.session(claim.s)
  return s && s.projectId === ctx.project.id && (await allowed(ctx, s.email)) ? s : null
}

async function give(ctx: Ctx, s: Session): Promise<Reply> {
  const secret = randomBytes(32).toString('hex')
  s.refreshHash = sha(secret)
  s.expires = ctx.now + SESSION_MS
  await ctx.store.saveSession(s)
  return { status: 200, json: { access_token: accessToken(ctx, s), refresh_token: `${s.id}.${secret}`, expires_in: ACCESS_SECONDS, user: { id: sha(`${s.projectId}:${s.email}`).slice(0, 32), email: s.email } } }
}

export interface Request { method: string; path: string; query: URLSearchParams; token: string | null; body: unknown }

function keptKeys(raw: string | null): Set<string> {
  try { const list = JSON.parse(raw || '[]'); return new Set(Array.isArray(list) ? list.map(String) : []) } catch { return new Set() }
}

export async function handle(ctx: Ctx, req: Request): Promise<Reply> {
  const { store, project } = ctx
  const body = (req.body ?? {}) as Record<string, unknown>
  const text = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : '')
  const email = (text('email') || req.query.get('email') || '').trim().toLowerCase()
  const route = `${req.method} ${req.path}`

  // The same answer whether or not the address has been added, so nobody can find out who works here.
  if (route === 'POST auth/v1/otp') {
    if (!email.includes('@') || email.length > 200) return fail(400, 'Enter your email address.')
    if (!(await ctx.allow(`code:${project.id}:${email}`, 3, 900)) || !(await ctx.allow(`codes:${project.id}`, 30, 3600))) return fail(429, 'Too many tries. Wait a few minutes.')
    if (await allowed(ctx, email)) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      await store.saveCode(project.id, email, { hash: sign(ctx, `code:${project.id}:${email}:${code}`), expires: ctx.now + CODE_MS, tries: 0 })
      await ctx.send(email, `${code} is your sign-in code`, `<p>Your code for <strong>${escape(project.name)}</strong> is <strong style="font-size:22px">${code}</strong>.</p><p>It works for ten minutes. If you did not ask for it, ignore this email.</p>`)
    }
    return { status: 200, json: {} }
  }

  if (route === 'POST auth/v1/verify') {
    const wrong = fail(400, 'That code is wrong or has run out.')
    if (!(await ctx.allow(`verify:${project.id}:${email}`, 10, 900))) return fail(429, 'Too many tries. Wait a few minutes.')
    const code = email ? await store.code(project.id, email) : null
    if (!code || code.expires < ctx.now || code.tries >= CODE_TRIES || !(await allowed(ctx, email))) return wrong
    // Counted before it is checked, so a wrong guess always costs a try.
    await store.saveCode(project.id, email, { ...code, tries: code.tries + 1 })
    if (!equal(sign(ctx, `code:${project.id}:${email}:${text('token').trim()}`), code.hash)) return wrong
    await store.saveCode(project.id, email, null)
    return give(ctx, { id: randomUUID(), projectId: project.id, email, refreshHash: '', seen: {}, expires: 0 })
  }

  if (route === 'POST auth/v1/token') {
    if (req.query.get('grant_type') === 'refresh_token') {
      const [id, secret] = text('refresh_token').split('.')
      const s = id && secret ? await store.session(id) : null
      if (!s || s.projectId !== project.id || s.expires < ctx.now || !equal(sha(secret), s.refreshHash) || !(await allowed(ctx, s.email))) return fail(401, 'Sign in again.')
      return give(ctx, s)
    }
    return fail(400, 'Unknown way of signing in.')
  }

  const s = await signedIn(ctx, req.token)
  if (route === 'POST auth/v1/logout') { if (s) await store.endSession(s.id); return { status: 204 } }
  if (req.path !== 'rest/v1/wyber_saved_data') return fail(404, 'Not found')
  if (!s) return fail(401, 'Sign in again.')

  if (req.method === 'GET') {
    const rows = await store.rows(project.id)
    // Keys the device is still waiting to send keep their old starting point: it did not take these values.
    const kept = keptKeys(req.query.get('keep'))
    s.seen = Object.fromEntries(rows.flatMap(r => !kept.has(r.key) ? [[r.key, r.value]] : r.key in s.seen ? [[r.key, s.seen[r.key]]] : []))
    await store.saveSession(s)
    return { status: 200, json: rows.map(r => ({ key: r.key, value: r.value })) }
  }
  if (req.method === 'DELETE') {
    const key = (req.query.get('key') ?? '').replace(/^eq\./, '')
    await store.remove(project.id, key)
    delete s.seen[key]
    await store.saveSession(s)
    return { status: 204 }
  }
  if (req.method === 'POST') {
    const sent = Array.isArray(req.body) ? (req.body as { key?: unknown; value?: unknown }[]) : []
    if (!sent.length || sent.length > MAX_KEYS) return fail(400, 'Nothing to save.')
    for (const item of sent) {
      if (typeof item?.key !== 'string' || typeof item.value !== 'string' || !item.key || item.key.length > 300 || item.value.length > MAX_VALUE) return fail(400, 'That is too large to save.')
      let saved = false
      for (let attempt = 0; attempt < 4 && !saved; attempt++) {
        const rows = await store.rows(project.id)
        const now = rows.find(r => r.key === item.key)
        const value = mergeValues(s.seen[item.key], item.value, now?.value)
        const total = rows.reduce((n, r) => n + (r.key === item.key ? 0 : r.value.length), value.length)
        if (total > MAX_TOTAL || (!now && rows.length >= MAX_KEYS)) return fail(413, 'This app has used all of its storage.')
        saved = await store.write(project.id, item.key, value, now?.version ?? 0)
      }
      if (!saved) return fail(409, 'Busy. It will try again.')
      // What this device now holds: the next save is compared against it.
      s.seen[item.key] = item.value
    }
    await store.saveSession(s)
    return { status: 201 }
  }
  return fail(405, 'Not allowed')
}
