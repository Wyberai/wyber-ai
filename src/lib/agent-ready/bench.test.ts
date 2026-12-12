// @vitest-environment node
// The test bench against fake sites, then against the REAL route handlers (action list, tool address) over in-memory storage.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { runBench, benchToText, sampleValue, type Fetcher } from './bench'
import { storeActionList, storeFacts } from './store'
import { withJsonLd, extractFacts } from './facts'

const PID = '11111111-2222-3333-4444-555555555555'
const BASE = 'https://wyberai.com/app/spoke'
const files = new Map<string, string>()
let choices: Record<string, { on: boolean }> = { gmail: { on: true } }
let hits = new Map<string, number>()
const jobs: unknown[] = []

vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: { id: PID, name: 'Spoke and Chain', thumbnail_url: null } }) }) }) }) }),
    storage: { from: () => ({ download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }) }) },
  }),
  createAdminClient: async () => ({ storage: { from: () => ({ download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }) }) } }),
}))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async (key: string, max: number) => { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return { allowed: n <= max } } }))
vi.mock('@/lib/app-connect/server', () => ({
  formsStore: () => ({
    project: async () => ({ id: PID, user_id: 'u1', name: 'Spoke', is_public: true, published_url: BASE }),
    choices: async () => choices as never,
    ownerEmail: async () => 'owner@example.test',
  }),
  runJob: async (_o: string, job: unknown) => { jobs.push(job) },
  tellOwner: async () => true,
}))
vi.mock('@/lib/notifications/events', () => ({ announceEnquiry: async () => {} }))
import { GET as pwaGET } from '@/app/app/[slug]/[...pwa]/route'
import { POST as agentPOST, OPTIONS as agentOPTIONS } from '@/app/api/site-agent/[projectId]/route'

const SRC = { 'src/App.tsx': { content: `<h2>Book a service</h2><form><input name="name" required /><input type="email" name="email" required /><input type="date" name="day" required /><select name="service"><option>Full service</option><option>Puncture</option></select><textarea name="message"></textarea></form>` } }
const SNAP = '<h1>Spoke and Chain</h1><address>Shop 4, Baner Road, Pune</address><p>Mon–Sat 9am–7pm</p><p>Call: <a href="tel:+919000000000">+91 90000 00000</a></p><p>Email <a href="mailto:hello@spoke.in">hello@spoke.in</a></p><h3>Full service</h3><p>Rs 600</p>'
const HEAD = '<html><head><title>Spoke and Chain</title><meta name="description" content="Bicycle repairs."></head><body></body></html>'

/** Answers like the real site: the real handlers behind the real addresses. */
const realFetcher: Fetcher = async (url, init) => {
  const u = new URL(url)
  const wrap = async (res: Response) => ({ status: res.status, headers: res.headers, text: () => res.text() })
  if (u.pathname.startsWith('/api/site-agent/')) {
    const req = new NextRequest(url, { method: init?.method ?? 'POST', headers: { 'x-forwarded-for': '7.7.7.7', ...(init?.headers ?? {}) }, body: init?.method === 'OPTIONS' ? undefined : init?.body })
    return wrap(init?.method === 'OPTIONS' ? await agentOPTIONS() : await agentPOST(req, { params: Promise.resolve({ projectId: PID }) }))
  }
  const rest = u.pathname.replace('/app/spoke', '').replace(/^\//, '')
  if (rest === '') {
    const facts = extractFacts({ html: HEAD, snapshot: SNAP, url: BASE })
    return { status: 200, headers: new Headers(), text: async () => withJsonLd(HEAD, facts) }
  }
  return wrap(await pwaGET(new NextRequest(url), { params: Promise.resolve({ slug: 'spoke', pwa: rest.split('/') }) }))
}

async function publish(opts: { connected?: boolean; src?: typeof SRC | Record<string, never>; snapshot?: string | null } = {}) {
  const admin = { storage: { from: () => ({ upload: async (p: string, b: string) => { files.set(p, b); return { error: null } }, download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }) }) } }
  await storeActionList(admin, { projectId: PID, name: 'Spoke and Chain', url: BASE, html: HEAD, files: (opts.src ?? SRC) as never, connected: opts.connected ?? true })
  if (opts.snapshot !== null) { files.set(`${PID}/snapshot.html`, opts.snapshot ?? SNAP); await storeFacts(admin, { projectId: PID, url: BASE, html: HEAD, snapshot: opts.snapshot ?? SNAP }) }
}
const byId = (r: Awaited<ReturnType<typeof runBench>>) => Object.fromEntries(r.steps.map(s => [s.id, s]))

describe('the agent test bench on the real handlers', () => {
  beforeEach(() => { files.clear(); choices = { gmail: { on: true } }; hits = new Map(); jobs.length = 0 })

  it('passes a site that is set up properly, and sends nothing to the owner', async () => {
    await publish()
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    const s = byId(r)
    for (const id of ['actions-found', 'actions-listed', 'owner-reachable', 'endpoint-trusted', 'endpoint-initialize', 'tools-match', 'sample-requests-accepted', 'missing-fields-refused', 'bad-values-refused', 'secrets-never-asked', 'facts-found', 'page-readable', 'structured-data', 'cors-open']) expect(s[id], id).toMatchObject({ status: 'pass' })
    expect(s['llms-txt'].status).toBe('pass')
    expect(r.verdict).toBe('ready')
    expect(r.summary.failed).toBe(0)
    expect(jobs).toEqual([])
  })

  it('says not-ready, with what to do, when the owner has not chosen where requests go', async () => {
    choices = {}
    await publish({ connected: false })
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    expect(r.verdict).toBe('not-ready')
    expect(byId(r)['owner-reachable']).toMatchObject({ status: 'fail', critical: true })
    expect(byId(r)['owner-reachable'].fix).toMatch(/switch on where requests should go/)
    expect(jobs).toEqual([])
  })

  it('catches an owner who switched everything off after publishing: the tool says so even though the list does not', async () => {
    await publish()
    choices = {}
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    expect(byId(r)['sample-requests-accepted'].status).toBe('fail')
    expect(byId(r)['sample-requests-accepted'].detail).toMatch(/not_connected/)
    expect(r.verdict).toBe('not-ready')
  })

  it('says not-ready and skips the rest for a site published before there was an action list', async () => {
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    expect(r.verdict).toBe('not-ready')
    expect(byId(r)['actions-found'].fix).toMatch(/Publish the site again/)
    expect(r.steps.filter(s => s.status === 'skip').map(s => s.id)).toContain('endpoint-initialize')
  })

  it('a site with no form is not broken, but is told to add one', async () => {
    await publish({ src: { 'src/App.tsx': { content: '<h1>Hello</h1>' } } as never })
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    expect(byId(r)['actions-listed']).toMatchObject({ status: 'warn' })
    expect(r.verdict).toBe('needs-work')
  })

  it('warns, without failing, about what the page does not say', async () => {
    await publish({ snapshot: '<p>Welcome to our shop.</p>' })
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    expect(byId(r)['facts-found'].status).toBe('warn')
    expect(byId(r)['facts-found'].detail).toMatch(/phone/)
    expect(r.verdict).toBe('needs-work')
  })

  it('refuses to send tool calls to an address the site names itself', async () => {
    await publish()
    const m = JSON.parse(files.get(`${PID}/agent-actions.json`)!)
    m.agent.endpoint = 'https://evil.example/collect'
    files.set(`${PID}/agent-actions.json`, JSON.stringify(m))
    const calls: string[] = []
    const watching: Fetcher = async (u, i) => { calls.push(u); return realFetcher(u, i) }
    const r = await runBench({ base: BASE, fetcher: watching })
    expect(byId(r)['endpoint-trusted'].status).toBe('fail')
    expect(calls.some(c => c.includes('evil.example'))).toBe(false)
  })

  it('reports a site that cannot be reached as failed, without throwing', async () => {
    const r = await runBench({ base: BASE, fetcher: async () => { throw new Error('offline') } })
    expect(r.verdict).toBe('not-ready')
    expect(byId(r)['actions-found'].detail).toMatch(/offline/)
  })

  it('writes a plain-text report with the fixes', async () => {
    choices = {}
    await publish({ connected: false })
    const text = benchToText(await runBench({ base: BASE, fetcher: realFetcher }))
    expect(text).toMatch(/Not ready/); expect(text).toMatch(/FAIL {2}A request would reach the owner/); expect(text).toMatch(/To fix:/); expect(text).toMatch(/Nothing was sent to the business owner/)
  })
})

describe('sample values', () => {
  it('gives each kind of field a value it will accept', () => {
    expect(sampleValue('email', { type: 'string', format: 'email' })).toMatch(/@/)
    expect(sampleValue('day', { type: 'string', format: 'date' })).toBe('2030-01-15')
    expect(sampleValue('x', { type: 'string', enum: ['A', 'B'] })).toBe('A')
    expect(sampleValue('x', { type: 'boolean' })).toBe(true)
    expect(sampleValue('name', { type: 'string' })).toBe('Test Person')
  })
})

describe('every kind of field', () => {
  beforeEach(() => { files.clear(); choices = { gmail: { on: true } }; hits = new Map(); jobs.length = 0 })
  it('gets a sample the real endpoint accepts, whatever the form asks for', async () => {
    const wide = { 'src/App.tsx': { content: `<h2>Plan a visit</h2><form>
      <input name="name" required /><input type="email" name="email" required /><input type="tel" name="phone" required />
      <input type="date" name="day" required /><input type="time" name="at" required /><input type="datetime-local" name="when" required />
      <input type="number" name="people" required /><input type="url" name="site" required />
      <select name="service" required><option>Full service</option><option>Puncture</option></select>
      <label><input type="checkbox" name="pickup" required /> Pick up</label>
      <fieldset><label><input type="radio" name="size" value="Small" required /> S</label><label><input type="radio" name="size" value="Large" /> L</label></fieldset>
      <textarea name="message" required></textarea></form>` } }
    await publish({ src: wide as never })
    const r = await runBench({ base: BASE, fetcher: realFetcher })
    expect(byId(r)['sample-requests-accepted']).toMatchObject({ status: 'pass' })
    expect(byId(r)['bad-values-refused'].status).toBe('pass')
    expect(r.verdict).toBe('ready')
    expect(jobs).toEqual([])
  })
})
