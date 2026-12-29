import { describe, expect, it } from 'vitest'
import { kindOf, spentBy, summarise, type UsageRow } from './credit-summary'

const row = (reason: string, before: number | null, after: number | null, amount = 0): UsageRow =>
  ({ reason, credits_before: before, credits_after: after, amount, created_at: '2026-01-02T10:00:00Z' })

describe('where the credits went', () => {
  it('reads the direction from the balances, whatever sign was stored', () => {
    expect(spentBy(row('small-edit', 100, 92, 8))).toBe(8)
    expect(spentBy(row('refund:small-edit', 92, 100, -8))).toBe(-8)
    expect(spentBy(row('image-generate', null, null, 1))).toBe(1)
  })

  it('adds up by kind, with refunds taken off', () => {
    const s = summarise([row('web-build', 100, 70, 30), row('small-edit', 70, 62, 8), row('refund:small-edit', 62, 70, -8), row('free-pass', 0, 0)])
    expect(s.spent).toBe(38)
    expect(s.givenBack).toBe(8)
    expect(s.byKind).toEqual([{ label: 'Building apps', credits: 30 }])
    expect(s.byDay).toEqual([{ label: '2026-01-02', credits: 30 }])
  })

  it('names a kind for anything', () => {
    expect(kindOf('something-new')).toBe('Other')
    expect(kindOf('website-build')).toBe('Building apps')
    expect(kindOf('social-picture')).toBe('Marketing')
    expect(kindOf('refund:extra-live-site')).toBe('Extra live sites')
  })
})
