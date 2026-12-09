import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'

// Addresses that were open to anyone: other people's data, and paid services. Strangers must be refused before any
// database or outside service is touched.

vi.hoisted(() => { process.env.MCP_INTERNAL_SECRET = 'test-internal-secret'; process.env.ADMIN_EMAILS = 'admin@x.test'; process.env.SCREENSHOTONE_KEY = 'k' })

let user: { id: string; email: string } | null = null
const touched: string[] = []
const updates: Record<string, unknown>[] = []
vi.mock('@/lib/supabase/server', () => {
  const db = () => ({
    from: (table: string) => {
      touched.push(`db:${table}`)
      return {
        select: () => ({ order: async () => ({ data: [{ id: 'e', email: 'person@x.test' }], error: null }) }),
        update: (patch: Record<string, unknown>) => { updates.push(patch); return { eq: async () => ({ error: null }) } },
        insert: async () => ({ error: null }),
      }
    },
    storage: { from: () => ({ upload: async () => { touched.push('storage'); return { error: null } }, getPublicUrl: () => ({ data: { publicUrl: 'u' } }) }) },
  })
  return { createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) }, ...db() }), createServiceClient: () => db(), createAdminClient: async () => db() }
})
vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({ messages: { create: async () => { touched.push('ai'); return { content: [{ type: 'text', text: '{}' }] } } } }) }))
vi.mock('@/lib/audio-gen', () => ({ generateWithElevenLabs: async () => { touched.push('voice'); return Buffer.from('a') }, generateWithOpenAiTts: async () => { touched.push('voice'); return Buffer.from('a') } }))

beforeEach(() => {
  user = null; touched.length = 0; updates.length = 0
  vi.stubGlobal('fetch', async (u: string) => { touched.push(`fetch:${new URL(u).hostname}`); return new Response(JSON.stringify({ screenshot_url: 's' })) })
})
afterEach(() => vi.unstubAllGlobals())

const request = (method: string, body?: unknown, headers: Record<string, string> = {}) => new NextRequest('https://x.test/a', { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
const SECRET = { 'X-Scheduler-User-Id': 'u1', 'X-Scheduler-Secret': 'test-internal-secret' }
// Everything a stranger can make up.
const FAKES: Record<string, string>[] = [{}, { 'X-Internal-User-Id': 'anything' }, { 'X-Scheduler-User-Id': 'u1' }, { 'X-Scheduler-User-Id': 'u1', 'X-Scheduler-Secret': 'guess' }, { 'X-Scheduler-Secret': 'test-internal-secret' }]

describe('AI employee browser and voice', () => {
  it.each(FAKES)('refuse a stranger sending %j', async headers => {
    const browser = await (await import('./ai-employees/browser/route')).POST(request('POST', { action: 'extract_structured', url: 'https://example.com' }, headers))
    const voice = await (await import('./ai-employees/voice/route')).POST(request('POST', { text: 'hello' }, headers))
    expect([browser.status, voice.status]).toEqual([401, 401])
    expect(touched).toEqual([])
  })
  it('a signed-in person cannot use the voice path that charges nothing', async () => {
    user = { id: 'u', email: 'u@x.test' }
    expect((await (await import('./ai-employees/voice/route')).POST(request('POST', { text: 'hello' }))).status).toBe(401)
    expect(touched).toEqual([])
  })
  it('still work for our own run engine', async () => {
    const browser = await (await import('./ai-employees/browser/route')).POST(request('POST', { action: 'navigate', url: 'https://example.com' }, SECRET))
    expect(browser.status).toBe(200)
    process.env.OPENAI_API_KEY = 'k'
    const voice = await (await import('./ai-employees/voice/route')).POST(request('POST', { text: 'hello' }, SECRET))
    expect(voice.status).toBe(200)
  })
  it('the run engine sends the secret to both, and no longer the plain id', () => {
    const engine = fs.readFileSync('src/lib/ai-employees/run-engine.ts', 'utf8')
    expect(engine.match(/\.\.\.internalCallHeaders\(userId\)/g)).toHaveLength(2)
    for (const tool of ['voice', 'browser']) {
      const call = engine.slice(engine.indexOf(`/api/ai-employees/${tool}\``)).slice(0, 220)
      expect(call).toContain('...internalCallHeaders(userId)')
    }
  })
  it('no address anywhere takes a plain user id header as proof', () => {
    const routes = (fs.readdirSync('src/app', { recursive: true }) as string[]).filter(f => /route\.ts$/.test(f)).map(f => path.join('src/app', f))
    const trusting = routes.filter(f => /headers\.get\(\s*['"]x-internal-user-id/i.test(fs.readFileSync(f, 'utf8')))
    expect(trusting).toEqual([])
  })
})

describe('Vibe Cup admin', () => {
  const load = () => import('./admin/vibe-cup/entries/route')
  it.each([['signed out', null], ['an ordinary user', { id: 'u', email: 'u@x.test' }]] as const)('refuses %s, reading and writing', async (_n, who) => {
    user = who
    const route = await load()
    expect((await route.GET()).status).toBe(403)
    expect((await route.PATCH(request('PATCH', { id: 'e', is_approved: true }))).status).toBe(403)
    expect(touched).toEqual([])
  })
  it('lets an admin list and approve, changing only the two allowed fields', async () => {
    user = { id: 'a', email: 'admin@x.test' }
    const route = await load()
    expect((await route.GET()).status).toBe(200)
    await route.PATCH(request('PATCH', { id: 'e', is_approved: true, award: null, vote_count: 9999, email: 'changed@x.test' }))
    expect(updates).toEqual([{ is_approved: true, award: null }])
    expect((await route.PATCH(request('PATCH', { id: 'e', vote_count: 9999 }))).status).toBe(400)
  })
})

describe('paid AI and screenshots', () => {
  const gen = async () => (await (await import('./supabase-gen/route')).POST(request('POST', { projectDescription: 'x', files: {}, framework: 'react' }))).status
  const shot = async (url = 'https://example.com') => (await (await import('./screenshot/route')).POST(request('POST', { url }))).status
  it('refuse a signed-out caller before spending anything', async () => {
    expect([await gen(), await shot()]).toEqual([401, 401])
    expect(touched).toEqual([])
  })
  it('limit how often one user can call', async () => {
    user = { id: 'heavy', email: 'h@x.test' }
    const ai: number[] = [], shots: number[] = []
    for (let i = 0; i < 7; i++) ai.push(await gen())
    for (let i = 0; i < 12; i++) shots.push(await shot())
    expect(ai.filter(s => s === 200)).toHaveLength(5)
    expect(shots.filter(s => s === 200)).toHaveLength(10)
    expect([ai.at(-1), shots.at(-1)]).toEqual([429, 429])
  })
  it('will not screenshot an internal address', async () => {
    user = { id: 'other', email: 'o@x.test' }
    expect(await shot('http://169.254.169.254/latest')).toBe(400)
    expect(touched).toEqual([])
  })
})
