// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { extractActions } from '@/lib/agent-ready/extract'
import { buildActionManifest, serializeManifest } from '@/lib/agent-ready/manifest'
import { extractFacts } from '@/lib/agent-ready/facts'
import { seal } from '@/lib/agent-ready/concierge/token'
import type { ModelCaller } from '@/lib/agent-ready/concierge/engine'

const PID = '11111111-2222-3333-4444-555555555555'
const SECRET = 'a-long-enough-test-secret-value'
const files = new Map<string, string>()
let hits = new Map<string, number>()
const jobs: unknown[] = []
let choices: Record<string, { on: boolean }> = { gmail: { on: true } }
let model: ModelCaller | null = null
const asked: unknown[] = []
let paid = true
vi.mock('@/lib/agent-ready/concierge/plan', () => ({ ownerIsPaid: async () => paid }))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: async () => ({ storage: { from: () => ({ download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }), upload: async (p: string, b: string) => { files.set(p, b); return { error: null } } }) } }) }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async (key: string, max: number) => { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return { allowed: n <= max } } }))
vi.mock('@/lib/app-connect/server', () => ({
  formsStore: () => ({ project: async () => ({ id: PID, user_id: 'u1', name: 'Spoke', is_public: true, published_url: 'https://wyberai.com/app/spoke' }), choices: async () => choices as never, ownerEmail: async () => 'o@example.test' }),
  runJob: async (_o: string, job: unknown) => { jobs.push(job) }, tellOwner: async () => true,
}))
vi.mock('@/lib/notifications/events', () => ({ announceEnquiry: async () => {} }))
vi.mock('@/lib/agent-ready/concierge/model', () => ({ anthropicModel: () => (model ? async (r: never) => { asked.push(r); return model!(r) } : null) }))
import { POST, OPTIONS, TURNS_PER_VISITOR, VIA_SITE_ASSISTANT } from './route'

const SNAP = '<h1>Spoke and Chain</h1><p>Call: <a href="tel:+919000000000">+91 90000 00000</a></p><h3>Full service</h3><p>Rs 600</p>'
const FILES = { 'a.tsx': { content: '<h2>Book a service</h2><form><input name="name" required /><input type="email" name="email" required /></form>' } }
const post = (body: unknown, id = PID) => POST(new NextRequest(`http://x/api/site-concierge/${id}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'x-forwarded-for': '8.8.8.8' } }), { params: Promise.resolve({ projectId: id }) })
const GOOD_TOKEN = () => seal({ projectId: PID, action: 'book-a-service', fields: { name: 'Asha', email: 'asha@example.test' } }, SECRET)

describe('/api/site-concierge/{projectId}', () => {
  beforeEach(() => {
    paid = true; files.clear(); hits = new Map(); jobs.length = 0; asked.length = 0; choices = { gmail: { on: true } }
    vi.stubEnv('SITE_CONCIERGE', 'on'); vi.stubEnv('SITE_CONCIERGE_SECRET', SECRET)
    const facts = extractFacts({ html: '<title>Spoke and Chain</title>', snapshot: SNAP, url: 'https://wyberai.com/app/spoke' })
    files.set(`${PID}/business-facts.json`, JSON.stringify(facts))
    files.set(`${PID}/agent-actions.json`, serializeManifest(buildActionManifest({ projectId: PID, name: 'Spoke and Chain', url: 'https://wyberai.com/app/spoke', actions: extractActions(FILES), connected: true })))
    files.set(`${PID}/snapshot.html`, SNAP)
    files.set(`${PID}/concierge.json`, JSON.stringify({ enabled: true, dailyTurns: 20, greeting: '' }))
    model = async () => ({ content: [{ type: 'text', text: 'A full service is Rs 600.' }] })
  })
  afterEach(() => vi.unstubAllEnvs())

  it('is not there at all unless the platform has it on, the owner has it on, and the address is real', async () => {
    vi.stubEnv('SITE_CONCIERGE', 'off')
    expect((await post({ messages: [] })).status).toBe(404)
    vi.stubEnv('SITE_CONCIERGE', 'on'); vi.stubEnv('SITE_CONCIERGE_SECRET', 'short')
    expect((await post({ messages: [] })).status).toBe(404)
    vi.stubEnv('SITE_CONCIERGE_SECRET', SECRET)
    files.set(`${PID}/concierge.json`, JSON.stringify({ enabled: false }))
    expect((await post({ messages: [] })).status).toBe(404)
    files.delete(`${PID}/concierge.json`)
    expect((await post({ messages: [] })).status).toBe(404)
    expect((await post({ messages: [] }, 'nope')).status).toBe(404)
    expect(asked).toEqual([])
  })

  it('answers a visitor from what the site says, with open access for the widget', async () => {
    const res = await post({ messages: [{ role: 'user', content: 'How much is a full service?' }] })
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect((await res.json()).reply).toBe('A full service is Rs 600.')
    expect(JSON.stringify(asked[0])).toContain('Price: Full service: 600 INR')
  })

  it('turns a prepared request into a summary and a token, and sends nothing until the visitor confirms', async () => {
    let n = 0
    model = async () => (n++ === 0 ? { content: [{ type: 'tool_use', id: 't1', name: 'prepare_request', input: { action: 'book-a-service', fields: { name: 'Asha', email: 'asha@example.test' } } }] } : { content: [{ type: 'text', text: 'Check it and press Send.' }] })
    const j = await (await post({ messages: [{ role: 'user', content: 'Book me, Asha, asha@example.test' }] })).json()
    expect(j.pending.summary).toEqual([{ label: 'name', value: 'Asha' }, { label: 'email', value: 'asha@example.test' }])
    expect(jobs).toEqual([])
    const sent = await (await post({ confirm: j.pending.token })).json()
    expect(sent.result.status).toBe('delivered')
    expect(sent.result.message).toMatch(/not a confirmed booking/)
    expect(jobs).toHaveLength(1)
    expect(JSON.stringify(jobs[0])).toContain(VIA_SITE_ASSISTANT)
  })

  it('refuses a made-up, changed, expired or other-site Send, and does not send twice', async () => {
    expect((await (await post({ confirm: 'forged.token' })).json()).result.status).toBe('invalid')
    expect((await (await post({ confirm: seal({ projectId: PID, action: 'x', fields: {} }, 'wrong-secret-wrong-secret') })).json()).result.status).toBe('invalid')
    expect((await (await post({ confirm: seal({ projectId: 'another', action: 'book-a-service', fields: { name: 'A', email: 'a@b.test' } }, SECRET) })).json()).result.status).toBe('invalid')
    expect((await (await post({ confirm: seal({ projectId: PID, action: 'book-a-service', fields: { name: 'A', email: 'a@b.test' } }, SECRET, 1) })).json()).result.message).toMatch(/took too long/)
    expect((await (await post({ confirm: GOOD_TOKEN() })).json()).result.status).toBe('delivered')
    expect((await (await post({ confirm: GOOD_TOKEN() })).json()).result.status).toBe('duplicate')
    expect(jobs).toHaveLength(1)
  })

  it('tells the visitor plainly when the owner switched off where requests go', async () => {
    choices = {}
    const r = await (await post({ confirm: GOOD_TOKEN() })).json()
    expect(r.result.status).toBe('not_connected')
    expect(jobs).toEqual([])
  })

  it('keeps to a limit per visitor and per day, and gives the contact details when the day is used up', async () => {
    for (let i = 0; i < TURNS_PER_VISITOR.max; i++) expect((await post({ messages: [{ role: 'user', content: 'hi ' + i }] })).status).toBe(200)
    expect((await post({ messages: [{ role: 'user', content: 'again' }] })).status).toBe(429)
    hits = new Map()
    files.set(`${PID}/concierge.json`, JSON.stringify({ enabled: true, dailyTurns: 10 }))
    for (let i = 0; i < 10; i++) await post({ messages: [{ role: 'user', content: 'q' + i }] })
    const over = await post({ messages: [{ role: 'user', content: 'one more' }] })
    expect(over.status).toBe(429)
    expect((await over.json()).reply).toMatch(/Phone: \+919000000000/)
  })

  it('rejects junk, big bodies and a missing model, and answers the browser preflight', async () => {
    expect((await post('{nope')).status).toBe(400)
    expect((await post('x'.repeat(9000))).status).toBe(413)
    model = null
    expect((await post({ messages: [{ role: 'user', content: 'hi' }] })).status).toBe(503)
    expect((await OPTIONS()).status).toBe(204)
  })
})

describe('the pilot: paid plans only, counted, cached', () => {
  beforeEach(() => {
    paid = true; files.clear(); hits = new Map(); jobs.length = 0; asked.length = 0; choices = { gmail: { on: true } }
    vi.stubEnv('SITE_CONCIERGE', 'on'); vi.stubEnv('SITE_CONCIERGE_SECRET', SECRET)
    files.set(`${PID}/business-facts.json`, JSON.stringify(extractFacts({ html: '<title>Spoke</title>', snapshot: SNAP, url: 'https://wyberai.com/app/spoke' })))
    files.set(`${PID}/agent-actions.json`, serializeManifest(buildActionManifest({ projectId: PID, name: 'Spoke', url: 'https://wyberai.com/app/spoke', actions: extractActions(FILES), connected: true })))
    files.set(`${PID}/concierge.json`, JSON.stringify({ enabled: true, dailyTurns: 20 }))
    model = async () => ({ content: [{ type: 'text', text: 'Rs 600.' }], usage: { input: 2000, output: 30, cacheRead: 1800 } } as never)
  })
  afterEach(() => vi.unstubAllEnvs())

  it('is not there for the free plan, and never calls the model for it', async () => {
    paid = false
    expect((await post({ messages: [{ role: 'user', content: 'hi' }] })).status).toBe(404)
    expect((await post({ confirm: GOOD_TOKEN() })).status).toBe(404)
    expect(asked).toEqual([])
    expect(jobs).toEqual([])
  })
  it('counts replies and what they used, never shows the visitor the counts, and counts sent requests', async () => {
    const res = await (await post({ messages: [{ role: 'user', content: 'How much?' }] })).json()
    expect(res.usage).toBeUndefined()
    await post({ messages: [{ role: 'user', content: 'And a puncture?' }] })
    await post({ confirm: GOOD_TOKEN() })
    const u = JSON.parse(files.get(`${PID}/concierge-usage.json`)!)
    expect(u).toMatchObject({ replies: 2, inputTokens: 4000, outputTokens: 60, cacheReadTokens: 3600, requestsSent: 1, today: { replies: 2 } })
  })
})
