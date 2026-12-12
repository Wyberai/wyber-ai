// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const PID = '11111111-2222-3333-4444-555555555555'
let user: { id: string } | null = { id: 'u1' }
let project: { id: string; user_id: string } | null = { id: PID, user_id: 'u1' }
const files = new Map<string, string>()
let paid = true
vi.mock('@/lib/agent-ready/concierge/plan', () => ({ ownerIsPaid: async () => paid }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createServiceClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: project }) }) }) }),
    storage: { from: () => ({ upload: async (p: string, b: string) => { files.set(p, b); return { error: null } }, download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }) }) },
  }),
}))
import { GET, POST } from './route'
import { normalizeSettings, conciergeAvailable, DAILY_TURNS } from '@/lib/agent-ready/concierge/settings'

const get = () => GET(new NextRequest(`http://x/api/site-concierge-settings?projectId=${PID}`))
const post = (b: unknown) => POST(new NextRequest('http://x/api/site-concierge-settings', { method: 'POST', body: JSON.stringify(b) }))

describe('the owner’s switch for the site assistant', () => {
  beforeEach(() => { user = { id: 'u1' }; project = { id: PID, user_id: 'u1' }; paid = true; files.clear(); vi.stubEnv('SITE_CONCIERGE', 'on'); vi.stubEnv('SITE_CONCIERGE_SECRET', 'a-long-enough-test-secret-value') })
  afterEach(() => vi.unstubAllEnvs())

  it('is off by default, and reports whether the platform has it', async () => {
    const j = await (await get()).json()
    expect(j).toMatchObject({ available: true, paid: true, settings: { enabled: false, dailyTurns: 50, greeting: '' } })
    expect(j.usage).toMatchObject({ replies: 0, requestsSent: 0, today: { replies: 0 } })
  })
  it('lets the owner turn it on with a daily limit and a greeting, and keeps within sensible bounds', async () => {
    const j = await (await post({ projectId: PID, enabled: true, dailyTurns: 99999, greeting: '  Hi <b>there</b>!  ' })).json()
    expect(j.settings).toEqual({ enabled: true, dailyTurns: DAILY_TURNS.max, greeting: 'Hi b there /b !' })
    expect((await (await post({ projectId: PID, dailyTurns: 1 })).json()).settings.dailyTurns).toBe(DAILY_TURNS.min)
    expect((await (await post({ projectId: PID, enabled: false })).json()).settings.enabled).toBe(false)
  })
  it('is part of the paid plans: the free plan sees that, and cannot turn it on', async () => {
    paid = false
    expect(await (await get()).json()).toMatchObject({ paid: false })
    expect((await post({ projectId: PID, enabled: true })).status).toBe(402)
    expect(files.size).toBe(0)
  })
  it('cannot be turned on when the platform has not switched it on', async () => {
    vi.stubEnv('SITE_CONCIERGE', 'off')
    expect((await post({ projectId: PID, enabled: true })).status).toBe(409)
    expect(files.size).toBe(0)
  })
  it('is for the owner only: a stranger is refused and someone else’s site looks like it does not exist', async () => {
    user = null
    expect((await get()).status).toBe(401)
    expect((await post({ projectId: PID, enabled: true })).status).toBe(401)
    user = { id: 'someone-else' }
    expect((await get()).status).toBe(404)
    expect((await post({ projectId: PID, enabled: true })).status).toBe(404)
    user = { id: 'u1' }
    expect((await post({ projectId: 'nope' })).status).toBe(400)
    expect(files.size).toBe(0)
  })
  it('reads settings safely', () => {
    expect(normalizeSettings(null)).toEqual({ enabled: false, dailyTurns: 50, greeting: '' })
    expect(normalizeSettings({ enabled: 'yes' }).enabled).toBe(false)
    expect(conciergeAvailable({ SITE_CONCIERGE: 'on', SITE_CONCIERGE_SECRET: 'x'.repeat(16) })).toBe(true)
    expect(conciergeAvailable({ SITE_CONCIERGE: 'on' })).toBe(false)
    expect(conciergeAvailable({ SITE_CONCIERGE_SECRET: 'x'.repeat(16) })).toBe(false)
  })
})
