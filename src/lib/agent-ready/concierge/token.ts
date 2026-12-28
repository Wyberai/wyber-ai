// The visitor's "Send" press. The model can only PREPARE a request; what it prepared is sealed into a token that names the site, the action and
// the exact fields, and expires. Only a token made by this server is accepted, so a visitor (or anything that talks the visitor into it) cannot
// send something the visitor was not shown.
import { createHmac, timingSafeEqual } from 'node:crypto'

export const TOKEN_LIFETIME_MS = 15 * 60_000

export interface Sealed { p: string; a: string; f: Record<string, string>; e: number }

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url')
const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url')

export function seal(payload: { projectId: string; action: string; fields: Record<string, string> }, secret: string, now = Date.now()): string {
  if (!secret) throw new Error('No secret: refusing to seal.')
  const body = b64(JSON.stringify({ p: payload.projectId, a: payload.action, f: payload.fields, e: now + TOKEN_LIFETIME_MS } satisfies Sealed))
  return `${body}.${sign(body, secret)}`
}

export type Opened = { ok: true; projectId: string; action: string; fields: Record<string, string> } | { ok: false; reason: 'invalid' | 'expired' | 'wrong-site' }

export function open(token: unknown, secret: string, projectId: string, now = Date.now()): Opened {
  if (!secret || typeof token !== 'string' || token.length > 6000) return { ok: false, reason: 'invalid' }
  const [body, sig, extra] = token.split('.')
  if (!body || !sig || extra !== undefined) return { ok: false, reason: 'invalid' }
  const want = Buffer.from(sign(body, secret))
  const got = Buffer.from(sig)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: 'invalid' }
  let p: Sealed
  try { p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Sealed } catch { return { ok: false, reason: 'invalid' } }
  if (!p || typeof p.p !== 'string' || typeof p.a !== 'string' || !p.f || typeof p.f !== 'object' || typeof p.e !== 'number') return { ok: false, reason: 'invalid' }
  if (p.p !== projectId) return { ok: false, reason: 'wrong-site' }
  if (now > p.e) return { ok: false, reason: 'expired' }
  return { ok: true, projectId: p.p, action: p.a, fields: p.f }
}
