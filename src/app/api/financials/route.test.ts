import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FakeDb } from '@/test-utils/fake-db'

let user: { id: string } | null
let db: FakeDb
let mayOpen: boolean
let keyVerdict: 'yes' | 'no' | 'unchecked'
let orders: { data: unknown[] | null; error: unknown }
let stripeCalls: string[]
let razorpayCalls: string[]

const NOW = Date.now()
const iso = (ago: number) => new Date(NOW - ago * 86_400_000).toISOString()

vi.mock('@/lib/secrets-crypto', () => ({ encrypt: (s: string) => 'enc:' + s, decrypt: (s: string) => s.replace(/^enc:/, '') }))
vi.mock('@/lib/project-access', () => ({ mayActOnProject: async () => mayOpen }))
vi.mock('@/lib/financials/providers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/financials/providers')>('@/lib/financials/providers')
  return {
    ...actual,
    checkFinKey: async () => keyVerdict,
    fetchStripe: async (key: string) => { stripeCalls.push(key); return { payments: [{ id: 'ch1', at: iso(1), amount: 250000, currency: 'INR', status: 'paid', refunded: 0 }], subs: [], truncated: false } },
    fetchRazorpay: async (id: string, secret: string) => { razorpayCalls.push(`${id}|${secret}`); return { payments: [], subs: [], truncated: false } },
  }
})
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createServiceClient: () => db,
  createAdminClient: async () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      q.select = () => q; q.eq = () => q; q.gte = () => q; q.order = () => q
      q.limit = async () => (table === 'app_orders' ? orders : { data: [], error: null })
      return q
    },
  }),
}))

import { GET, POST } from './route'
const get = (qs: string) => GET(new NextRequest('http://t/api/financials?' + qs))
const post = (body: Record<string, unknown>) => POST(new NextRequest('http://t/api/financials', { method: 'POST', body: JSON.stringify(body) }))
const STRIPE_KEY = 'rk_live_abcdefghijklmnop'

beforeEach(() => {
  user = { id: 'u1' }; mayOpen = true; keyVerdict = 'yes'; stripeCalls = []; razorpayCalls = []
  orders = { data: [{ id: 'o1', item_name: 'Chai box', amount: 40000, currency: 'inr', status: 'paid', created_at: iso(1), paid_at: iso(1) }, { id: 'o2', item_name: 'Chai box', amount: 40000, currency: 'inr', status: 'mismatch', created_at: iso(1), paid_at: null }], error: null }
  db = new FakeDb({ user_mcp_connections: [{ id: 'c-stripe', user_id: 'u1', name: 'Stripe', url: 'https://api.stripe.com/', token_encrypted: 'enc:' + STRIPE_KEY }, { id: 'c-other', user_id: 'u2', name: 'Stripe', url: 'https://api.stripe.com/', token_encrypted: 'enc:rk_live_someoneelseskey1' }] })
})

describe('/api/financials', () => {
  it('needs a signed-in person who may open the project', async () => {
    user = null
    expect((await get('projectId=p1')).status).toBe(401)
    expect((await post({ action: 'connect', provider: 'stripe', key: STRIPE_KEY })).status).toBe(401)
    user = { id: 'u1' }; mayOpen = false
    expect((await get('projectId=p1')).status).toBe(404)
  })

  it('shows our own checkout\'s money, with a mismatched payment kept out of the total', async () => {
    const body = await (await get('projectId=p1&source=platform&days=30')).json()
    expect(body.source).toBe('platform')
    expect(body.summary.currencies[0]).toMatchObject({ currency: 'INR', revenue: 40000 })
    expect(body.summary.counts).toMatchObject({ paid: 1, unconfirmed: 1 })
    expect(stripeCalls).toHaveLength(0)
  })
  it('has nothing to show before the checkout tables exist, without failing', async () => {
    orders = { data: null, error: { message: 'relation does not exist' } }
    const body = await (await get('projectId=p1&source=platform')).json()
    expect(body.empty).toBe(true)
    expect(body.summary.counts.paid).toBe(0)
  })

  it('reads the caller\'s own Stripe account with their own key, and defaults to it once connected', async () => {
    const body = await (await get('projectId=p1')).json()
    expect(body.source).toBe('stripe')
    expect(stripeCalls).toEqual([STRIPE_KEY])
    expect(body.summary.currencies[0].revenue).toBe(250000)
    expect(body.sources.find((s: { id: string }) => s.id === 'stripe').connected).toBe(true)
    expect(JSON.stringify(body)).not.toContain('abcdefghijklmnop')
  })
  it('says a service is not connected rather than failing', async () => {
    const body = await (await get('projectId=p1&source=razorpay')).json()
    expect(body.notConnected).toBe(true)
    expect(razorpayCalls).toHaveLength(0)
  })

  it('saves a key encrypted after checking it, replaces a key rather than adding another, and never gives it back', async () => {
    keyVerdict = 'no'
    expect((await post({ action: 'connect', provider: 'razorpay', key: 'rzp_live_ABCDEF123456', secret: 'secretsecret123' })).status).toBe(400)
    expect(db.rows('user_mcp_connections')).toHaveLength(2)
    keyVerdict = 'yes'
    const ok = await post({ action: 'connect', provider: 'razorpay', key: 'rzp_live_ABCDEF123456', secret: 'secretsecret123' })
    expect(ok.status).toBe(200)
    expect(JSON.stringify(await ok.json())).not.toContain('secretsecret')
    expect(db.rows('user_mcp_connections').find(r => r.url === 'https://api.razorpay.com/')?.token_encrypted).toBe('enc:rzp_live_ABCDEF123456:secretsecret123')
    await post({ action: 'connect', provider: 'stripe', key: 'rk_live_replacement12345' })
    expect(db.rows('user_mcp_connections').filter(r => r.user_id === 'u1' && r.url === 'https://api.stripe.com/')).toHaveLength(1)
    expect(db.rows('user_mcp_connections').find(r => r.id === 'c-other')?.token_encrypted).toBe('enc:rk_live_someoneelseskey1')
  })
  it('refuses a key that cannot be real, so nothing odd is ever sent to the service', async () => {
    expect((await post({ action: 'connect', provider: 'stripe', key: 'not a key' })).status).toBe(400)
    expect((await post({ action: 'connect', provider: 'razorpay', key: 'rzp_live_ABCDEF123456', secret: 'short' })).status).toBe(400)
    expect((await post({ action: 'connect', provider: 'paypal', key: STRIPE_KEY })).status).toBe(400)
  })
  it('disconnects only the caller\'s own', async () => {
    await post({ action: 'disconnect', provider: 'stripe' })
    expect(db.rows('user_mcp_connections').map(r => r.id)).toEqual(['c-other'])
  })
})
