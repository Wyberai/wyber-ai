import { afterEach, describe, expect, it, vi } from 'vitest'
import { projectFromTrustToken, trustChecks, trustToken } from './trust-link'

const id = '0b298b13-8d72-470e-8434-81247ab34072'
afterEach(() => vi.unstubAllEnvs())

describe('the safety-check address', () => {
  it('opens only the project it was made for', () => {
    vi.stubEnv('TRUST_PAGE_SECRET', 'a-long-enough-secret-value')
    const token = trustToken(id)
    expect(projectFromTrustToken(token)).toBe(id)
    expect(projectFromTrustToken(token.replace('0b29', '1b29'))).toBeNull()
    expect(projectFromTrustToken(`${token}x`)).toBeNull()
    expect(projectFromTrustToken(id)).toBeNull()
    vi.stubEnv('TRUST_PAGE_SECRET', '')
    expect(projectFromTrustToken(token)).toBeNull()
  })

  it('says what passed, what needs attention and what was never checked, and nothing more', () => {
    const results = (i: Parameters<typeof trustChecks>[0]) => trustChecks(i).map(c => c.result)
    expect(results({ keysFound: 0 })).toEqual(['passed', 'not checked'])
    expect(results({ keysFound: 2, scan: { critical_count: 1, reachable: true, created_at: '2026-12-30T10:00:00Z' } })).toEqual(['attention', 'attention'])
    expect(results({ keysFound: 0, scan: { critical_count: 0, reachable: false, created_at: '2026-12-30T10:00:00Z' } })).toEqual(['passed', 'not checked'])
  })
})
