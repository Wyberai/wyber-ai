import { describe, it, expect } from 'vitest'
import { isAppUser } from './rules'

describe('app users are not sales leads', () => {
  const base = { source: 'signup_built', stage: 'new', enquired_at: null }

  it('leaves a signup who asked for nothing out of sales work', () => {
    expect(isAppUser(base)).toBe(true)
    expect(isAppUser({ ...base, source: 'signup' })).toBe(true)
  })

  it('counts them as a lead once they get in touch or are moved on', () => {
    expect(isAppUser({ ...base, enquired_at: '2026-12-30T10:00:00Z' })).toBe(false)
    expect(isAppUser({ ...base, stage: 'contacted' })).toBe(false)
  })

  it('never hides leads from other places', () => {
    expect(isAppUser({ ...base, source: 'consult' })).toBe(false)
    expect(isAppUser({ ...base, source: 'upload' })).toBe(false)
  })
})
