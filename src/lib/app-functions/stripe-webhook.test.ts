import { describe, it, expect } from 'vitest'
import { createStripeWebhook, STRIPE_EVENTS } from './stripe-webhook'
import type { Fetcher } from './providers'

const HOOK = 'https://wyberai.com/api/app-fn/webhook/stripe/p1'
function stripe(options: { refuse?: boolean } = {}) {
  const calls: { method: string; url: string; body?: string }[] = []
  const http: Fetcher = async (url, init) => {
    calls.push({ method: init.method, url, body: init.body })
    if (init.method === 'GET') return { status: 200, text: JSON.stringify({ data: [{ id: 'we_old', url: HOOK }, { id: 'we_other', url: 'https://shop.example/hook' }] }) }
    if (init.method === 'POST') return options.refuse ? { status: 403, text: '{}' } : { status: 200, text: JSON.stringify({ id: 'we_new', secret: 'whsec_test' }) }
    return { status: 200, text: '{}' }
  }
  return { http, calls }
}

describe('the Stripe webhook sets itself up', () => {
  it('creates it with every event the app listens for and returns the secret', async () => {
    const { http, calls } = stripe()
    expect(await createStripeWebhook('sk_test_x', HOOK, http)).toBe('whsec_test')
    const sent = new URLSearchParams(calls.find(c => c.method === 'POST')!.body)
    expect(sent.get('url')).toBe(HOOK)
    expect(STRIPE_EVENTS.every((e, i) => sent.get(`enabled_events[${i}]`) === e)).toBe(true)
  })
  it("replaces only this app's own older endpoint", async () => {
    const { http, calls } = stripe()
    await createStripeWebhook('sk_test_x', HOOK, http)
    expect(calls.filter(c => c.method === 'DELETE').map(c => c.url.split('/').pop())).toEqual(['we_old'])
  })
  it('removes nothing when Stripe says no', async () => {
    const { http, calls } = stripe({ refuse: true })
    expect(await createStripeWebhook('rk_test_limited', HOOK, http)).toBeNull()
    expect(calls.some(c => c.method === 'DELETE')).toBe(false)
  })
})
