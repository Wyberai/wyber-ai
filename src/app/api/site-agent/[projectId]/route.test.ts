// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { extractActions } from '@/lib/agent-ready/extract'
import { buildActionManifest, serializeManifest } from '@/lib/agent-ready/manifest'

const PID = '11111111-2222-3333-4444-555555555555'
let stored: string | null = null
const jobs: unknown[] = []
let hits = new Map<string, number>()
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: async () => ({ storage: { from: () => ({ download: async () => ({ data: stored === null ? null : new Blob([stored]) }) }) } }) }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async (key: string, max: number) => { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return { allowed: n <= max } } }))
vi.mock('@/lib/app-connect/server', () => ({
  formsStore: () => ({
    project: async () => ({ id: PID, user_id: 'u1', name: 'Spoke', is_public: true, published_url: 'https://wyberai.com/app/spoke' }),
    choices: async () => ({ gmail: { on: true } }),
    ownerEmail: async () => 'owner@example.test',
  }),
  runJob: async (_o: string, job: unknown) => { jobs.push(job) },
  tellOwner: async () => true,
}))
vi.mock('@/lib/notifications/events', () => ({ announceEnquiry: async () => {} }))
import { POST, GET, OPTIONS } from './route'

const LIST = serializeManifest(buildActionManifest({
  projectId: PID, name: 'Spoke', url: 'https://wyberai.com/app/spoke', connected: true,
  actions: extractActions({ 'a.tsx': { content: '<h2>Get in touch</h2><form><input name="name" required /><input type="email" name="email" required /><textarea name="message"></textarea></form>' } }),
}))
const ctx = (id = PID) => ({ params: Promise.resolve({ projectId: id }) })
const post = (body: unknown, id = PID) => POST(new NextRequest(`http://x/api/site-agent/${id}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'x-forwarded-for': '9.9.9.9' } }), ctx(id))
const rpc = (method: string, params?: unknown) => ({ jsonrpc: '2.0', id: 1, method, params })

describe('/api/site-agent/{projectId}', () => {
  beforeEach(() => { stored = LIST; jobs.length = 0; hits = new Map() })

  it('lists the tools of a site and is open to assistants in any browser', async () => {
    const res = await post(rpc('tools/list'))
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    const j = await res.json()
    expect(j.result.tools.map((t: { name: string }) => t.name)).toEqual(['get-in-touch'])
  })

  it('sends a request for the person and reports that it was delivered', async () => {
    const res = await post(rpc('tools/call', { name: 'get-in-touch', arguments: { name: 'Asha', email: 'asha@example.test', message: 'Is the red bike in stock?' } }))
    const j = await res.json()
    expect(j.result.structuredContent.status).toBe('delivered')
    expect(j.result.isError).toBe(false)
    expect(jobs).toHaveLength(1)
    expect(JSON.stringify(jobs[0])).toContain('an AI assistant')
  })

  it('refuses a bad request with reasons and sends nothing', async () => {
    const j = await (await post(rpc('tools/call', { name: 'get-in-touch', arguments: { name: 'Asha', email: 'nope' } }))).json()
    expect(j.result.isError).toBe(true)
    expect(j.result.structuredContent.status).toBe('invalid')
    expect(jobs).toEqual([])
  })

  it('is 404 for a made-up address and for a site with no action list, 400 for broken JSON, 413 for a huge body', async () => {
    expect((await post(rpc('ping'), 'not-a-uuid')).status).toBe(404)
    stored = null
    expect((await post(rpc('ping'))).status).toBe(404)
    stored = LIST
    expect((await post('{nope')).status).toBe(400)
    expect((await post('x'.repeat(13_000))).status).toBe(413)
  })

  it('treats a damaged list as a server problem, not a crash', async () => {
    stored = '{not json'
    expect((await post(rpc('ping'))).status).toBe(500)
  })

  it('answers the browser preflight, and a plain GET is told to POST', async () => {
    expect((await OPTIONS()).status).toBe(204)
    expect((await GET()).status).toBe(405)
  })
})
