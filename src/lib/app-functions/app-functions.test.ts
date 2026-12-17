import { describe, it, expect } from 'vitest'
import { createHmac } from 'crypto'
import { parseCheckout, readConfig, configFileContent } from './config'
import { stripeForm, verifyRazorpayPayment, verifyRazorpayWebhook, verifyStripeSignature, checkKeys, type Fetcher } from './providers'
import { handleAppFunction, handleWebhook, type Ctx } from './handler'
import type { AppFnStore, OrderRow, ProjectRow, NewOrderRow } from './store'

const PID = '11111111-1111-4111-8111-111111111111'
const OWNER = 'owner-1'
const CHECKOUT = { provider: 'razorpay', currency: 'INR', items: { tee: { name: 'T-shirt', amount: 49900, maxQuantity: 5 }, mug: { name: 'Mug', amount: 29900 } } }

const cfgFiles = (cfg: unknown) => { const r = parseCheckout(cfg); if (!r.ok) throw new Error(r.error); return { 'app-functions.json': { content: configFileContent(r.checkout) } } }

function memory(over: Partial<ProjectRow> = {}, secrets: Record<string, string> = {}) {
  const orders: OrderRow[] = []
  let n = 0
  const project: ProjectRow = { id: PID, name: 'Shop', user_id: OWNER, is_public: true, published_url: 'https://wyberai.com/app/shop', files: cfgFiles(CHECKOUT), ...over }
  const store: AppFnStore = {
    async project(id) { return id === PID ? project : null },
    async ownerSecrets(_o, names) { return Object.fromEntries(names.filter(k => secrets[k]).map(k => [k, secrets[k]])) },
    async createOrder(row: NewOrderRow) { const o: OrderRow = { ...row, id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`, provider_ref: null, status: 'created', created_at: 'now', paid_at: null }; orders.push(o); return o },
    async setProviderRef(id, ref) { const o = orders.find(x => x.id === id); if (o) o.provider_ref = ref },
    async getOrder(_p, id) { return orders.find(x => x.id === id) ?? null },
    async findOrderByRef(_p, provider, ref) { return orders.find(x => x.provider === provider && x.provider_ref === ref) ?? null },
    async settle(id, status) { const o = orders.find(x => x.id === id); if (!o || o.status !== 'created') return false; o.status = status; return true },
  }
  return { store, orders, project }
}
const RZP = { PAY_RAZORPAY_KEY_ID: 'rzp_test_1', PAY_RAZORPAY_KEY_SECRET: 'sek', PAY_RAZORPAY_WEBHOOK_SECRET: 'whsec' }
const STRIPE_CFG = { provider: 'stripe', currency: 'USD', items: { pro: { name: 'Pro plan', amount: 2900 } } }
const ctxOf = (store: AppFnStore, extra: Partial<Ctx> = {}): Ctx => ({ store, ip: '1.2.3.4', allow: () => true, ...extra })
const call = (c: Ctx, action: string, input: unknown) => handleAppFunction({ projectId: PID, action, input }, c)

describe('the owner\'s price list', () => {
  it('accepts a valid list, with a default quantity limit', () => {
    const r = parseCheckout(CHECKOUT)
    expect(r.ok && r.checkout.items.mug.maxQuantity).toBe(10)
  })
  it('refuses a price that is not a whole number of the smallest unit, an unknown provider and a bad key', () => {
    expect(parseCheckout({ ...CHECKOUT, items: { a: { name: 'A', amount: 499.5 } } }).ok).toBe(false)
    expect(parseCheckout({ ...CHECKOUT, items: { a: { name: 'A', amount: 5 } } }).ok).toBe(false)
    expect(parseCheckout({ ...CHECKOUT, provider: 'paypal' }).ok).toBe(false)
    expect(parseCheckout({ ...CHECKOUT, items: { 'Bad Key!': { name: 'A', amount: 500 } } }).ok).toBe(false)
    expect(parseCheckout({ ...CHECKOUT, items: {} }).ok).toBe(false)
  })
  it('says payments are not set up when the project has no file', () => {
    const r = readConfig({})
    expect(r.ok).toBe(false)
  })
})

describe('signatures', () => {
  const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')
  it('stripe: accepts a good signature, refuses a wrong secret, a changed body and an old timestamp', () => {
    const raw = '{"a":1}'; const t = 1_700_000_000
    const h = `t=${t},v1=${sign('s', `${t}.${raw}`)}`
    expect(verifyStripeSignature(raw, h, 's', t + 10)).toBe(true)
    expect(verifyStripeSignature(raw, h, 'other', t + 10)).toBe(false)
    expect(verifyStripeSignature('{"a":2}', h, 's', t + 10)).toBe(false)
    expect(verifyStripeSignature(raw, h, 's', t + 3600)).toBe(false)
    expect(verifyStripeSignature(raw, null, 's', t)).toBe(false)
    expect(verifyStripeSignature(raw, `t=${t},v1=deadbeef`, 's', t)).toBe(false)
  })
  it('razorpay: webhook and payment signatures', () => {
    expect(verifyRazorpayWebhook('body', sign('w', 'body'), 'w')).toBe(true)
    expect(verifyRazorpayWebhook('body', sign('w', 'bodyx'), 'w')).toBe(false)
    expect(verifyRazorpayPayment('order_1', 'pay_1', sign('k', 'order_1|pay_1'), 'k')).toBe(true)
    expect(verifyRazorpayPayment('order_1', 'pay_2', sign('k', 'order_1|pay_1'), 'k')).toBe(false)
    expect(verifyRazorpayPayment('order_1', 'pay_1', '', 'k')).toBe(false)
  })
  it('stripe form encoding nests the way Stripe expects', () => {
    expect(stripeForm({ mode: 'payment', line_items: [{ quantity: 2, price_data: { currency: 'usd' } }] })).toEqual(['mode=payment', 'line_items%5B0%5D%5Bquantity%5D=2', 'line_items%5B0%5D%5Bprice_data%5D%5Bcurrency%5D=usd'])
  })
  it('checking a key: refused, accepted, unreachable', async () => {
    const f = (status: number): Fetcher => async () => ({ status, text: '{}' })
    expect(await checkKeys('stripe', { PAY_STRIPE_SECRET_KEY: 'x' }, f(401))).toBe('no')
    expect(await checkKeys('razorpay', RZP, f(200))).toBe('yes')
    expect(await checkKeys('stripe', { PAY_STRIPE_SECRET_KEY: 'x' }, async () => { throw new Error('net') })).toBe('unknown')
  })
})

describe('starting a payment', () => {
  it('uses the owner\'s price, whatever the browser sends', async () => {
    const { store, orders } = memory({}, RZP)
    let sent = ''
    const fetcher: Fetcher = async (_u, init) => { sent = init.body ?? ''; return { status: 200, text: '{"id":"order_X"}' } }
    const r = await call(ctxOf(store, { fetcher }), 'checkout.create', { item: 'tee', quantity: 2, amount: 1, price: 1, currency: 'USD' })
    expect(r.status).toBe(200)
    expect(JSON.parse(sent).amount).toBe(99800)
    expect(JSON.parse(sent).currency).toBe('INR')
    expect(r.body).toMatchObject({ provider: 'razorpay', razorpayOrderId: 'order_X', amount: 99800, keyId: 'rzp_test_1' })
    expect(orders[0]).toMatchObject({ amount: 99800, quantity: 2, status: 'created', provider_ref: 'order_X' })
    expect(JSON.stringify(r.body)).not.toContain('sek')
  })
  it('refuses an item that is not for sale, and prototype keys', async () => {
    const { store } = memory({}, RZP)
    expect((await call(ctxOf(store), 'checkout.create', { item: 'free' })).status).toBe(400)
    expect((await call(ctxOf(store), 'checkout.create', { item: 'constructor' })).status).toBe(400)
    expect((await call(ctxOf(store), 'checkout.create', { item: '__proto__' })).status).toBe(400)
  })
  it('refuses a quantity that is zero, fractional, negative or over the limit', async () => {
    const { store } = memory({}, RZP)
    for (const q of [0, -1, 1.5, 6, 'x']) expect((await call(ctxOf(store), 'checkout.create', { item: 'tee', quantity: q })).status).toBe(400)
  })
  it('refuses an order above the owner\'s ceiling and a bad email', async () => {
    const files = cfgFiles({ ...CHECKOUT, maxTotal: 60000 })
    const { store } = memory({ files }, RZP)
    expect((await call(ctxOf(store), 'checkout.create', { item: 'tee', quantity: 2 })).status).toBe(400)
    expect((await call(ctxOf(store), 'checkout.create', { item: 'mug', email: 'not an email' })).status).toBe(400)
  })
  it('does nothing for an unpublished project, a missing project or a project with no payments set up', async () => {
    expect((await call(ctxOf(memory({ is_public: false }, RZP).store), 'checkout.create', { item: 'tee' })).status).toBe(404)
    expect((await call(ctxOf(memory({ files: {} }, RZP).store), 'checkout.create', { item: 'tee' })).status).toBe(404)
    expect((await handleAppFunction({ projectId: '22222222-2222-4222-8222-222222222222', action: 'checkout.create', input: { item: 'tee' } }, ctxOf(memory({}, RZP).store))).status).toBe(404)
    expect((await handleAppFunction({ projectId: 'nope', action: 'checkout.create' }, ctxOf(memory().store))).status).toBe(400)
  })
  it('says the shop cannot take payments when the owner has not saved keys, without creating an order', async () => {
    const { store, orders } = memory({}, {})
    expect((await call(ctxOf(store), 'checkout.create', { item: 'tee' })).status).toBe(503)
    expect(orders).toEqual([])
  })
  it('marks the order failed and charges nothing when the provider refuses', async () => {
    const { store, orders } = memory({}, RZP)
    const r = await call(ctxOf(store, { fetcher: async () => ({ status: 500, text: '{}' }) }), 'checkout.create', { item: 'tee' })
    expect(r.status).toBe(502)
    expect(orders[0].status).toBe('failed')
  })
  it('stripe: sends the owner\'s price and returns only the checkout address, success back to the published app', async () => {
    const files = cfgFiles(STRIPE_CFG)
    const { store, orders } = memory({ files }, { PAY_STRIPE_SECRET_KEY: 'sk_test_zzz' })
    let url = ''; let auth = ''; let body = ''
    const fetcher: Fetcher = async (u, init) => { url = u; auth = init.headers.Authorization; body = init.body ?? ''; return { status: 200, text: '{"id":"cs_1","url":"https://checkout.stripe.com/c/pay/cs_1"}' } }
    const r = await call(ctxOf(store, { fetcher }), 'checkout.create', { item: 'pro', quantity: 1 })
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions')
    expect(auth).toBe('Bearer sk_test_zzz')
    expect(decodeURIComponent(body)).toContain('unit_amount]=2900')
    expect(decodeURIComponent(body)).toContain(`success_url=https://wyberai.com/app/shop?paid=${orders[0].id}`)
    expect(r.body).toEqual({ ok: true, provider: 'stripe', orderId: orders[0].id, url: 'https://checkout.stripe.com/c/pay/cs_1' })
    expect(JSON.stringify(r.body)).not.toContain('sk_test')
  })
  it('limits how often one visitor can start a payment', async () => {
    const { store } = memory({}, RZP)
    expect((await call(ctxOf(store, { allow: () => false }), 'checkout.create', { item: 'tee' })).status).toBe(429)
  })
})

describe('confirming and reading an order', () => {
  const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')
  async function started() {
    const m = memory({}, RZP)
    const fetcher: Fetcher = async () => ({ status: 200, text: '{"id":"order_X"}' })
    const r = await call(ctxOf(m.store, { fetcher }), 'checkout.create', { item: 'tee' })
    return { ...m, orderId: String(r.body.orderId) }
  }
  it('marks paid only with a valid signed receipt', async () => {
    const { store, orders, orderId } = await started()
    const bad = await call(ctxOf(store), 'checkout.confirm', { orderId, paymentId: 'pay_1', signature: 'nope' })
    expect(bad.status).toBe(400); expect(orders[0].status).toBe('created')
    const good = await call(ctxOf(store), 'checkout.confirm', { orderId, paymentId: 'pay_1', signature: sign('sek', 'order_X|pay_1') })
    expect(good.body).toEqual({ ok: true, status: 'paid' }); expect(orders[0].status).toBe('paid')
  })
  it('a failed order cannot be turned into a paid one with a receipt', async () => {
    const { store, orders, orderId } = await started()
    orders[0].status = 'failed'
    const r = await call(ctxOf(store), 'checkout.confirm', { orderId, paymentId: 'pay_1', signature: sign('sek', 'order_X|pay_1') })
    expect(r.body).toMatchObject({ ok: false, status: 'failed' })
  })
  it('status tells the buyer where the order is, and nothing about others', async () => {
    const { store, orderId } = await started()
    expect((await call(ctxOf(store), 'checkout.status', { orderId })).body).toMatchObject({ ok: true, status: 'created', item: 'T-shirt' })
    expect((await call(ctxOf(store), 'checkout.status', { orderId: '99999999-9999-4999-8999-999999999999' })).status).toBe(404)
  })
})

describe('webhooks', () => {
  const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')
  it('razorpay: a signed order.paid with the right amount settles the order once', async () => {
    const m = memory({}, RZP)
    const r = await call(ctxOf(m.store, { fetcher: async () => ({ status: 200, text: '{"id":"order_X"}' }) }), 'checkout.create', { item: 'tee' })
    const raw = JSON.stringify({ event: 'order.paid', payload: { payment: { entity: { order_id: 'order_X', amount: 49900, currency: 'INR' } } } })
    const h = (n: string) => (n === 'x-razorpay-signature' ? sign('whsec', raw) : null)
    expect((await handleWebhook('razorpay', PID, raw, h, ctxOf(m.store))).status).toBe(200)
    expect(m.orders[0].status).toBe('paid')
    expect((await handleWebhook('razorpay', PID, raw, h, ctxOf(m.store))).status).toBe(200)
    expect(r.status).toBe(200)
  })
  it('razorpay: a wrong amount is recorded as a mismatch, never as paid; a bad signature is refused', async () => {
    const m = memory({}, RZP)
    await call(ctxOf(m.store, { fetcher: async () => ({ status: 200, text: '{"id":"order_X"}' }) }), 'checkout.create', { item: 'tee' })
    const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { order_id: 'order_X', amount: 100, currency: 'INR' } } } })
    expect((await handleWebhook('razorpay', PID, raw, () => 'bad', ctxOf(m.store))).status).toBe(400)
    expect(m.orders[0].status).toBe('created')
    await handleWebhook('razorpay', PID, raw, n => (n === 'x-razorpay-signature' ? sign('whsec', raw) : null), ctxOf(m.store))
    expect(m.orders[0].status).toBe('mismatch')
  })
  it('stripe: completed and paid with the right total settles; an old signature is refused', async () => {
    const files = cfgFiles(STRIPE_CFG)
    const m = memory({ files }, { PAY_STRIPE_SECRET_KEY: 'sk', PAY_STRIPE_WEBHOOK_SECRET: 'whsec_s' })
    await call(ctxOf(m.store, { fetcher: async () => ({ status: 200, text: '{"id":"cs_1","url":"https://c"}' }) }), 'checkout.create', { item: 'pro' })
    const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: m.orders[0].id, payment_status: 'paid', amount_total: 2900, currency: 'usd' } } })
    const t = 1_800_000_000
    const hdr = `t=${t},v1=${sign('whsec_s', `${t}.${raw}`)}`
    const h = (n: string) => (n === 'stripe-signature' ? hdr : null)
    expect((await handleWebhook('stripe', PID, raw, h, ctxOf(m.store, { now: () => (t + 4000) * 1000 }))).status).toBe(400)
    expect(m.orders[0].status).toBe('created')
    expect((await handleWebhook('stripe', PID, raw, h, ctxOf(m.store, { now: () => (t + 5) * 1000 }))).status).toBe(200)
    expect(m.orders[0].status).toBe('paid')
  })
  it('a webhook for the wrong provider or a project with no webhook secret does nothing', async () => {
    const m = memory({}, RZP)
    expect((await handleWebhook('stripe', PID, '{}', () => null, ctxOf(m.store))).status).toBe(404)
    const m2 = memory({}, { PAY_RAZORPAY_KEY_ID: 'a', PAY_RAZORPAY_KEY_SECRET: 'b' })
    expect((await handleWebhook('razorpay', PID, '{}', () => 'x', ctxOf(m2.store))).status).toBe(503)
  })
})
