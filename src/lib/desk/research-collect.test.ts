import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Admin } from './server'

const ask = vi.fn()
vi.mock('./continuum', () => ({ continuum: (...a: unknown[]) => ask(...a), continuumReady: () => false, verifyAddress: async () => 'valid' }))
const saved = vi.fn()
vi.mock('@/lib/crm/db', () => ({ loadContacts: async () => [], applyPlan: async (_a: unknown, p: { inserts: unknown[] }) => { saved(p.inserts); return { inserted: p.inserts.length, errors: [] } } }))

import { collectRuns } from './research'

const run = (over: Record<string, unknown> = {}) => ({ id: 1, source: 'finder', status: 'running', external_id: 'r1', note: null, created_at: new Date().toISOString(), query: { limit: 25, countries: ['India'] }, ...over })

function db(rows: Record<string, unknown>[]) {
  const updates: Record<string, unknown>[] = []
  const admin = {
    from: () => {
      const want: [string, unknown][] = []
      const q = {
        select: () => q, gte: () => q,
        eq: (k: string, v: unknown) => { want.push([k, v]); return q },
        limit: async () => ({ data: rows.filter(r => want.every(([k, v]) => r[k] === v)) }),
        update: (u: Record<string, unknown>) => ({ eq: async () => { updates.push(u); return { error: null } } }),
      }
      return q
    },
  } as unknown as Admin
  return { admin, updates }
}

const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })

describe('collecting a finder search', () => {
  beforeEach(() => { ask.mockReset(); saved.mockReset() })

  it('keeps a slow search waiting instead of losing it', async () => {
    ask.mockRejectedValue(timeout())
    const { admin, updates } = db([run()])
    await collectRuns(admin)
    expect(updates[0].status).toBe('running')
  })

  it('gives up after a day', async () => {
    ask.mockRejectedValue(timeout())
    const { admin, updates } = db([run({ created_at: new Date(Date.now() - 2 * 86_400_000).toISOString() })])
    await collectRuns(admin)
    expect(updates[0].status).toBe('failed')
  })

  it('brings in a search that had been marked failed by a timeout', async () => {
    ask.mockImplementation(async (_m: string, path: string) => path.includes('/status')
      ? { status: 'succeeded' }
      : { results: [{ firstName: 'Asha', lastName: 'Rao', email: 'asha@example.in', company: 'Rao Mills', companyDomain: 'example.in', phone: null }] })
    const { admin, updates } = db([run({ status: 'failed', note: 'The operation was aborted due to timeout' })])
    expect(await collectRuns(admin)).toBe(1)
    expect(saved.mock.calls[0][0][0]).toMatchObject({ name: 'Asha Rao', country: 'India', website: 'example.in' })
    expect(updates[0].status).toBe('done')
  })
})
