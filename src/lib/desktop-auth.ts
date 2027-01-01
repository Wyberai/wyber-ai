import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { secretSupabaseKey } from '@/lib/supabase/keys'

// Sign-in handoff for the WyberAi desktop app. Google, GitHub and email-link sign-ins finish in the person's normal browser,
// which the app cannot see. So the app asks the browser to prove who is signed in, and gets back a short-lived code.
//
//   app:     makes a random verifier, keeps it, opens  /auth/desktop?challenge=sha256(verifier)  in the browser
//   browser: person is signed in; presses "Open WyberAi desktop"; POST /api/auth/desktop/issue  ->  wyberai://auth?code=...
//   app:     POST /api/auth/desktop/exchange { code, verifier }  ->  a session of its own (cookies), never the browser's tokens
//
// The code is stateless (signed, 90 seconds) and bound to the challenge, so a code taken from a link or a log is useless without
// the verifier that never left the app. The browser's own session tokens are never passed around: the app gets a fresh session,
// so signing out of one does not sign out the other.

export const CODE_TTL_MS = 90_000
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/

export const isChallenge = (v: unknown): v is string => typeof v === 'string' && CHALLENGE.test(v)
export const isVerifier = (v: unknown): v is string => typeof v === 'string' && VERIFIER.test(v)
export const challengeOf = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url')

function key(secret?: string): Buffer {
  const base = secret ?? process.env.DESKTOP_AUTH_SECRET ?? secretSupabaseKey()
  if (!base) throw new Error('No server secret is configured for desktop sign-in.')
  return createHmac('sha256', base).update('wyberai-desktop-auth-v1').digest()
}
const sign = (body: string, secret?: string) => createHmac('sha256', key(secret)).update(body).digest('base64url')

/** A code that says "this user, for this challenge, until this time". */
export function signCode(input: { userId: string; challenge: string; now?: number; secret?: string }): string {
  const body = Buffer.from(JSON.stringify({ u: input.userId, c: input.challenge, e: (input.now ?? Date.now()) + CODE_TTL_MS })).toString('base64url')
  return `${body}.${sign(body, input.secret)}`
}

/** The user id, or null when the code is forged, expired, malformed, or the verifier does not match the challenge. */
export function readCode(code: unknown, verifier: unknown, opts: { now?: number; secret?: string } = {}): { userId: string } | null {
  if (typeof code !== 'string' || code.length > 600 || !isVerifier(verifier)) return null
  const [body, sig, extra] = code.split('.')
  if (!body || !sig || extra !== undefined) return null
  const want = Buffer.from(sign(body, opts.secret))
  const got = Buffer.from(sig)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  let p: { u?: unknown; c?: unknown; e?: unknown }
  try { p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) } catch { return null }
  if (typeof p.u !== 'string' || typeof p.c !== 'string' || typeof p.e !== 'number') return null
  if ((opts.now ?? Date.now()) > p.e) return null
  const have = Buffer.from(challengeOf(verifier))
  const need = Buffer.from(p.c)
  if (have.length !== need.length || !timingSafeEqual(have, need)) return null
  return { userId: p.u }
}
