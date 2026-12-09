import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FakeDb } from '@/test-utils/fake-db'

// Signed in, but as the WRONG person. The stranger probes show a signed-out caller is refused; these show that a signed-in caller can only
// reach their own projects, snapshots, purchases and two-factor settings. Money and trust routes that had no test of their own.

vi.hoisted(() => { process.env.DODO_PRODUCT_MARKETPLACE = 'prod_mkt'; process.env.DODO_PAYMENTS_API_KEY = 'fake-dodo-not-a-key'; process.env.STRIPE_SECRET_KEY = 'fake-stripe-not-a-key'; process.env.STRIPE_PRICE_PRO_MONTHLY = 'price_pro_real'; process.env.STRIPE_PRICE_TEAMS_MONTHLY = 'price_teams_real' })

const world = vi.hoisted(() => ({ db: null as unknown as { from: (t: string) => unknown }, user: null as { id: string; email: string } | null, aal: { currentLevel: 'aal1', nextLevel: 'aal1' } as { currentLevel: string; nextLevel: string }, verifiedFactors: 0, limited: false }))
vi.mock('@/lib/supabase/server', () => {
  const client = () => ({
    from: (t: string) => world.db.from(t),
    auth: {
      getUser: async () => ({ data: { user: world.user } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: world.aal }), listFactors: async () => ({ data: { totp: Array.from({ length: world.verifiedFactors }, (_, i) => ({ id: `f${i}` })) } }) },
      admin: { mfa: { listFactors: async () => ({ data: { factors: [] } }), deleteFactor: async () => ({}) } },
    },
  })
  return { createClient: async () => client(), createAdminClient: async () => client(), createServiceClient: () => client() }
})
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: !world.limited, remaining: 0 }) }))

const ALICE = { id: 'alice', email: 'alice@x.test' }, BOB = { id: 'bob', email: 'bob@x.test' }
let db: FakeDb
const as = (u: typeof ALICE | null) => { world.user = u }
const json = (url: string, body: unknown, method = 'POST', headers: Record<string, string> = {}) => new NextRequest(url, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } })
const get = (url: string) => new NextRequest(url)

beforeEach(() => {
  db = new FakeDb({
    projects: [{ id: 'p-alice', user_id: 'alice', files: { 'a.ts': 'mine' } }, { id: 'p-bob', user_id: 'bob', files: {} }],
    project_snapshots: [
      { id: 's1', project_id: 'p-alice', user_id: 'alice', label: 'before', files: { 'a.ts': 'older' }, created_at: '2026-01-01' },
      { id: 's2', project_id: 'p-bob', user_id: 'bob', label: 'bob', files: { 'b.ts': 'bobs' }, created_at: '2026-01-02' },
    ],
    generations: [
      { id: 'g1', project_id: 'p-alice', user_id: 'alice', status: 'success', prompt: 'alice prompt', created_at: '2026-01-01' },
      { id: 'g2', project_id: 'p-bob', user_id: 'bob', status: 'success', prompt: 'bob prompt', created_at: '2026-01-01' },
    ],
    marketplace_listings: [
      { id: 'l-ok', title: 'Template', price_usd: 10, status: 'approved', seller_id: 'bob' },
      { id: 'l-draft', title: 'Draft', price_usd: 10, status: 'pending', seller_id: 'bob' },
      { id: 'l-mine', title: 'Mine', price_usd: 10, status: 'approved', seller_id: 'alice' },
    ],
    marketplace_purchases: [],
    profiles: [{ id: 'alice', mfa_enabled: true }],
    mfa_recovery_codes: [{ id: 'c1', user_id: 'alice', code_hash: 'x' }],
  })
  world.db = db; world.user = null; world.aal = { currentLevel: 'aal1', nextLevel: 'aal1' }; world.verifiedFactors = 0; world.limited = false
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('history and restore', () => {
  it('shows a person only their own history', async () => {
    const { GET } = await import('./history/route')
    as(BOB)
    const res = await GET(get('https://x.test/api/history?projectId=p-alice'))
    expect((await res.json()).history).toEqual([])
    as(ALICE)
    expect(((await (await GET(get('https://x.test/api/history?projectId=p-alice'))).json()).history as unknown[]).length).toBe(1)
  })
  it('refuses to restore onto someone else\'s project and writes nothing', async () => {
    const { POST } = await import('./history/restore/route')
    as(BOB)
    const res = await POST(json('https://x.test/api/history/restore', { projectId: 'p-alice', snapshotId: 's1' }))
    expect(res.status).toBe(404)
    expect(db.writes()).toEqual([])
    expect(db.rows('projects')[0].files).toEqual({ 'a.ts': 'mine' })
  })
  it('refuses a snapshot from a different project, even your own', async () => {
    const { POST } = await import('./history/restore/route')
    db.rows('projects').push({ id: 'p-alice-2', user_id: 'alice', files: {} })
    as(ALICE)
    const res = await POST(json('https://x.test/api/history/restore', { projectId: 'p-alice-2', snapshotId: 's1' }))
    expect(res.status).toBe(404)
    expect(db.writes()).toEqual([])
  })
  it('restores your own snapshot', async () => {
    const { POST } = await import('./history/restore/route')
    as(ALICE)
    const res = await POST(json('https://x.test/api/history/restore', { projectId: 'p-alice', snapshotId: 's1' }))
    expect(res.status).toBe(200)
    expect(db.rows('projects')[0].files).toEqual({ 'a.ts': 'older' })
  })
})

describe('snapshots', () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
  it('lists only your own, and will not hand over another person\'s', async () => {
    const list = await import('./snapshots/route'); const one = await import('./snapshots/[id]/route')
    as(BOB)
    expect(((await (await list.GET(get('https://x.test/api/snapshots?project_id=p-alice'))).json()).snapshots as unknown[]).length).toBe(0)
    expect((await one.GET(get('https://x.test/api/snapshots/s1?project_id=p-alice'), ctx('s1'))).status).toBe(404)
  })
  it('cannot be written into someone else\'s project', async () => {
    const { POST } = await import('./snapshots/route')
    as(BOB)
    const res = await POST(json('https://x.test/api/snapshots', { project_id: 'p-alice', label: 'planted', files: { 'x.ts': 'evil' } }))
    expect(res.status).toBe(404)
    expect(db.rows('project_snapshots').some(s => s.label === 'planted')).toBe(false)
  })
  it('saves a snapshot into your own project', async () => {
    const { POST } = await import('./snapshots/route')
    as(ALICE)
    const res = await POST(json('https://x.test/api/snapshots', { project_id: 'p-alice', label: 'mine', files: { 'x.ts': '1' } }))
    expect(res.status).toBe(200)
    expect(db.rows('project_snapshots').some(s => s.label === 'mine' && s.user_id === 'alice')).toBe(true)
  })
  it('deletes only your own', async () => {
    const { DELETE } = await import('./snapshots/route')
    as(BOB)
    await DELETE(new NextRequest('https://x.test/api/snapshots?id=s1', { method: 'DELETE' }))
    expect(db.rows('project_snapshots').some(s => s.id === 's1')).toBe(true)
  })
})

describe('marketplace checkout', () => {
  const dodo = (ok = true) => { const f = vi.fn(async () => new Response(JSON.stringify(ok ? { checkout_url: 'https://pay.test/c', id: 'chk1' } : { error: 'no' }), { status: ok ? 200 : 400 })); vi.stubGlobal('fetch', f); return f }
  it('charges the listing\'s own price, whatever the request says', async () => {
    const { POST } = await import('./marketplace/checkout/route'); const f = dodo()
    as(ALICE)
    const res = await POST(json('https://x.test/api/marketplace/checkout', { listingId: 'l-ok', price_usd: 0.01, amount: 1 }))
    expect(res.status).toBe(200)
    const sent = JSON.parse(String((f.mock.calls[0] as unknown as [string, { body: string }])[1].body))
    expect(sent.product_cart[0].amount).toBe(1000)
    expect(sent.metadata.user_id).toBe('alice')
  })
  it('refuses a listing that is not approved, your own listing, and a stranger', async () => {
    const { POST } = await import('./marketplace/checkout/route'); dodo()
    as(ALICE)
    expect((await POST(json('https://x.test/c', { listingId: 'l-draft' }))).status).toBe(409)
    expect((await POST(json('https://x.test/c', { listingId: 'l-mine' }))).status).toBe(400)
    as(null)
    expect((await POST(json('https://x.test/c', { listingId: 'l-ok' }))).status).toBe(401)
  })
  it('marks the purchase failed when the payment provider refuses', async () => {
    const { POST } = await import('./marketplace/checkout/route'); dodo(false)
    as(ALICE)
    expect((await POST(json('https://x.test/c', { listingId: 'l-ok' }))).status).toBe(500)
    expect(db.rows('marketplace_purchases')[0].status).toBe('failed')
  })
})

describe('two-factor settings', () => {
  it('will not clear two-factor for a session that has not passed the second step', async () => {
    const { POST } = await import('./mfa/disable/route')
    as(ALICE); world.aal = { currentLevel: 'aal1', nextLevel: 'aal2' }
    expect((await POST()).status).toBe(403)
    expect(db.rows('profiles')[0].mfa_enabled).toBe(true)
    expect(db.rows('mfa_recovery_codes').length).toBe(1)
  })
  it('clears it once the second step is passed, or when no factor exists', async () => {
    const { POST } = await import('./mfa/disable/route')
    as(ALICE); world.aal = { currentLevel: 'aal2', nextLevel: 'aal2' }
    expect((await POST()).status).toBe(200)
    expect(db.rows('profiles')[0].mfa_enabled).toBe(false)
  })
  it('will not hand out fresh recovery codes to a session that has not passed the second step', async () => {
    const { POST } = await import('./mfa/recovery/route')
    as(ALICE); world.verifiedFactors = 1; world.aal = { currentLevel: 'aal1', nextLevel: 'aal2' }
    expect((await POST()).status).toBe(403)
    expect(db.rows('mfa_recovery_codes').length).toBe(1)
  })
  it('gives recovery codes right after a factor is verified (second step passed)', async () => {
    const { POST } = await import('./mfa/recovery/route')
    as(ALICE); world.verifiedFactors = 1; world.aal = { currentLevel: 'aal2', nextLevel: 'aal2' }
    const res = await POST()
    expect(res.status).toBe(200)
    expect(((await res.json()).codes as string[]).length).toBe(10)
  })
  it('limits wrong recovery-code guesses, and refuses a wrong code', async () => {
    const { POST } = await import('./mfa/recovery/consume/route')
    as(ALICE)
    expect((await POST(json('https://x.test/c', { code: 'aaaaa-bbbbb' }))).status).toBe(400)
    world.limited = true
    expect((await POST(json('https://x.test/c', { code: 'aaaaa-bbbbb' }))).status).toBe(429)
  })
})

describe('the platform\'s own Stripe checkout', () => {
  it('only starts a checkout for a price we sell', async () => {
    const { POST } = await import('./stripe/checkout/route')
    const f = vi.fn(async () => new Response(JSON.stringify({ url: 'https://stripe.test/s' }))); vi.stubGlobal('fetch', f)
    as(ALICE)
    expect((await POST(json('https://x.test/c', { priceId: 'price_cheap_addon' }))).status).toBe(400)
    expect(f).not.toHaveBeenCalled()
    expect((await POST(json('https://x.test/c', { priceId: 'price_pro_real' }))).status).toBe(200)
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('does not accept a signed-out caller', async () => {
    const { POST } = await import('./stripe/checkout/route')
    as(null)
    expect((await POST(json('https://x.test/c', { priceId: 'price_pro_real' }))).status).toBe(401)
  })
})
