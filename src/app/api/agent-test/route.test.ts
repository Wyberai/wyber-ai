// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const PID = '11111111-2222-3333-4444-555555555555'
let user: { id: string } | null = { id: 'u1' }
let project: { id: string; user_id: string; published_url: string | null; is_public: boolean } | null = null
let allowed = true
const ran: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createServiceClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: project }) }) }) }) }),
}))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed }) }))
vi.mock('@/lib/agent-ready/bench', async orig => ({ ...(await orig<typeof import('@/lib/agent-ready/bench')>()), runBench: async (i: { base: string }) => { ran.push(i.base); return { site: i.base, ranAt: 'now', steps: [], summary: { passed: 0, failed: 0, warnings: 0, skipped: 0 }, verdict: 'ready' } } }))
import { POST } from './route'

const post = (body: unknown) => POST(new NextRequest('http://x/api/agent-test', { method: 'POST', body: JSON.stringify(body) }))

describe('/api/agent-test', () => {
  beforeEach(() => { user = { id: 'u1' }; project = { id: PID, user_id: 'u1', published_url: 'https://wyberai.com/app/spoke', is_public: true }; allowed = true; ran.length = 0 })

  it('runs the test on the owner’s own published site and returns the report with a plain-text copy', async () => {
    const res = await post({ projectId: PID })
    expect(res.status).toBe(200)
    const j = await res.json()
    expect(j.report.verdict).toBe('ready')
    expect(j.text).toMatch(/Agent test of https:\/\/wyberai.com\/app\/spoke/)
    expect(ran).toEqual(['https://wyberai.com/app/spoke'])
  })
  it('refuses a stranger, someone else’s site (as if it did not exist), a bad id, and a site that is not published', async () => {
    user = null
    expect((await post({ projectId: PID })).status).toBe(401)
    user = { id: 'someone-else' }
    expect((await post({ projectId: PID })).status).toBe(404)
    user = { id: 'u1' }
    expect((await post({ projectId: 'nope' })).status).toBe(400)
    project = { ...project!, is_public: false }
    expect((await post({ projectId: PID })).status).toBe(409)
    project = { ...project, is_public: true, published_url: null }
    expect((await post({ projectId: PID })).status).toBe(409)
    expect(ran).toEqual([])
  })
  it('only ever tests an address on wyberai.com/app, and keeps to a limit', async () => {
    project = { ...project!, published_url: 'https://evil.example/app/x' }
    expect((await post({ projectId: PID })).status).toBe(409)
    project = { ...project, published_url: 'https://wyberai.com/app/spoke' }
    allowed = false
    expect((await post({ projectId: PID })).status).toBe(429)
    expect(ran).toEqual([])
  })
})
