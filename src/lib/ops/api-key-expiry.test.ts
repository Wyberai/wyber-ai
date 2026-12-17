import { describe, expect, it } from 'vitest'
import { daysLeft, keysToWarn, type KeyRow } from './api-key-expiry'

const NOW = Date.parse('2026-12-11T12:00:00Z')
const iso = (days: number) => new Date(NOW + days * 86_400_000).toISOString()
const key = (id: string, over: Partial<KeyRow> = {}): KeyRow => ({ id, user_id: 'u', name: id, active: true, expires_at: iso(3), last_used_at: iso(-1), ...over })

describe('keysToWarn', () => {
  it('warns about a used key that expires within a week, soonest first', () => {
    const out = keysToWarn([key('later', { expires_at: iso(6) }), key('sooner', { expires_at: iso(1) })], NOW)
    expect(out.map(k => k.id)).toEqual(['sooner', 'later'])
  })
  it('leaves out keys with no expiry, already expired, far off, revoked or unused for a month', () => {
    const out = keysToWarn([
      key('none', { expires_at: null }), key('gone', { expires_at: iso(-1) }), key('far', { expires_at: iso(20) }),
      key('revoked', { active: false }), key('idle', { last_used_at: iso(-45) }), key('never', { last_used_at: null }), key('ok'),
    ], NOW)
    expect(out.map(k => k.id)).toEqual(['ok'])
  })
  it('counts days left, rounding up, never below zero', () => {
    expect(daysLeft(iso(2.2), NOW)).toBe(3)
    expect(daysLeft(iso(-1), NOW)).toBe(0)
  })
})
