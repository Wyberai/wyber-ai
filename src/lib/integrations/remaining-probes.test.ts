// Probes for the last integrations: WyberAi's own Dodo checkout, the domain reseller relay, and the Stripe webhook set-up.
// Each asks "what does a person see, and does anything wait forever or get left half-done" when the service misbehaves.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { RelayDomainsClient } from '../domains/relay-client'
import { createStripeWebhook } from '../app-functions/stripe-webhook'

const alerts: string[] = []
vi.mock('@/lib/ops/alert', () => ({ alertFounder: async (a: { message: string }) => { alerts.push(a.message) } }))
vi.mock('@/lib/admin', () => ({ isAdminEmail: () => false }))
vi.mock('@/lib/supabase/server', () => {
  const chain: Record<string, unknown> = {}
  for (const k of ['select', 'eq', 'single', 'insert', 'maybeSingle']) chain[k] = () => chain
  ;(chain as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: null, error: null })
  return { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'sam@example.com' } } }) }, from: () => chain }), createAdminClient: () => ({ from: () => chain }) }
})

const post = async (plan = 'starter_monthly') => {
  process.env.DODO_PAYMENTS_API_KEY = 'DODOKEYVALUE-abcdef123456'
  process.env.DODO_PRODUCT_STARTER = 'pdt_123'
  vi.resetModules()
  const { POST } = await import('@/app/api/dodo/checkout/route')
  const req = new Request('https://wyberai.com/api/dodo/checkout', { method: 'POST', body: JSON.stringify({ planKey: plan, currency: 'USD' }), headers: { 'content-type': 'application/json' } })
  const res = await POST(req as never)
  return { status: res.status, body: await res.json() as Record<string, unknown> }
}
const answer = (status: number, body: string) => vi.stubGlobal('fetch', async () => new Response(body, { status, headers: { 'content-type': 'application/json' } }))

describe('WyberAi\'s own checkout, when Dodo misbehaves', () => {
  beforeEach(() => { alerts.length = 0 })
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.DODO_PAYMENTS_API_KEY })

  it('works when Dodo answers well', async () => {
    answer(200, JSON.stringify({ checkout_url: 'https://checkout.dodopayments.com/x' }))
    expect(await post()).toMatchObject({ status: 200, body: { url: 'https://checkout.dodopayments.com/x' } })
  })
  it('a Dodo outage that answers with a web page does not show the person a programming error', async () => {
    answer(502, '<html>Bad gateway</html>')
    const r = await post()
    expect(JSON.stringify(r.body)).not.toMatch(/SyntaxError|Unexpected token|<html/)
  })
  it('a Dodo refusal is not shown to the person as raw data, and the founder is told', async () => {
    answer(400, JSON.stringify({ code: 'INVALID_REQUEST', message: 'product pdt_123 is archived', secret_detail: 'X' }))
    const r = await post()
    expect(JSON.stringify(r.body)).not.toMatch(/pdt_123|INVALID_REQUEST|secret_detail|Dodo:/)
    expect(alerts.length).toBeGreaterThan(0)
  })
  it('Dodo saying yes without an address is not passed on as a checkout', async () => {
    answer(200, JSON.stringify({ session_id: 'cks_1' }))
    const r = await post()
    expect(r.status).toBe(502)
    expect(r.body.url).toBeUndefined()
    expect(String(r.body.error)).toMatch(/Nothing was charged/)
    expect(alerts.length).toBeGreaterThan(0)
  })
  it('every call to Dodo has a time limit, so the Upgrade button cannot spin forever', async () => {
    let seen: unknown
    vi.stubGlobal('fetch', async (_u: unknown, init?: RequestInit) => { seen = init?.signal; return new Response(JSON.stringify({ checkout_url: 'https://checkout.dodopayments.com/x' }), { status: 200 }) })
    await post()
    expect(seen).toBeInstanceOf(AbortSignal)
  })
  it('a Dodo that times out gives a plain sentence and tells the founder', async () => {
    vi.stubGlobal('fetch', async () => { throw new DOMException('timed out', 'TimeoutError') })
    const r = await post()
    expect(r.status).toBe(502)
    expect(String(r.body.error)).toMatch(/Nothing was charged/)
    expect(JSON.stringify(r.body)).not.toMatch(/TimeoutError|timed out/)
  })
  it('never shows the person the names of our own settings', async () => {
    delete process.env.DODO_PAYMENTS_API_KEY
    vi.resetModules()
    process.env.DODO_PAYMENTS_API_KEY = ''
    const { POST } = await import('@/app/api/dodo/checkout/route')
    const a = await POST(new Request('https://wyberai.com/api/dodo/checkout', { method: 'POST', body: JSON.stringify({ planKey: 'starter_monthly' }) }) as never)
    const b = await POST(new Request('https://wyberai.com/api/dodo/checkout', { method: 'POST', body: JSON.stringify({ planKey: 'not_a_plan' }) }) as never)
    for (const r of [a, b]) expect(JSON.stringify(await r.json())).not.toMatch(/DODO_|env var/)
  })
})

describe('the domain reseller relay', () => {
  const client = (fetchImpl: typeof fetch) => new RelayDomainsClient({ url: 'https://relay.example', secret: 'RELAYSECRETVALUE-abcdef', fetchImpl, timeoutMs: 100 })
  it('gives up on a relay that never answers, instead of leaving a paid order waiting forever', async () => {
    const hang = ((_u: unknown, init?: RequestInit) => new Promise((_res, rej) => { init?.signal?.addEventListener('abort', () => rej(new DOMException('timed out', 'TimeoutError'))) })) as unknown as typeof fetch
    const outcome = await Promise.race([client(hang).call('GET', 'domains/available.json', {}).then(() => 'answered', () => 'gave up'), new Promise(r => setTimeout(() => r('still waiting'), 3000))])
    expect(outcome).toBe('gave up')
  })
})

describe('setting up the Stripe webhook with the owner\'s key', () => {
  const KEY = 'sk_probe_value_abcdef123456'
  const http = (script: (call: string) => { status: number; text: string }) => { const calls: string[] = []; const f = async (url: string, init: { method: string }) => { const c = `${init.method} ${url.replace('https://api.stripe.com/v1/', '')}`; calls.push(c); return script(c) }; return { f, calls } }

  it('returns the secret when everything works', async () => {
    const { f } = http(c => c.startsWith('GET') ? { status: 200, text: '{"data":[]}' } : { status: 200, text: '{"id":"we_1","secret":"whsec_abc"}' })
    expect(await createStripeWebhook(KEY, 'https://wyberai.com/hook', f)).toBe('whsec_abc')
  })
  it('does not create an endpoint it cannot hand over: an unreadable list stops it before anything is made', async () => {
    const { f, calls } = http(c => c.startsWith('GET') ? { status: 200, text: '<html>oops</html>' } : { status: 200, text: '{"id":"we_1","secret":"whsec_abc"}' })
    const secret = await createStripeWebhook(KEY, 'https://wyberai.com/hook', f)
    // Either it hands the secret over, or it made nothing. Making an endpoint and then losing its secret leaves the owner with duplicate events.
    expect(secret !== null || !calls.some(c => c.startsWith('POST'))).toBe(true)
  })
  it('a key Stripe refuses, a Stripe that is down, or one that answers with nonsense, make nothing and say null', async () => {
    for (const first of [{ status: 401, text: '{}' }, { status: 403, text: '{}' }, { status: 500, text: 'x' }]) {
      const { f, calls } = http(() => first)
      expect(await createStripeWebhook(KEY, 'https://wyberai.com/hook', f)).toBeNull()
      expect(calls.some(c => c.startsWith('POST'))).toBe(false)
    }
    const { f } = http(c => c.startsWith('GET') ? { status: 200, text: '{"data":[]}' } : { status: 200, text: 'not json' })
    expect(await createStripeWebhook(KEY, 'https://wyberai.com/hook', f)).toBeNull()
  })
})
