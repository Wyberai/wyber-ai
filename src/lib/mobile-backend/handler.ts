// The phone-app backend: one JSON endpoint (POST /api/mobile-backend) that a generated phone app talks to. Pure logic over a BackendStore, so it is
// tested without a network. Every call names its project; everything but sign-up and sign-in needs a signed token, and every read and write is
// filtered by that token's project and user (the row-level rule: a person only ever sees their own records).
import { checkCredentials, hashPassword, normaliseEmail, signToken, verifyPassword, verifyToken, type Session } from './auth'
import { callConnected, connectedServices, resolveService } from './gateway'
import type { BackendStore } from './store'

export const LIMITS = { recordBytes: 20_000, changesPerPush: 200, recordsPerUser: 5000, usersPerProject: 5000, pullPage: 1000 }
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const ENTITY_RE = /^[a-z][a-z0-9_-]{0,40}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface Deps {
  store: BackendStore
  secret: string
  /** True if this caller may try again; false when it has made too many calls. */
  allow: (key: string, max: number, windowMs: number) => boolean
  ip: string
  now?: () => number
}
export type Reply = { status: number; body: Record<string, unknown> }
const fail = (status: number, error: string): Reply => ({ status, body: { ok: false, error } })

export async function handleMobileBackend(input: unknown, bearer: string, d: Deps): Promise<Reply> {
  if (!d.secret) return fail(503, 'The app backend is not set up yet.')
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const projectId = String(b.projectId ?? '')
  const action = String(b.action ?? '')
  if (!UUID_RE.test(projectId)) return fail(400, 'Missing app.')
  if (!d.allow(`mb:ip:${d.ip}:${projectId}`, 120, 60_000)) return fail(429, 'Too many requests. Wait a moment.')
  const project = await d.store.project(projectId)
  if (!project || project.project_type !== 'mobile') return fail(404, 'App not found.')
  const now = d.now ? d.now() : Date.now()

  if (action === 'signup' || action === 'signin') {
    const email = normaliseEmail(b.email)
    const bad = action === 'signup' ? checkCredentials(email, b.password) : (email && typeof b.password === 'string' ? null : 'Enter your email and password.')
    if (bad) return fail(400, bad)
    if (!d.allow(`mb:auth:${d.ip}:${projectId}`, 20, 600_000) || !d.allow(`mb:authmail:${projectId}:${email}`, 10, 600_000)) return fail(429, 'Too many attempts. Wait a few minutes.')
    if (action === 'signup') {
      if ((await d.store.countUsers(projectId)) >= LIMITS.usersPerProject) return fail(403, 'This app is not taking new sign-ups right now.')
      if (await d.store.findUser(projectId, email)) return fail(409, 'That email already has an account. Sign in instead.')
      const user = await d.store.createUser(projectId, email, hashPassword(String(b.password)))
      if (!user) return fail(409, 'That email already has an account. Sign in instead.')
      return { status: 200, body: { ok: true, token: signToken(d.secret, { projectId, userId: user.id }, now), user: { id: user.id, email } } }
    }
    const user = await d.store.findUser(projectId, email)
    // One message for "no such account" and "wrong password", so the form cannot be used to find out who has an account.
    if (!user || !verifyPassword(String(b.password), user.password_hash)) return fail(401, 'Email or password is not right.')
    return { status: 200, body: { ok: true, token: signToken(d.secret, { projectId, userId: user.id }, now), user: { id: user.id, email: user.email } } }
  }

  const session: Session | null = verifyToken(d.secret, bearer, projectId, now)
  if (!session) return fail(401, 'Please sign in again.')
  const user = await d.store.getUser(projectId, session.userId)
  if (!user) return fail(401, 'Please sign in again.')
  if (!d.allow(`mb:user:${session.userId}`, 240, 60_000)) return fail(429, 'Too many requests. Wait a moment.')

  switch (action) {
    case 'me':
      return { status: 200, body: { ok: true, user: { id: user.id, email: user.email } } }

    case 'pull': {
      const since = typeof b.since === 'string' && b.since ? b.since : null
      if (since && Number.isNaN(Date.parse(since))) return fail(400, 'Bad cursor.')
      const rows = await d.store.pull(projectId, session.userId, since, LIMITS.pullPage)
      const cursor = rows.length ? rows[rows.length - 1].updated_at : since
      return { status: 200, body: { ok: true, records: rows.map(r => ({ entity: r.entity, id: r.id, data: r.deleted ? null : r.data, deleted: r.deleted, updatedAt: r.updated_at })), cursor, more: rows.length >= LIMITS.pullPage } }
    }

    case 'push': {
      const list = Array.isArray(b.changes) ? b.changes : null
      if (!list) return fail(400, 'Nothing to save.')
      if (list.length > LIMITS.changesPerPush) return fail(413, 'Too many changes at once.')
      const rows: { entity: string; id: string; data: Record<string, unknown>; deleted: boolean }[] = []
      for (const c of list as Record<string, unknown>[]) {
        const entity = String(c?.entity ?? ''), id = String(c?.id ?? '')
        if (!ENTITY_RE.test(entity) || !ID_RE.test(id)) return fail(400, 'A change has a bad name or id.')
        if (c.deleted === true) { rows.push({ entity, id, data: {}, deleted: true }); continue }
        const data = c.data
        if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, 'A change has no data.')
        if (JSON.stringify(data).length > LIMITS.recordBytes) return fail(413, 'A record is too large.')
        rows.push({ entity, id, data: data as Record<string, unknown>, deleted: false })
      }
      const adds = rows.filter(r => !r.deleted).length
      if (adds && (await d.store.countRecords(projectId, session.userId)) + adds > LIMITS.recordsPerUser + 100) return fail(403, 'This account has reached the most records an app can keep.')
      const cursor = await d.store.upsert(projectId, session.userId, rows)
      return { status: 200, body: { ok: true, applied: rows.length, cursor } }
    }

    case 'register-push': {
      const token = String(b.token ?? '')
      if (!/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{10,200}\]$/.test(token)) return fail(400, 'That is not a push token.')
      await d.store.savePushToken(projectId, session.userId, token, String(b.platform ?? 'unknown').slice(0, 20))
      return { status: 200, body: { ok: true } }
    }

    case 'delete-account':
      await d.store.deleteUser(projectId, session.userId)
      return { status: 200, body: { ok: true } }

    case 'call': {
      const id = String(b.service ?? '')
      const connected = connectedServices(project.files).find(c => c.id === id)
      if (!connected) return fail(404, 'This app has not connected that service.')
      const service = resolveService(connected)
      if (!service) return fail(500, 'That service is not set up correctly.')
      // SECURITY: anyone can make an account in the app. A service that reads or sends with the owner's key (their CRM, their email, their SMS) would
      // be open to any stranger, so it is refused unless the owner has switched it on for app users on purpose.
      if (service.kind === 'rest' && connected.openToAppUsers !== true) return fail(403, 'The owner has not opened this service to the people using the app.')
      if (!d.allow(`mb:call:${session.userId}:${id}`, 30, 60_000)) return fail(429, 'Too many calls. Wait a moment.')
      // A ceiling on what one person, and the app as a whole, can spend of the owner's account in a day.
      if (!d.allow(`mb:callday:${session.userId}:${id}`, 100, 86_400_000) || !d.allow(`mb:appday:${projectId}:${id}`, 1000, 86_400_000)) return fail(429, 'This service has reached its limit for today.')
      const names = service.secrets.map(s => s.name)
      const vault = names.length ? await d.store.ownerSecrets(project.user_id, names) : {}
      const modelName = service.kind === 'ai' ? `${(names[0] ?? '').replace(/_API_KEY$|_KEY$/, '')}_MODEL` : ''
      const model = connected.model || (modelName ? (await d.store.ownerSecrets(project.user_id, [modelName]))[modelName] : undefined)
      const r = await callConnected(service, names.map(n => vault[n] ?? ''), model, (b.input && typeof b.input === 'object' ? b.input : {}) as Record<string, unknown>)
      return { status: r.status, body: r.body }
    }
  }
  return fail(400, 'Unknown action.')
}

/** Sends one notification to every phone that signed in to this app, through Expo's push service. Returns how many were handed over. */
export async function sendPush(tokens: string[], message: { title: string; body: string; url?: string }, post: (batch: unknown[]) => Promise<boolean> = defaultPost): Promise<number> {
  let sent = 0
  for (let i = 0; i < tokens.length; i += 100) {
    const batch = tokens.slice(i, i + 100).map(to => ({ to, title: message.title.slice(0, 80), body: message.body.slice(0, 240), sound: 'default', ...(message.url ? { data: { url: message.url } } : {}) }))
    if (await post(batch)) sent += batch.length
  }
  return sent
}
async function defaultPost(batch: unknown[]): Promise<boolean> {
  try {
    const r = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(batch), signal: AbortSignal.timeout(15_000) })
    return r.ok
  } catch { return false }
}
