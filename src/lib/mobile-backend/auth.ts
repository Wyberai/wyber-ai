// Sign-in for the people who use a generated phone app: password hashing and signed session tokens. No third-party service, nothing stored but a hash.
import crypto from 'crypto'

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/
export const normaliseEmail = (e: unknown): string => String(e ?? '').trim().toLowerCase()
export function checkCredentials(email: string, password: unknown): string | null {
  if (!EMAIL_RE.test(email) || email.length > 120) return 'Enter a valid email address.'
  const p = typeof password === 'string' ? password : ''
  if (p.length < 8) return 'Use a password of at least 8 characters.'
  if (p.length > 200) return 'That password is too long.'
  return null
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16)
  const key = crypto.scryptSync(password, salt, 32)
  return 's1:' + salt.toString('base64') + ':' + key.toString('base64')
}
export function verifyPassword(password: string, stored: string): boolean {
  const [v, s, k] = stored.split(':')
  if (v !== 's1' || !s || !k) return false
  const want = Buffer.from(k, 'base64')
  const got = crypto.scryptSync(password, Buffer.from(s, 'base64'), want.length)
  return got.length === want.length && crypto.timingSafeEqual(got, want)
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
/** The signing key is different for every app, so a token from one app is worthless in another. */
const keyFor = (secret: string, projectId: string) => crypto.createHmac('sha256', secret).update('mobile-app:' + projectId).digest()

export interface Session { projectId: string; userId: string; exp: number }
export const TOKEN_DAYS = 30

export function signToken(secret: string, s: { projectId: string; userId: string }, now = Date.now()): string {
  const body = b64(JSON.stringify({ p: s.projectId, u: s.userId, e: Math.floor(now / 1000) + TOKEN_DAYS * 86400 }))
  const sig = b64(crypto.createHmac('sha256', keyFor(secret, s.projectId)).update(body).digest())
  return body + '.' + sig
}
export function verifyToken(secret: string, token: string, projectId: string, now = Date.now()): Session | null {
  const [body, sig] = String(token ?? '').split('.')
  if (!body || !sig) return null
  const want = b64(crypto.createHmac('sha256', keyFor(secret, projectId)).update(body).digest())
  const a = Buffer.from(sig), b = Buffer.from(want)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const j = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { p?: string; u?: string; e?: number }
    if (j.p !== projectId || !j.u || typeof j.e !== 'number' || j.e * 1000 < now) return null
    return { projectId: j.p, userId: j.u, exp: j.e }
  } catch { return null }
}
