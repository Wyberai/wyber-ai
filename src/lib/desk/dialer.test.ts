import { describe, it, expect } from 'vitest'
import { dialable, dialQueue, marketNow } from './dialer'

// Tuesday 29 Dec 2026, 07:00 UTC: 11:00 in Dubai, 12:30 in India, 02:00 in New York.
const now = new Date('2026-12-29T07:00:00Z')
const lead = (id: string, extra: Record<string, unknown> = {}) => ({ id, stage: 'new' as const, tags: [] as string[], phone: '+971501234567', country: null as string | null, next_action_at: null as string | null, tries: 0, today: 0, lastAt: null as string | null, lastOutcome: null as string | null, ...extra })

describe('numbers', () => {
  it('reads the country from the code, or from the lead when the number is local', () => {
    expect(dialable('+971 50 123 4567')).toEqual({ number: '+971501234567', market: 'AE' })
    expect(dialable('0501234567', 'United Arab Emirates')).toEqual({ number: '+971501234567', market: 'AE' })
    expect(dialable('971501234567', 'UAE')).toEqual({ number: '+971501234567', market: 'AE' })
    expect(dialable('98765 43210', 'India')).toEqual({ number: '+919876543210', market: 'IN' })
    expect(dialable('9123456789', 'India')).toEqual({ number: '+919123456789', market: 'IN' })
    expect(dialable('(415) 555-0100', 'USA')).toEqual({ number: '+14155550100', market: 'US' })
    expect(dialable('0501234567')).toBeNull()
    expect(dialable('+44 20 7946 0958')).toBeNull()
  })
})

describe('calling hours', () => {
  it('follows each market clock and its working days', () => {
    expect(marketNow('AE', now)).toEqual({ open: true, time: '11:00' })
    expect(marketNow('IN', now).open).toBe(true)
    expect(marketNow('US', now).open).toBe(false)
    expect(marketNow('AE', new Date('2027-01-03T07:00:00Z')).open).toBe(false) // Sunday
    expect(marketNow('AE', new Date('2026-12-29T14:00:00Z')).open).toBe(false) // 6pm
  })
})

describe('who is next', () => {
  const ids = (leads: ReturnType<typeof lead>[]) => dialQueue(leads, now).map(l => l.id)
  it('leaves out closed markets, unknown countries, do-not-call and anyone rung twice today', () => {
    expect(ids([lead('ok'), lead('us', { phone: '+14155550100' }), lead('unknown', { phone: '0501234567' }), lead('dnc', { tags: ['do-not-contact'] }), lead('tired', { today: 2, next_action_at: '2026-12-29T05:00:00Z' })])).toEqual(['ok'])
  })
  it('brings back people who did not pick up on an earlier day, but not for ever', () => {
    const missed = { tries: 2, lastOutcome: 'no_answer', lastAt: '2026-12-28T07:00:00Z' }
    expect(dialQueue([lead('again', missed)], now)[0].why).toBe('retry')
    expect(ids([lead('soon', { ...missed, lastAt: '2026-12-29T05:00:00Z' }), lead('gaveup', { ...missed, tries: 6 }), lead('spoke', { ...missed, lastOutcome: 'connected' })])).toEqual([])
  })
})
