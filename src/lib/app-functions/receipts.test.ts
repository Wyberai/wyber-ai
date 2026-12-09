import { describe, it, expect } from 'vitest'
import { createHmac } from 'crypto'
import { buyerReceipt, ownerSale, sendReceipts } from './receipts'
import { handleAppFunction, handleWebhook, type Ctx } from './handler'
import { configFileContent, parseCheckout } from './config'
import type { AppFnStore, OrderRow, ProjectRow } from './store'

const order: OrderRow = { id: 'abcdef12-0000-4000-8000-000000000000', project_id: 'p', provider: 'razorpay', provider_ref: 'order_X', item_key: 'tee', item_name: 'T-shirt <b>', quantity: 2, amount: 99800, currency: 'INR', email: 'buyer@example.com', status: 'paid', created_at: 'now', paid_at: 'now' }

describe('receipt emails', () => {
  it('the buyer sees what they paid, with the shop name and a short order number, and nothing is injected', () => {
    const m = buyerReceipt(order, 'Tee <script>')
    expect(m.subject).toBe('Receipt from Tee <script>: 998.00 INR')
    expect(m.html).toContain('2 × T-shirt &lt;b&gt;')
    expect(m.html).not.toContain('<script>')
    expect(m.html).toContain('ABCDEF12')
    expect(m.text).toContain('Total paid: 998.00 INR')
  })
  it('the owner sees the sale and who bought', () => {
    const m = ownerSale(order, 'Tee shop', 'proj 1', 'https://wyberai.com/')
    expect(m.subject).toBe('Sale on Tee shop: 998.00 INR')
    expect(m.html).toContain('buyer@example.com')
    expect(m.html).toContain('https://wyberai.com/project/proj%201')
  })
  it('sends to whoever is known, and one failing send does not stop the other', async () => {
    const sent: string[] = []
    await sendReceipts(order, 'buyer@example.com', { ownerEmail: 'o@example.com', shop: 'S', projectId: 'p', appUrl: 'https://x', send: async m => { sent.push(m.to); if (m.to === 'buyer@example.com') throw new Error('bounce') } })
    expect(sent.sort()).toEqual(['buyer@example.com', 'o@example.com'])
    const only: string[] = []
    await sendReceipts(order, null, { ownerEmail: null, shop: 'S', projectId: 'p', appUrl: 'https://x', send: async m => { only.push(m.to) } })
    expect(only).toEqual([])
  })
})

const PID = '11111111-1111-4111-8111-111111111111'
function setup() {
  const orders: OrderRow[] = []
  const cfg = parseCheckout({ provider: 'razorpay', currency: 'INR', items: { tee: { name: 'T-shirt', amount: 49900 } } })
  if (!cfg.ok) throw new Error('cfg')
  const project: ProjectRow = { id: PID, name: 'Shop', user_id: 'o', is_public: true, published_url: 'https://wyberai.com/app/shop', files: { 'app-functions.json': { content: configFileContent(cfg.checkout) } } }
  const secrets: Record<string, string> = { PAY_RAZORPAY_KEY_ID: 'k', PAY_RAZORPAY_KEY_SECRET: 'sek', PAY_RAZORPAY_WEBHOOK_SECRET: 'wh' }
  const store: AppFnStore = {
    async project() { return project },
    async ownerSecrets(_o, names) { return Object.fromEntries(names.filter(n => secrets[n]).map(n => [n, secrets[n]])) },
    async createOrder(row) { const o = { ...row, id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', provider_ref: null, status: 'created', created_at: 'n', paid_at: null } as OrderRow; orders.push(o); return o },
    async setProviderRef(id, ref) { const o = orders.find(x => x.id === id); if (o) o.provider_ref = ref },
    async getOrder(_p, id) { return orders.find(x => x.id === id) ?? null },
    async findOrderByRef(_p, _pr, ref) { return orders.find(x => x.provider_ref === ref) ?? null },
    async settle(id, status) { const o = orders.find(x => x.id === id); if (!o || o.status !== 'created') return false; o.status = status; return true },
  }
  const calls: { order: OrderRow; buyer: string | null }[] = []
  const ctx: Ctx = { store, ip: 'i', allow: () => true, fetcher: async () => ({ status: 200, text: '{"id":"order_X"}' }), onPaid: async (o, _p, buyer) => { calls.push({ order: o, buyer }) } }
  return { ctx, orders, calls }
}
const sign = (s: string, d: string) => createHmac('sha256', s).update(d).digest('hex')

describe('when receipts are sent', () => {
  it('once, when the order first becomes paid, even if the confirmation and the webhook both arrive', async () => {
    const { ctx, calls } = setup()
    await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'tee', email: 'b@example.com' } }, ctx)
    await handleAppFunction({ projectId: PID, action: 'checkout.confirm', input: { orderId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', paymentId: 'pay_1', signature: sign('sek', 'order_X|pay_1') } }, ctx)
    const raw = JSON.stringify({ event: 'order.paid', payload: { payment: { entity: { order_id: 'order_X', amount: 49900, currency: 'INR' } } } })
    await handleWebhook('razorpay', PID, raw, n => (n === 'x-razorpay-signature' ? sign('wh', raw) : null), ctx)
    expect(calls).toHaveLength(1)
    expect(calls[0].buyer).toBe('b@example.com')
  })
  it('never for a mismatch, an unverified receipt, or an unpaid order', async () => {
    const { ctx, calls, orders } = setup()
    await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'tee' } }, ctx)
    await handleAppFunction({ projectId: PID, action: 'checkout.confirm', input: { orderId: orders[0].id, paymentId: 'pay_1', signature: 'nope' } }, ctx)
    const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { order_id: 'order_X', amount: 1, currency: 'INR' } } } })
    await handleWebhook('razorpay', PID, raw, n => (n === 'x-razorpay-signature' ? sign('wh', raw) : null), ctx)
    expect(orders[0].status).toBe('mismatch')
    expect(calls).toEqual([])
  })
  it('a receipt that fails to send does not undo or break the payment', async () => {
    const { ctx, orders } = setup()
    ctx.onPaid = async () => { throw new Error('mail down') }
    await handleAppFunction({ projectId: PID, action: 'checkout.create', input: { item: 'tee' } }, ctx)
    const r = await handleAppFunction({ projectId: PID, action: 'checkout.confirm', input: { orderId: orders[0].id, paymentId: 'pay_1', signature: sign('sek', 'order_X|pay_1') } }, ctx)
    expect(r.body).toEqual({ ok: true, status: 'paid' })
    expect(orders[0].status).toBe('paid')
  })
})
