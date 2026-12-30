import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Dodo sends subscription.renewed on the FIRST charge too, next to subscription.active and payment.succeeded, in no
 * guaranteed order. A new Starter subscriber was given 450 credits twice.
 */
const db = vi.hoisted(() => ({
  profile: {} as Record<string, unknown>,
  claims: new Map<string, string>(),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async (_fn: string, a: { p_delta: number }) => {
      db.profile.credits = (db.profile.credits as number) + a.p_delta
      return { data: db.profile.credits, error: null }
    },
    from: (table: string) => {
      let id = ''
      let patch: Record<string, unknown> | null = null
      const q = {
        select: () => q,
        delete: () => q,
        in: () => q,
        eq: (col: string, v: string) => { if (col === 'id') id = v; return q },
        update: (p: Record<string, unknown>) => { patch = p; return q },
        insert: async (row: { id: string }) => {
          if (db.claims.has(row.id)) return { error: { code: '23505' } }
          db.claims.set(row.id, new Date().toISOString())
          return { error: null }
        },
        single: async () => ({ data: table === 'profiles' ? { ...db.profile } : null, error: null }),
        maybeSingle: async () => ({ data: db.claims.has(id) ? { created_at: db.claims.get(id) } : null, error: null }),
        then: (done: (r: unknown) => unknown) => {
          if (table === 'profiles' && patch) Object.assign(db.profile, patch)
          return Promise.resolve({ data: null, error: null }).then(done)
        },
      }
      return q
    },
  }),
}))

const sendRenewalEmail = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/email', () => ({
  sendRenewalEmail,
  sendUpgradeConfirmEmail: vi.fn(async () => {}),
  sendCancellationEmail: vi.fn(async () => {}),
  sendTopupEmail: vi.fn(async () => {}),
  sendPaymentFailedEmail: vi.fn(async () => {}),
  sendRefundEmail: vi.fn(async () => {}),
  sendAdminPaymentAlert: vi.fn(async () => {}),
}))
vi.mock('@/lib/after-answer', () => ({ afterAnswer: () => {} }))
vi.mock('@/lib/offers/holiday-server', () => ({ markHolidayPaid: vi.fn(async () => {}) }))
vi.mock('@/lib/ops/alert', () => ({ alertFounder: vi.fn(async () => {}) }))
vi.mock('@/lib/meta-capi', () => ({ sendMetaEvent: vi.fn(async () => {}) }))
vi.mock('@/lib/affiliate', () => ({ accrueAffiliateCommission: vi.fn(async () => {}), reverseAffiliateCommissionForPayment: vi.fn() }))
vi.mock('@/lib/referral', () => ({ rewardReferrerOnFirstPayment: vi.fn(async () => {}) }))

let POST: (req: NextRequest) => Promise<Response>
beforeAll(async () => {
  vi.stubEnv('DODO_PRODUCT_STARTER', 'prod_starter')
  vi.stubEnv('DODO_WEBHOOK_SECRET', '')
  POST = (await import('./route')).POST
})

let n = 0
const send = (type: string) => POST(new NextRequest('http://localhost/api/dodo/webhook', {
  method: 'POST',
  headers: { 'webhook-id': `msg_${++n}` },
  body: JSON.stringify({ type, data: { subscription_id: 'sub_1', product_id: 'prod_starter', metadata: { user_id: 'u1', plan: 'starter_monthly' } } }),
}))

const GRANT = 'plan-grant:u1:sub_1'
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

beforeEach(() => {
  db.claims.clear()
  db.profile = { email: 'a@example.com', credits: 60, plan: 'free' }
  sendRenewalEmail.mockClear()
})

describe('first charge of a subscription', () => {
  const [a, p, r] = ['subscription.active', 'payment.succeeded', 'subscription.renewed']
  for (const order of [[a, p, r], [a, r, p], [p, a, r], [p, r, a], [r, a, p], [r, p, a]]) {
    it(`grants once: ${order.join(', ')}`, async () => {
      for (const type of order) expect((await send(type)).status).toBe(200)
      expect(db.profile.credits).toBe(510)
      expect(db.profile.plan).toBe('starter')
      expect(sendRenewalEmail).not.toHaveBeenCalled()
    })
  }
})

describe('a real renewal', () => {
  it('grants the month with rollover, once', async () => {
    db.claims.set(GRANT, daysAgo(30))
    db.profile = { ...db.profile, plan: 'starter', credits: 700 }
    await send('payment.succeeded')
    await send('subscription.renewed')
    expect(db.profile.credits).toBe(900) // 450 new + rollover capped at 450
  })

  // Subscriptions older than the grant record: their payment.succeeded grants, so renewed must not grant on top.
  for (const order of [['payment.succeeded', 'subscription.renewed'], ['subscription.renewed', 'payment.succeeded']]) {
    it(`with no grant record, grants once: ${order.join(', ')}`, async () => {
      db.profile = { ...db.profile, plan: 'starter', credits: 100 }
      for (const type of order) await send(type)
      expect(db.profile.credits).toBe(550)
    })
  }
})
