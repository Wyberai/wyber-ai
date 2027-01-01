import { describe, it, expect } from 'vitest'
import { challengeOf, isChallenge, isVerifier, readCode, signCode, CODE_TTL_MS } from './desktop-auth'

const secret = 'test-secret'
const verifier = 'v'.repeat(43)
const challenge = challengeOf(verifier)
const now = 1_700_000_000_000

describe('desktop sign-in code', () => {
  it('a challenge is 43 url-safe characters', () => {
    expect(isChallenge(challenge)).toBe(true)
    expect(isChallenge('short')).toBe(false)
    expect(isChallenge('a'.repeat(42) + '+')).toBe(false)
    expect(isVerifier(verifier)).toBe(true)
    expect(isVerifier('x')).toBe(false)
  })

  it('a good code gives back the user id', () => {
    const code = signCode({ userId: 'user-1', challenge, now, secret })
    expect(readCode(code, verifier, { now: now + 1000, secret })).toEqual({ userId: 'user-1' })
  })

  it('an expired code is refused', () => {
    const code = signCode({ userId: 'user-1', challenge, now, secret })
    expect(readCode(code, verifier, { now: now + CODE_TTL_MS + 1, secret })).toBeNull()
    expect(readCode(code, verifier, { now: now + CODE_TTL_MS, secret })).toEqual({ userId: 'user-1' })
  })

  it('the wrong verifier is refused, so a code taken from the link alone is useless', () => {
    const code = signCode({ userId: 'user-1', challenge, now, secret })
    expect(readCode(code, 'w'.repeat(43), { now, secret })).toBeNull()
  })

  it('a code signed with another secret, or edited, is refused', () => {
    const code = signCode({ userId: 'user-1', challenge, now, secret: 'other' })
    expect(readCode(code, verifier, { now, secret })).toBeNull()
    const good = signCode({ userId: 'user-1', challenge, now, secret })
    const [body, sig] = good.split('.')
    const forged = Buffer.from(JSON.stringify({ u: 'admin-user', c: challenge, e: now + 99_999_999 })).toString('base64url')
    expect(readCode(`${forged}.${sig}`, verifier, { now, secret })).toBeNull()
    expect(readCode(`${body}.${sig}x`, verifier, { now, secret })).toBeNull()
  })

  it('garbage is refused without throwing', () => {
    for (const bad of [undefined, null, 5, '', '.', 'a.b.c', 'x'.repeat(2000), '{}.{}']) {
      expect(readCode(bad, verifier, { now, secret })).toBeNull()
    }
  })
})
