// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from './route'

const h = vi.hoisted(() => ({ make: vi.fn(), bill: vi.fn(), cached: vi.fn() }))
vi.mock('@/lib/supabase/server', () => {
  const from = () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { id: 'p', plan: 'free' } }) }) }) })
  return { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) }, from }), createServiceClient: () => ({}) }
})
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: true }) }))
vi.mock('@/lib/generate-image-persist', () => ({ generateAndPersistImage: h.make, billBuildImage: h.bill, cachedImageUrl: h.cached, buildImageQuality: () => 'medium' }))

const pictures = (n: number) => Array.from({ length: n }, (_, i) => ({ token: `t${i}`, prompt: `p${i}`, ratio: '1024x1024' }))
const post = (n: number) => {
  return POST(new NextRequest('https://x.test/a', { method: 'POST', body: JSON.stringify({ projectId: 'p', directives: pictures(n) }) }))
}
const made = (ms: number) => new Promise(done => setTimeout(() => done({ url: 'https://cdn.test/x.png', wasGenerated: true }), ms))

describe('pictures for a preview', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubEnv('OPENAI_API_KEY', 'k'); h.make.mockReset(); h.bill.mockReset(); h.cached.mockReset().mockResolvedValue(null) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

  const run = async (n: number) => {
    const answer = post(n)
    await vi.advanceTimersByTimeAsync(101_000)
    const res = await answer
    return { status: res.status, ...(await res.json()) }
  }

  it('answers in time when some never come back, and charges only for what it sends', async () => {
    h.make.mockImplementation((_a: unknown, prompt: string) => (prompt === 'p0' || prompt === 'p1' ? made(20_000) : new Promise(() => {})))
    const res = await run(5)
    expect(res.status).toBe(200)
    expect(Object.keys(res.urls)).toEqual(['t0', 't1'])
    expect(res.reason).toBe('unfinished')
    expect(h.bill).toHaveBeenCalledTimes(2)
  })

  it('charges nothing when none arrive', async () => {
    h.make.mockImplementation(() => new Promise(() => {}))
    expect((await run(5)).urls).toEqual({})
    expect(h.bill).not.toHaveBeenCalled()
  })

  it('does not charge for one that finishes after the answer has gone', async () => {
    h.make.mockImplementation(() => made(110_000))
    await run(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(h.bill).not.toHaveBeenCalled()
  })

  it('starts no new picture late, and leaves the rest to be asked for again', async () => {
    h.make.mockImplementation(() => made(45_000))
    const res = await run(8)
    expect(h.make).toHaveBeenCalledTimes(6)
    expect(Object.keys(res.urls)).toHaveLength(6)
    expect(res.reason).toBe('unfinished')
  })

  it('hands over pictures already made without charging', async () => {
    h.cached.mockResolvedValue('https://cdn.test/old.png')
    const res = await run(3)
    expect(Object.keys(res.urls)).toHaveLength(3)
    expect(res.reason).toBeUndefined()
    expect(h.make).not.toHaveBeenCalled()
    expect(h.bill).not.toHaveBeenCalled()
  })
})
