import { describe, it, expect } from 'vitest'
import { Webhook } from 'svix'
import { parseCheckout, configFileContent } from './config'
import { verifyStandardWebhook, createDodoCheckout, checkKeys, dodoBase, type Fetcher } from './providers'
import { handleAppFunction, handleWebhook, type Ctx } from './handler'
import type { AppFnStore, OrderRow, ProjectRow } from './store'

const PID = '11111111-1111-4111-8111-111111111111'
const SECRET = 'whsec_' + Buffer.from('a-very-secret-signing-key-123456').toString('base64')
const DODO = { provider: 'dodo', mode: 'test', currency: 'USD', items: { pro: { name: 'Pro plan', amount: 2900, productId: 'pdt_abc123' } } }

describe('dodo configuration', () => {
  it('needs a mode and a product id for every item', () => {
    expect(parseCheckout(DODO).ok).toBe(true)
    expect(parseCheckout({ ...DODO, mode: undefined }).ok).toBe(false)
    expect(parseCheckout({ ...DODO, items: { pro: { name: 'Pro', amount: 2900 } } }).ok).toBe(false)
    expect(parseCheckout({ ...DODO, items: { pro: { name: 'Pro', amount: 2900, productId: 'bad id!' } } }).ok).toBe(false)
  })
  it('other providers do not carry a mode or product ids', () => {
    const r = parseCheckout({ provider: 'stripe', currency: 'USD', mode: 'live', items: { a: { name: 'A', amount: 500, productId: 'pdt_x' } } })
    expect(r.ok && r.checkout.mode).toBeUndefined()
    expect(r.ok && r.checkout.items.a.productId).toBeUndefined()
  })
})

describe('standard webhook signatures (checked against the svix library)', () => {
  const raw = '{"type":"payment.succeeded"}'
  const sign = (id: string, ts: Date) => new Webhook(SECRET).sign(id, ts, raw)
  it('accepts what svix signs, refuses tampering, a wrong secret and an old message', () => {
    const ts = new Date(1_800_000_000_000)
    const sig = sign('msg_1', ts)
    const now = 1_800_000_000
    expect(verifyStandardWebhook(raw, 'msg_1', String(now), sig, SECRET, now + 5)).toBe(true)
    expect(verifyStandardWebhook(raw + ' ', 'msg_1', String(now), sig, SECRET, now + 5)).toBe(false)
    expect(verifyStandardWebhook(raw, 'msg_2', String(now), sig, SECRET, now + 5)).toBe(false)
    expect(verifyStandardWebhook(raw, 'msg_1', String(now), sig, 'whsec_' + Buffer.from('other-secret-other-secret-1234').toString('base64'), now + 5)).toBe(false)
    expect(verifyStandardWebhook(raw, 'msg_1', String(now), sig, SECRET, now + 4000)).toBe(false)
    expect(verifyStandardWebhook(raw, null, String(now), sig, SECRET, now)).toBe(false)
  })
  it('takes any one of several signatures', () => {
    const now = 1_800_000_000
    const good = sign('m', new Date(now * 1000))
    expect(verifyStandardWebhook(raw, 'm', String(now), `v1,AAAA ${good}`, SECRET, now)).toBe(true)
  })
})

describe('dodo calls', () => {
  it('test and live use their own addresses; a checkout sends the product, quantity and our order id, never a price', async () => {
    expect(dodoBase('test')).toBe('https://test.dodopayments.com')
    let url = ''; let body: Record<string, unknown> = {}
    const http: Fetcher = async (u, init) => { url = u; body = JSON.parse(init.body ?? '{}'); return { status: 200, text: '{"checkout_url":"https://checkout.dodopayments.com/x","session_id":"cks_1"}' } }
    const r = await createDodoCheckout('key', 'test', { id: 'o1', name: 'Pro', amount: 2900, quantity: 2, currency: 'USD', email: 'b@example.com' }, 'pdt_abc123', 'https://wyberai.com/app/s?paid=o1', http)
    expect(url).toBe('https://test.dodopayments.com/checkouts')
    expect(body).toEqual({ product_cart: [{ product_id: 'pdt_abc123', quantity: 2 }], return_url: 'https://wyberai.com/app/s?paid=o1', metadata: { order_id: 'o1' }, customer: { email: 'b@example.com' } })
    expect(r).toEqual({ id: 'cks_1', url: 'https://checkout.dodopayments.com/x' })
    await expect(createDodoCheckout('key', 'live', { id: 'o1', name: 'P', amount: 1, quantity: 1, currency: 'USD' }, 'pdt_x', 'u', async () => ({ status: 400, text: '{}' }))).rejects.toThrow(/refused/)
  })
  it('checks a key against the right environment', async () => {
    let seen = ''
    const http = (status: number): Fetcher => async u => { seen = u; return { status, text: '{}' } }
    expect(await checkKeys('dodo', { PAY_DODO_API_KEY: 'k' }, http(200), 'test')).toBe('yes')
    expect(seen).toContain('https://test.dodopayments.com/')
    expect(await checkKeys('dodo', { PAY_DODO_API_KEY: 'k' }, http(401), 'live')).toBe('no')
  })
})

function setup(secrets: Record<string, string> = { PAY_DODO_API_KEY: 'k', PAY_DODO_WEBHOOK_SECRET: SECRET }) {
  const r = parseCheckout(DODO); if (!r.ok) throw new Error('cfg')
  const project: ProjectRow = { id: PID, name: 'Shop', user_id: 'o', is_public: true, published_url: 'https://wyberai.com/app/shop', files: { 'app-functions.json': { content: configFileContent(r.checkout) } } }
  const orders: OrderRow[] = []
  const store: AppFnStore = {
    async project() { return project },
    async ownerSecrets(_o, names) { return Object.fromEntries(names.filter(n => secrets[n]).map(n => [n, secrets[n]])) },
    async createOrder(row) { const o = { ...row, id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', provider_ref: null, status: 'created', created_at: 'n', paid_at: null } as OrderRow; orders.push(o); return o },
    async setProviderRef(id, ref) { const o = orders.find(x => x.id === id); if (o) o.provider_ref = ref },
    async getOrder(_p, id) { return orders.find(x => x.id === id) ?? null },
    async findOrderByRef() { return null },
    async settle(id, status) { const o = orders.find(x => x.id === id); if (!o || o.status !== 'created') return false; o.status = status; return true },
  }
  const paid: string[] = []
  const ctx: Ctx = { store, ip: 'i', allow: () => true, fetcher: async () => ({ status: 200, text: '{"checkout_url":"https://checkout.dodopayments.com/x","session_id":"cks_1"}' }), onPaid: async (_o, _p, b) => { paid.push(String(b)) } }
  return { ctx, orders, paid }
}
const hook = (raw: string, when = 1_800_000_000) => (n: string) => ({ 'webhook-id': 'msg_1', 'webhook-timestamp': String(when), 'webhook-signature': new Webhook(SECRET).sign('msg_1', new Date(when * 1000), raw) } as Record<string, string>)[n] ?? null
const evt = (type: string, meta: unknown = { order_id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' }, extra: Record<string, unknown> = {}) => JSON.stringify({ type, data: { payment_id: 'pay_1', total_amount: 3190, currency: 'EUR', product_cart: [{ product_id: 'pdt_abc123', quantity: 1 }], metadata: meta, customer: { email: 'b@example.com' }, ...extra } })

describe('dodo orders through the gateway', () => {
  it('starts a checkout and returns only the address; refuses when the webhook secret is not saved', async () => {
    const { ctx, orders } = setup()
    const r = await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'pro', quantity: 1 } }, ctx)
    expect(r.body).toEqual({ ok: true, provider: 'dodo', orderId: orders[0].id, url: 'https://checkout.dodopayments.com/x' })
    expect(orders[0]).toMatchObject({ provider_ref: 'cks_1', amount: 2900 })
    const none = setup({ PAY_DODO_API_KEY: 'k' })
    expect((await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'pro' } }, none.ctx)).status).toBe(503)
    expect(none.orders).toEqual([])
  })
  it('a signed payment.succeeded settles the order once and sends receipts, whatever tax or currency Dodo reports', async () => {
    const { ctx, orders, paid } = setup()
    await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'pro' } }, ctx)
    const raw = evt('payment.succeeded')
    const c = { ...ctx, now: () => 1_800_000_010 * 1000 }
    expect((await handleWebhook('dodo', PID, raw, hook(raw), c)).status).toBe(200)
    expect(orders[0].status).toBe('paid')
    await handleWebhook('dodo', PID, raw, hook(raw), c)
    expect(paid).toEqual(['b@example.com'])
  })
  it('refuses a bad or old signature, ignores an unknown order, and marks a failed payment', async () => {
    const { ctx, orders } = setup()
    await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'pro' } }, ctx)
    const raw = evt('payment.succeeded')
    expect((await handleWebhook('dodo', PID, raw, () => 'x', { ...ctx, now: () => 1_800_000_010 * 1000 })).status).toBe(400)
    expect((await handleWebhook('dodo', PID, raw, hook(raw), { ...ctx, now: () => 1_800_009_999 * 1000 })).status).toBe(400)
    expect(orders[0].status).toBe('created')
    const other = evt('payment.succeeded', { order_id: '99999999-9999-4999-8999-999999999999' })
    expect((await handleWebhook('dodo', PID, other, hook(other), { ...ctx, now: () => 1_800_000_010 * 1000 })).body).toMatchObject({ ignored: true })
    const failed = evt('payment.failed')
    await handleWebhook('dodo', PID, failed, hook(failed), { ...ctx, now: () => 1_800_000_010 * 1000 })
    expect(orders[0].status).toBe('failed')
  })
})

describe('a signed dodo payment must be for what the order asked for', () => {
  async function pay(extra: Record<string, unknown>) {
    const { ctx, orders, paid } = setup()
    await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'pro' } }, ctx)
    const raw = evt('payment.succeeded', undefined, extra)
    await handleWebhook('dodo', PID, raw, hook(raw), { ...ctx, now: () => 1_800_000_010 * 1000 })
    return { status: orders[0].status, paid }
  }
  it("settles when the product and quantity are the order's", async () => {
    expect((await pay({})).status).toBe('paid')
  })
  it('does not settle an expensive order from a payment for a different, cheaper product carrying its order id', async () => {
    const r = await pay({ product_cart: [{ product_id: 'pdt_cheap', quantity: 1 }] })
    expect(r.status).toBe('mismatch')
    expect(r.paid).toEqual([])
  })
  it('refuses a wrong quantity, an extra product in the cart, and an event with no cart at all', async () => {
    expect((await pay({ product_cart: [{ product_id: 'pdt_abc123', quantity: 5 }] })).status).toBe('mismatch')
    expect((await pay({ product_cart: [{ product_id: 'pdt_abc123', quantity: 1 }, { product_id: 'pdt_other', quantity: 1 }] })).status).toBe('mismatch')
    expect((await pay({ product_cart: undefined })).status).toBe('mismatch')
  })
  it("refuses an underpayment in the order's own currency, and allows a higher total (tax) or another currency", async () => {
    expect((await pay({ currency: 'USD', total_amount: 100 })).status).toBe('mismatch')
    expect((await pay({ currency: 'USD', total_amount: 3190 })).status).toBe('paid')
    expect((await pay({ currency: 'EUR', total_amount: 100 })).status).toBe('paid')
  })
})
