// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { creditsFor } from './pricing'
import { priceOf, mediaPrompt, priceList } from './media'
import { cleanWatch, nextCheck, toFindings } from './competitors'
import { cleanCards, cleanProfile, mergeCards, obey, pageWords, suggestSystem, toCards } from './studio'
import { mediaUrlIn, promptInput } from './own-tools'

const h = vi.hoisted(() => ({
  credits: 500,
  row: null as Record<string, unknown> | null,
  rpc: vi.fn(),
  start: vi.fn(),
  check: vi.fn(),
  ask: vi.fn(),
  searched: [] as string[],
}))

vi.mock('@/lib/supabase/server', () => {
  const table = (name: string) => {
    const chain: Record<string, unknown> = {}
    const self = () => chain
    Object.assign(chain, {
      select: self, eq: self, limit: self,
      single: async () => ({ data: name === 'profiles' ? { credits: h.credits } : null }),
      maybeSingle: async () => ({ data: name === 'social_studio' || name === 'competitor_watch' ? h.row : { subdomain: 'shop' }, error: null }),
      insert: async () => ({}),
      update: (v: Record<string, unknown>) => { h.row = { ...h.row, ...v }; return { eq: async () => ({ error: null }) } },
      upsert: async (v: Record<string, unknown>) => { h.row = { ...h.row, ...v }; return { error: null } },
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
    })
    return chain
  }
  return {
    createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }),
    createAdminClient: async () => ({
      rpc: h.rpc, from: table,
      storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: (p: string) => ({ data: { publicUrl: `https://files.test/${p}` } }) }) },
    }),
  }
})
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => true }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: true }) }))
vi.mock('@/lib/ai-allowance', () => ({ overAiAllowance: async () => null }))
vi.mock('@/lib/video-tools/providers', async o => ({ ...(await o<typeof import('@/lib/video-tools/providers')>()), startVideo: h.start, checkVideo: h.check }))
vi.mock('@/lib/ai-usage', async o => ({ ...(await o<typeof import('@/lib/ai-usage')>()), createAnthropic: () => ({ messages: { create: h.ask } }) }))
vi.mock('@/lib/mcp-client/guarded-fetch', async o => ({ ...(await o<typeof import('@/lib/mcp-client/guarded-fetch')>()), guardedFetch: async () => new Response('<p>hi</p>') }))

const post = async (route: 'media' | 'studio' | 'competitors', body: Record<string, unknown>) => {
  const mod = route === 'media' ? await import('../../app/api/social/media/route') : route === 'studio' ? await import('../../app/api/social/studio/route') : await import('../../app/api/social/competitors/route')
  return mod.POST(new NextRequest('https://x.test/a', { method: 'POST', body: JSON.stringify({ projectId: 'p1', ...body }) }))
}
const taken = () => h.rpc.mock.calls.filter(c => c[0] === 'deduct_credits').map(c => c[1].p_amount)
const returned = () => h.rpc.mock.calls.filter(c => c[0] === 'adjust_credits').map(c => c[1].p_delta)
const card = { id: 'c1', status: 'suggested', network: 'x', text: 'Fresh sweets today', at: '' }
const reply = (name: string, input: unknown, searches = 0) => ({
  stop_reason: 'tool_use', usage: { input_tokens: 2000, output_tokens: 500, server_tool_use: { web_search_requests: searches } },
  content: [{ type: 'web_search_tool_result', content: h.searched.map(url => ({ url })) }, { type: 'tool_use', name, input }],
})

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SOCIAL_STUDIO', 'on')
  vi.stubEnv('FAL_KEY', 'k')
  Object.assign(h, { credits: 500, searched: [], row: { profile: { sells: 'sweets' }, cards: [card] } })
  h.rpc.mockReset().mockResolvedValue({ data: { new_credits: 100 } })
  h.start.mockReset().mockResolvedValue({ handle: 'job' })
  h.check.mockReset().mockResolvedValue({ state: 'failed', reason: 'no' })
  h.ask.mockReset()
})
afterEach(() => vi.unstubAllEnvs())

describe('prices follow what things cost', () => {
  it('charges about three times our cost, at least one credit', () => {
    expect([creditsFor(0), creditsFor(0.003), creditsFor(0.08), creditsFor(0.35), creditsFor(1.2095)]).toEqual([0, 1, 7, 27, 94])
  })
  it('prices each choice by model, length and sound', () => {
    const credits = (b: Record<string, unknown>) => (priceOf('video', b, false) as { credits: number }).credits
    expect(credits({})).toBe(27)
    expect(credits({ sound: true, seconds: 10 })).toBe(108)
    expect(credits({ model: 'seedance' })).toBe(94)
    // A length that is not offered falls back to the shortest.
    expect(credits({ seconds: 600 })).toBe(27)
    expect(priceOf('picture', { model: 'quick' }, true)).toHaveProperty('error')
    expect(priceList().find(m => m.id === 'good')?.credits).toEqual({ '0:0': 7, '0:1': 7 })
  })
  it('puts the owner’s words above the default command', () => {
    const p = cleanProfile({ sells: 'sweets', always: 'no people' })
    const prompt = mediaPrompt('picture', p, cleanCards([card])[0], 'on a brass plate', true)
    expect(prompt).toContain('comes first: on a brass plate')
    expect(prompt).toContain('always wants things: no people')
    expect(prompt).toContain('exactly as it is')
  })
})

describe('standing orders', () => {
  it('outrank the house style, and "no emojis" is enforced', () => {
    expect(suggestSystem('English', 'never use emojis')).toContain('override everything above')
    expect(obey('Fresh today 🍪\nOrder now 👩‍🍳', 'Never use emojis.')).toBe('Fresh today\nOrder now')
    expect(obey('Fresh today 🍪', 'always mention delivery')).toContain('🍪')
    expect(obey('100% © #1 🎉', 'no emoji please')).toBe('100% © #1')
    expect(toCards({ posts: [{ network: 'instagram', text: 'Box 🍪' }] }, new Date(), 'no emojis')[0].text).toBe('Box')
  })
  it('reads the sentences on a page for the first profile, not its styling', () => {
    const words = pageWords({ 'src/App.tsx': '<div className="flex items-center gap-2 text-sm"><p>Sourdough and buns baked every single day</p></div>' })
    expect(words).toBe('Sourdough and buns baked every single day')
  })
})

describe('the media route', () => {
  it('takes the price first and gives it back when nothing is made', async () => {
    h.start.mockResolvedValue({ error: 'refused' })
    expect((await post('media', { cardId: 'c1', action: 'video' })).status).toBe(502)
    expect(taken()).toEqual([27])
    expect(returned()).toEqual([27])
  })
  it('makes nothing for someone who cannot pay', async () => {
    h.rpc.mockResolvedValue({ data: {} })
    expect((await post('media', { cardId: 'c1', action: 'picture' })).status).toBe(402)
    expect(h.start).not.toHaveBeenCalled()
  })
  it('keeps the card’s own photo and animates it', async () => {
    h.row = { cards: [{ ...card, photo: 'https://files.test/shoe.jpg' }] }
    expect((await post('media', { cardId: 'c1', action: 'video' })).status).toBe(200)
    expect(h.start.mock.calls[0][2]).toBe('fal-ai/kling-video/v2.6/pro/image-to-video')
    expect(h.start.mock.calls[0][5]).toMatchObject({ start_image_url: 'https://files.test/shoe.jpg' })
    expect(returned()).toEqual([])
  })
  it('never takes a photo or picture address from the browser', () => {
    const stored = cleanCards([card])
    expect(mergeCards(stored, [{ ...card, photo: 'https://evil.test/a.png', media: 'https://evil.test/b.png' }])[0]).not.toHaveProperty('photo')
  })
})

describe('text work is charged by what it used', () => {
  it('rewrites one post the way asked, for one credit', async () => {
    h.ask.mockResolvedValue(reply('rewritten_post', { text: 'Sweets, delivered Sunday' }))
    const res = await (await post('studio', { action: 'rewrite', cardId: 'c1', instruction: 'mention Sunday' })).json()
    expect(res.cards[0]).toMatchObject({ text: 'Sweets, delivered Sunday', status: 'suggested' })
    expect(taken()).toEqual([1])
  })
  it('charges nothing when there is no answer', async () => {
    h.ask.mockResolvedValue(reply('other', {}))
    expect((await post('studio', { action: 'suggest' })).status).toBe(502)
    expect(taken()).toEqual([])
  })
  it('will not start without enough for the most it could cost', async () => {
    h.credits = 1
    expect((await post('studio', { action: 'suggest' })).status).toBe(402)
    expect(h.ask).not.toHaveBeenCalled()
  })
})

describe('competitor watch', () => {
  const watch = () => ({ data: { competitors: [{ id: 'k1', name: 'Rival Sweets', url: 'https://rival.test' }] } })

  it('keeps only what was read on a page the search really returned', async () => {
    h.row = watch()
    h.searched = ['https://www.rival.test/offers']
    h.ask.mockResolvedValue(reply('report_findings', { findings: [
      { kind: 'offer', text: 'Free delivery this week', source: 'https://rival.test/offers', action: 'Say yours is faster' },
      { kind: 'price', text: 'Invented', source: 'https://nowhere.test/x', action: '' },
    ] }, 3))
    const res = await (await post('competitors', { action: 'research', id: 'k1' })).json()
    expect(res.watch.competitors[0].findings.map((f: { text: string }) => f.text)).toEqual(['Free delivery this week'])
    expect(res.watch.competitors[0]).not.toHaveProperty('print')
    // Three searches and the words: about three credits.
    expect(taken()).toEqual([3])
  })
  it('allows five, and a schedule carries who pays and a monthly limit', async () => {
    expect(cleanWatch({ competitors: Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, name: 'n' })) }).competitors).toHaveLength(5)
    h.row = watch()
    await post('competitors', { action: 'settings', schedule: 'weekly', cap: 50, instructions: 'prices' })
    expect(h.row).toMatchObject({ data: { owner: 'u1', cap: 50, schedule: 'weekly' } })
    expect(h.row!.next_at).toBeTruthy()
    expect(nextCheck('off', new Date())).toBeNull()
    expect(cleanWatch({ spent: 40, month: '2000-01' }).spent).toBe(0)
    expect(toFindings(null, [], new Date())).toEqual([])
  })
})

describe('the owner’s own tool', () => {
  const tool = (over: Record<string, unknown>) => ({ name: 'generate_image', description: 'Makes a picture', inputSchema: { properties: { prompt: {} }, required: ['prompt'] }, ...over }) as never
  it('offers only tools that make media from words alone and destroy nothing', () => {
    expect(promptInput(tool({}))).toBe('prompt')
    expect(promptInput(tool({ annotations: { destructiveHint: true } }))).toBeNull()
    expect(promptInput(tool({ name: 'send_email', description: 'Sends mail' }))).toBeNull()
    expect(promptInput(tool({ inputSchema: { properties: { prompt: {}, account: {} }, required: ['prompt', 'account'] } }))).toBeNull()
    expect(mediaUrlIn([{ type: 'text', text: 'Done: https://cdn.test/a.png?x=1' }])).toBe('https://cdn.test/a.png?x=1')
  })
})
