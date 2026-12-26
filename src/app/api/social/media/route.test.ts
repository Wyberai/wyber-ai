// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { mergeCards, type Card } from '@/lib/social/studio'

let balance = 0
let row: { profile: null; cards: Card[] }
let fal: { state: 'running' } | { state: 'done'; url: string } | { state: 'failed'; reason: string } = { state: 'running' }
const settled = new Set<string>()
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) } }),
  createAdminClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(row), error: null }) }) }),
      update: (v: { cards: Card[] }) => ({ eq: async () => { row.cards = v.cards; return { error: null } } }),
      insert: async () => ({}),
    }),
    rpc: async (name: string, a: { p_amount?: number; p_delta?: number }) => {
      if (name === 'adjust_credits') { balance += a.p_delta!; return { error: null } }
      if (balance < a.p_amount!) return { data: null }
      balance -= a.p_amount!
      return { data: { new_credits: balance } }
    },
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.test/${p}` } }) }) },
  }),
}))
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => true }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async (key: string) => { if (!key.includes('done')) return { allowed: true }; const first = !settled.has(key); settled.add(key); return { allowed: first } } }))
vi.mock('@/lib/video-tools/providers', async o => ({ ...(await o<typeof import('@/lib/video-tools/providers')>()), startVideo: async () => ({ handle: 'h' }), checkVideo: async () => fal }))

const post = async (action: string, extra: Record<string, unknown> = {}) => {
  const { POST } = await import('./route')
  const res = await POST(new NextRequest('https://x.test/a', { method: 'POST', body: JSON.stringify({ projectId: 'p', cardId: 'a', action, ...extra }) }))
  return { status: res.status, data: await res.json() }
}
const card: Card = { id: 'a', status: 'approved', network: 'instagram', text: 'Water at your door', at: '' }

describe('pictures and videos for a post', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SOCIAL_STUDIO', 'on'); vi.stubEnv('FAL_KEY', 'k')
    vi.stubGlobal('fetch', async () => new Response('x', { headers: { 'content-type': 'image/jpeg' } }))
    row = { profile: null, cards: [{ ...card }] }; balance = 100; fal = { state: 'running' }; settled.clear()
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

  it('charges for a picture only when there is one', async () => {
    fal = { state: 'done', url: 'https://fal.test/p.jpg' }
    expect((await post('picture')).data.cards[0].media).toMatch(/^https:\/\/cdn\.test\/p\/social-a-\d+\.jpg$/)
    expect(balance).toBe(93)
    fal = { state: 'failed', reason: 'no' }
    expect((await post('picture')).status).toBe(502)
    expect(balance).toBe(93)
    balance = 0
    expect((await post('picture')).status).toBe(402)
  }, 30_000)

  it('takes credits for a video at the start and gives them back once if it fails', async () => {
    const started = await post('video')
    expect(started.data.cards[0]).toMatchObject({ making: true })
    expect(JSON.stringify(started.data)).not.toContain('handle')
    expect(balance).toBe(73)
    expect((await post('video')).status).toBe(409)
    fal = { state: 'failed', reason: 'no' }
    const stale = structuredClone(row)
    expect((await post('check')).status).toBe(502)
    row = stale // a second watcher that read the job before it was cleared
    await post('check')
    expect(balance).toBe(100)
  })

  it('makes nothing with our account until the key is set', async () => {
    vi.stubEnv('FAL_KEY', '')
    expect((await post('video')).status).toBe(400)
    expect(balance).toBe(100)
  })

  it('saves only a real, small picture as the owner’s photo', async () => {
    expect((await post('photo', { photo: 'data:text/html;base64,PGI+' })).status).toBe(400)
    expect((await post('photo', { photo: 'data:image/png;base64,aGk=' })).data.cards[0].photo).toContain('social-photo-a-')
  })

  it('never lets the browser write a job or a picture, or drop a card being paid for', () => {
    const paid: Card = { ...card, job: { handle: 'u|h', credits: 95, at: 'now' } }
    const forged = { ...card, media: 'https://evil.test/x.png', job: { handle: 'u|h', credits: 9999, at: 'now' } }
    expect(mergeCards([card], [forged])[0]).toEqual(card)
    expect(mergeCards([paid], [])).toEqual([paid])
  })
})
