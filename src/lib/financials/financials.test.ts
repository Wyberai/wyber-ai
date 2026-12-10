import { describe, expect, it } from 'vitest'
import { checkFinKey, fetchRazorpay, fetchRevenueCat, fetchStripe, finProviderOfUrl, razorpayPayment, razorpaySub, stripeCharge, stripeSub } from './providers'
import { fromOrders, fromSubs } from './platform'
import { financialSummary } from './summary'
import { fmt } from './format'
import type { Payment, Subscription } from './types'

const reply = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const seen: { url: string; headers?: Record<string, string> }[] = []
const fake = (...answers: Response[]) => { const q = [...answers]; seen.length = 0; return (async (url: string | URL | Request, init?: RequestInit) => { seen.push({ url: String(url), headers: init?.headers as Record<string, string> }); return q.shift() ?? reply(404, {}) }) as typeof fetch }
const NOW = Date.parse('2026-12-10T12:00:00Z')
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString()
const sec = (n: number) => Math.floor((NOW - n * 86_400_000) / 1000)

describe('Stripe', () => {
  it('turns a charge into a payment, whatever way it ended', () => {
    const base = { id: 'ch_1', amount: 50000, currency: 'inr', status: 'succeeded', created: sec(1), payment_method_details: { type: 'upi' } }
    expect(stripeCharge(base)).toMatchObject({ status: 'paid', amount: 50000, currency: 'INR', method: 'upi', refunded: 0 })
    expect(stripeCharge({ ...base, amount_refunded: 50000, refunded: true }).status).toBe('refunded')
    expect(stripeCharge({ ...base, amount_refunded: 10000 })).toMatchObject({ status: 'paid', refunded: 10000 })
    expect(stripeCharge({ ...base, status: 'failed', failure_message: 'Your card was declined.' })).toMatchObject({ status: 'failed', reason: 'Your card was declined.' })
    expect(stripeCharge({ ...base, disputed: true }).status).toBe('disputed')
  })
  it('works out what a subscription brings in each month', () => {
    const sub = (interval: string, amount: number, extra: object = {}) => stripeSub({ id: 's', status: 'active', created: sec(5), currency: 'usd', items: { data: [{ quantity: 2, price: { unit_amount: amount, recurring: { interval, interval_count: 1 } } }] }, ...extra })
    expect(sub('month', 1000).monthly).toBe(2000)
    expect(sub('year', 12000).monthly).toBe(2000)
    expect(sub('month', 1000, { status: 'canceled', canceled_at: sec(1) })).toMatchObject({ status: 'cancelled', cancelledAt: day(1).replace(/\.\d+Z$/, '.000Z') })
    expect(sub('month', 1000, { status: 'past_due' }).status).toBe('past_due')
  })
  it('reads every page with the key, and says plainly when the key is refused', async () => {
    const page1 = { data: Array.from({ length: 100 }, (_, i) => ({ id: `ch_${i}`, amount: 100, currency: 'usd', status: 'succeeded', created: sec(1) })), has_more: true }
    const page2 = { data: [{ id: 'ch_last', amount: 100, currency: 'usd', status: 'succeeded', created: sec(2) }], has_more: false }
    const f = fake(reply(200, page1), reply(200, page2), reply(200, { data: [], has_more: false }))
    const got = await fetchStripe('rk_live_abc', NOW - 86_400_000 * 30, f)
    expect(got.payments).toHaveLength(101)
    expect(seen[0].url).toContain('/v1/charges?limit=100&created[gte]=')
    expect(seen[1].url).toContain('starting_after=ch_99')
    expect(seen[0].headers?.Authorization).toBe('Bearer rk_live_abc')
    expect(seen.every(s => s.url.startsWith('https://api.stripe.com/'))).toBe(true)
    expect((await fetchStripe('bad', NOW, fake(reply(401, { error: { message: 'Invalid API Key' } })))).error).toMatch(/refused the key/)
  })
  it('still gives the payments when the key cannot read subscriptions', async () => {
    const got = await fetchStripe('rk', NOW - 1e9, fake(reply(200, { data: [{ id: 'c', amount: 5, currency: 'usd', status: 'succeeded', created: sec(1) }], has_more: false }), reply(403, { error: { message: 'no' } })))
    expect(got.payments).toHaveLength(1)
    expect(got.subs).toEqual([])
    expect(got.error).toBeUndefined()
  })
})

describe('Razorpay', () => {
  it('turns a payment into the shared shape', () => {
    const p = { id: 'pay_1', amount: 99900, currency: 'INR', status: 'captured', method: 'upi', created_at: sec(1) }
    expect(razorpayPayment(p)).toMatchObject({ status: 'paid', method: 'upi', amount: 99900 })
    expect(razorpayPayment({ ...p, status: 'refunded', amount_refunded: 99900 })).toMatchObject({ status: 'refunded', refunded: 99900 })
    expect(razorpayPayment({ ...p, amount_refunded: 20000 })).toMatchObject({ status: 'paid', refunded: 20000 })
    expect(razorpayPayment({ ...p, status: 'failed', error_description: 'Payment declined by bank' })).toMatchObject({ status: 'failed', reason: 'Payment declined by bank' })
    expect(razorpaySub({ id: 's', status: 'cancelled', created_at: sec(9), ended_at: sec(1) }).status).toBe('cancelled')
    expect(razorpaySub({ id: 's', status: 'halted', created_at: sec(9) }).status).toBe('past_due')
  })
  it('signs in with the key id and secret and reads payments and subscriptions', async () => {
    const f = fake(reply(200, { items: [{ id: 'pay_1', amount: 100, currency: 'INR', status: 'captured', created_at: sec(1) }] }), reply(200, { items: [{ id: 'sub_1', status: 'active', created_at: sec(3) }] }))
    const got = await fetchRazorpay('rzp_live_x', 'shh', NOW - 86_400_000, f)
    expect(got.payments).toHaveLength(1)
    expect(got.subs[0].status).toBe('active')
    expect(seen[0].headers?.Authorization).toBe('Basic ' + Buffer.from('rzp_live_x:shh').toString('base64'))
    expect(seen.every(s => s.url.startsWith('https://api.razorpay.com/'))).toBe(true)
    expect((await fetchRazorpay('a', 'b', NOW, fake(reply(401, { error: { description: 'Authentication failed' } })))).error).toMatch(/refused the key/)
  })
})

describe('keys and addresses', () => {
  it('knows which service a saved key belongs to', () => {
    expect(finProviderOfUrl('https://api.stripe.com/')?.id).toBe('stripe')
    expect(finProviderOfUrl('https://mcp.example.com/mcp')).toBeNull()
  })
  it('checks a key with one small read', async () => {
    expect(await checkFinKey('stripe', 'k', undefined, fake(reply(200, {})))).toBe('yes')
    expect(await checkFinKey('stripe', 'k', undefined, fake(reply(401, {})))).toBe('no')
    expect(await checkFinKey('razorpay', 'k', 's', fake(reply(200, {})))).toBe('yes')
    expect(await checkFinKey('revenuecat', 'sk_x', 'proj123', fake(reply(403, {})))).toBe('no')
  })
})

describe('RevenueCat', () => {
  it('reads the overview figures loosely', async () => {
    const m = await fetchRevenueCat('sk_x', 'proj1', fake(reply(200, { metrics: [{ id: 'mrr', value: 1234.5, unit: '$' }, { id: 'active_subscriptions', value: 80 }, { id: 'broken' }] })))
    expect(m.metrics).toEqual([{ id: 'mrr', label: 'Monthly recurring revenue', value: 1234.5, unit: '$' }, { id: 'active_subscriptions', label: 'Active subscriptions', value: 80, unit: '' }])
    expect(seen[0].url).toBe('https://api.revenuecat.com/v2/projects/proj1/metrics/overview')
    expect((await fetchRevenueCat('x', 'p', fake(reply(401, {})))).error).toMatch(/refused/)
  })
})

describe('our own checkout', () => {
  it('counts a paid order as money in and a mismatched one as unconfirmed, never as money', () => {
    const p = fromOrders([
      { id: '1', item_name: 'Chai box', amount: 40000, currency: 'inr', status: 'paid', created_at: day(2), paid_at: day(2) },
      { id: '2', item_name: 'Chai box', amount: 40000, currency: 'inr', status: 'mismatch', created_at: day(1), paid_at: null },
      { id: '3', item_name: 'Tea', amount: 5000, currency: 'inr', status: 'created', created_at: day(1), paid_at: null },
    ])
    expect(p.map(x => x.status)).toEqual(['paid', 'unconfirmed', 'pending'])
    expect(financialSummary({ payments: p, subs: [], days: 7, now: NOW }).currencies[0].revenue).toBe(40000)
    expect(fromSubs([{ id: 's', status: 'cancelled', amount: 120000, currency: 'inr', billing: 'year', created_at: day(40), updated_at: day(2) }])[0]).toMatchObject({ monthly: 10000, status: 'cancelled', cancelledAt: day(2) })
  })
})

describe('the summary', () => {
  const pay = (id: string, ago: number, patch: Partial<Payment> = {}): Payment => ({ id, at: day(ago), amount: 100000, currency: 'INR', status: 'paid', refunded: 0, ...patch })
  const payments = [
    pay('a', 1, { method: 'upi' }), pay('b', 2, { method: 'card', refunded: 30000 }), pay('c', 3, { status: 'refunded', refunded: 100000 }),
    pay('d', 4, { status: 'failed', reason: 'Declined by bank' }), pay('e', 4, { status: 'failed', reason: 'Declined by bank' }), pay('f', 5, { status: 'disputed' }),
    pay('g', 10, { amount: 50000 }), pay('h', 12, { amount: 50000 }),
    pay('usd', 1, { currency: 'USD', amount: 500 }),
  ]
  const subs: Subscription[] = [
    { id: '1', status: 'active', monthly: 49900, currency: 'INR', createdAt: day(40) }, { id: '2', status: 'active', monthly: 49900, currency: 'INR', createdAt: day(30) },
    { id: '3', status: 'past_due', monthly: 49900, currency: 'INR', createdAt: day(20) }, { id: '4', status: 'cancelled', monthly: 49900, currency: 'INR', createdAt: day(60), cancelledAt: day(3) },
  ]
  const s = financialSummary({ payments, subs, days: 7, now: NOW })

  it('counts revenue as paid minus given back, in each currency, and never counts a disputed payment as money in', () => {
    expect(s.primary).toBe('INR')
    expect(s.currencies[0]).toMatchObject({ currency: 'INR', revenue: 100000 + 70000, refunded: 30000 + 100000, paid: 2, average: 85000 })
    expect(s.currencies.find(c => c.currency === 'USD')?.revenue).toBe(500)
  })
  it('counts how payments went', () => {
    expect(s.counts).toEqual({ paid: 3, failed: 2, refunded: 2, pending: 0, disputed: 1, unconfirmed: 0 })
    expect(s.successRate).toBe(60)
    expect(s.failures).toEqual([{ label: 'Declined by bank', count: 2 }])
    expect(s.methods).toEqual([{ label: 'card', count: 1 }, { label: 'upi', count: 1 }])
  })
  it('compares with the same length of time before, and draws each day', () => {
    expect(s.change.revenue).toBe(70)
    expect(s.daily).toHaveLength(7)
    expect(s.daily.at(-1)).toBeDefined()
    expect(s.daily.reduce((n, d) => n + d.revenue, 0)).toBe(170000)
  })
  it('reads subscriptions: active, behind on payment, lost this period, and what they bring in', () => {
    expect(s.subs).toMatchObject({ active: 2, pastDue: 1, cancelled: 1, churn: 33, mrrKnown: true })
    expect(s.subs.mrr).toEqual([{ currency: 'INR', amount: 99800 }])
  })
  it('is calm with nothing at all', () => {
    const e = financialSummary({ payments: [], subs: [], days: 7, now: NOW })
    expect(e.primary).toBeNull()
    expect(e.successRate).toBeNull()
    expect(e.daily).toEqual([])
    expect(e.subs.churn).toBeNull()
  })
  it('writes money for people', () => {
    expect(fmt(125000, 'INR')).toContain('1,250')
    expect(fmt(500, 'USD')).toContain('5.00')
    expect(fmt(1500, 'JPY')).toContain('1,500')
  })
})
