import { describe, it, expect } from 'vitest'
import { createHmac } from 'crypto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { transform } from 'esbuild'
import { parseCheckout, configFileContent } from './config'
import { handleAppFunction, handleWebhook, type Ctx } from './handler'
import { entitled, verifiedMember, type SubRow, type SubStore } from './subscriptions'
import { clientSource } from './client-file'
import type { Fetcher } from './providers'
import type { AppFnStore, NewOrderRow, OrderRow, ProjectRow } from './store'

const PID = '11111111-1111-4111-8111-111111111111'
const NOW = 1_800_000_000_000
const SECRETS: Record<string, string> = { PAY_STRIPE_SECRET_KEY: 'sk', PAY_STRIPE_WEBHOOK_SECRET: 'wh', PAY_RAZORPAY_KEY_ID: 'rk', PAY_RAZORPAY_KEY_SECRET: 'rs', PAY_RAZORPAY_WEBHOOK_SECRET: 'wh' }
const SIGNIN = { url: 'https://abcdefghijklmnopqrst.supabase.co', anonKey: 'anon' }
const TOKEN = 'aaa.bbb.ccc'

function world(provider: 'stripe' | 'razorpay', member: { email: string; confirmed: boolean } | null = { email: 'asha@x.com', confirmed: true }) {
  const cfg = parseCheckout({ provider, currency: 'INR', items: { pro: { name: 'Pro', amount: 49900, billing: 'month' }, mug: { name: 'Mug', amount: 29900 } } })
  if (!cfg.ok) throw new Error(cfg.error)
  const project: ProjectRow = { id: PID, name: 'App', user_id: 'owner', is_public: true, published_url: 'https://wyberai.com/app/a', files: { 'app-functions.json': { content: configFileContent(cfg.checkout) } } }
  const orders: OrderRow[] = []
  const subs: SubRow[] = []
  const calls: { url: string; method: string; body?: string }[] = []
  const receipts: string[] = []
  const http: Fetcher = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body })
    if (url.endsWith('/auth/v1/user')) return member && init.headers.Authorization === 'Bearer ' + TOKEN ? { status: 200, text: JSON.stringify({ email: member.email, email_confirmed_at: member.confirmed ? 'x' : null }) } : { status: 401, text: '{}' }
    if (url.includes('/v1/plans')) return { status: 200, text: '{"id":"plan_1"}' }
    if (url.includes('razorpay.com/v1/subscriptions') && !url.includes('/cancel')) return { status: 200, text: '{"id":"sub_R","short_url":"https://rzp.io/i/x"}' }
    if (url.includes('checkout/sessions')) return { status: 200, text: '{"id":"cs_1","url":"https://checkout.stripe.com/x"}' }
    return { status: 200, text: '{}' }
  }
  const store: AppFnStore = {
    async project(id) { return id === PID ? project : null },
    async ownerSecrets(_o, names) { return Object.fromEntries(names.filter(n => SECRETS[n]).map(n => [n, SECRETS[n]])) },
    async createOrder(row: NewOrderRow) { const o: OrderRow = { ...row, id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(orders.length + 1).padStart(12, '0')}`, provider_ref: null, status: 'created', created_at: 'now', paid_at: null }; orders.push(o); return o },
    async setProviderRef(id, ref) { orders.find(o => o.id === id)!.provider_ref = ref },
    async getOrder(_p, id) { return orders.find(o => o.id === id) ?? null },
    async findOrderByRef(_p, pr, ref) { return orders.find(o => o.provider === pr && o.provider_ref === ref) ?? null },
    async settle(id, status) { const o = orders.find(x => x.id === id); if (!o || o.status !== 'created') return false; o.status = status; return true },
  }
  const subStore: SubStore = {
    async find(_p, pr, ref) { return subs.find(s => s.provider === pr && s.provider_ref === ref) ?? null },
    async insert(row) { subs.push({ ...row, id: `s${subs.length + 1}`, status: 'active', cancel_at_period_end: false, current_period_end: row.current_period_end ?? null }) },
    async update(id, patch) { Object.assign(subs.find(s => s.id === id)!, patch) },
    async forMember(_p, email) { return subs.filter(s => s.email === email) },
    async memberSignIn() { return SIGNIN },
  }
  const ctx: Ctx = { store, subs: subStore, ip: '1.1.1.1', allow: () => true, fetcher: http, now: () => NOW, onPaid: async o => { receipts.push(o.id) } }
  const call = (action: string, input: unknown) => handleAppFunction({ projectId: PID, action, input }, ctx)
  const hook = (event: unknown) => {
    const raw = JSON.stringify(event)
    const t = Math.floor(NOW / 1000)
    const headers: Record<string, string> = provider === 'stripe'
      ? { 'stripe-signature': `t=${t},v1=${createHmac('sha256', 'wh').update(`${t}.${raw}`).digest('hex')}` }
      : { 'x-razorpay-signature': createHmac('sha256', 'wh').update(raw).digest('hex') }
    return handleWebhook(provider, PID, raw, n => headers[n] ?? null, ctx)
  }
  return { orders, subs, calls, receipts, call, hook, ctx }
}

const started = (orderId: string, over: Record<string, unknown> = {}) => ({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', payment_status: 'paid', subscription: 'sub_1', client_reference_id: orderId, amount_total: 49900, currency: 'inr', customer_details: { email: 'ASHA@x.com' }, ...over } } })
const updated = (status: string, end: number, over: Record<string, unknown> = {}) => ({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status, current_period_end: end, ...over } } })
const END = Math.floor(NOW / 1000) + 30 * 86400

describe('the price list', () => {
  it('holds one of a subscription and refuses an unknown billing period', () => {
    const r = parseCheckout({ provider: 'stripe', currency: 'USD', items: { a: { name: 'A', amount: 500, billing: 'month', maxQuantity: 9 } } })
    expect(r.ok && r.checkout.items.a.maxQuantity).toBe(1)
    expect(parseCheckout({ provider: 'stripe', currency: 'USD', items: { a: { name: 'A', amount: 500, billing: 'week' } } }).ok).toBe(false)
  })
})

describe('a stripe subscription', () => {
  it('starts with the owner\'s price and period, whatever the page asks', async () => {
    const w = world('stripe')
    const r = await w.call('checkout.create', { item: 'pro', quantity: 1, amount: 1, billing: 'year' })
    expect(r.body).toMatchObject({ ok: true, subscription: true, url: 'https://checkout.stripe.com/x' })
    const sent = decodeURIComponent(w.calls[0].body!)
    expect(sent).toContain('mode=subscription')
    expect(sent).toContain('[unit_amount]=49900')
    expect(sent).toContain('[recurring][interval]=month')
  })
  it('is recorded once from the signed message, with one receipt', async () => {
    const w = world('stripe')
    await w.call('checkout.create', { item: 'pro' })
    await w.hook(started(w.orders[0].id))
    await w.hook(started(w.orders[0].id))
    expect(w.subs).toHaveLength(1)
    expect(w.subs[0]).toMatchObject({ email: 'asha@x.com', billing: 'month', status: 'active' })
    expect(w.orders[0].status).toBe('paid')
    expect(w.receipts).toHaveLength(1)
  })
  it('is not recorded when the amount charged is not the price', async () => {
    const w = world('stripe')
    await w.call('checkout.create', { item: 'pro' })
    await w.hook(started(w.orders[0].id, { amount_total: 100 }))
    expect(w.subs).toHaveLength(0)
    expect(w.orders[0].status).toBe('mismatch')
  })
  it('is not made from a one-off item, or from a message about an unknown order', async () => {
    const w = world('stripe')
    await w.call('checkout.create', { item: 'mug' })
    await w.hook(started(w.orders[0].id, { amount_total: 29900 }))
    await w.hook(started('bbbbbbbb-bbbb-4bbb-8bbb-000000000009'))
    expect(w.subs).toHaveLength(0)
  })
  it('follows renewals and failures, never moves the paid-up date back, and stays cancelled', async () => {
    const w = world('stripe')
    await w.call('checkout.create', { item: 'pro' })
    await w.hook(started(w.orders[0].id))
    await w.hook(updated('active', END))
    await w.hook(updated('active', END - 86400))
    expect(w.subs[0].current_period_end).toBe(new Date(END * 1000).toISOString())
    await w.hook(updated('past_due', END))
    expect(w.subs[0].status).toBe('past_due')
    await w.hook({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled' } } })
    await w.hook(updated('active', END + 86400))
    expect(w.subs[0].status).toBe('cancelled')
  })
  it('refuses an unsigned message', async () => {
    const w = world('stripe')
    const r = await handleWebhook('stripe', PID, JSON.stringify(started('x')), () => null, w.ctx)
    expect(r.status).toBe(400)
  })
})

describe('a razorpay subscription', () => {
  it('makes a plan and opens the provider\'s page, then is recorded on the first charge', async () => {
    const w = world('razorpay')
    const r = await w.call('checkout.create', { item: 'pro', email: 'asha@x.com' })
    expect(r.body).toMatchObject({ subscription: true, url: 'https://rzp.io/i/x' })
    expect(JSON.parse(w.calls[0].body!)).toMatchObject({ period: 'monthly', item: { amount: 49900, currency: 'INR' } })
    const event = (kind: string, amount = 49900) => ({ event: `subscription.${kind}`, payload: { subscription: { entity: { id: 'sub_R', current_end: END, notes: { order_id: w.orders[0].id } } }, payment: { entity: { amount, currency: 'INR' } } } })
    await w.hook(event('charged'))
    expect(w.subs).toHaveLength(1)
    await w.hook(event('halted'))
    expect(w.subs[0].status).toBe('past_due')
    await w.hook(event('cancelled'))
    expect(w.subs[0].status).toBe('cancelled')
  })
})

describe('members', () => {
  const subscribed = async (member?: { email: string; confirmed: boolean } | null) => {
    const w = world('stripe', member === undefined ? { email: 'asha@x.com', confirmed: true } : member)
    await w.call('checkout.create', { item: 'pro' })
    await w.hook(started(w.orders[0].id))
    await w.hook(updated('active', END))
    return w
  }
  it('are told they are subscribed', async () => {
    const w = await subscribed()
    expect((await w.call('subscription.mine', { token: TOKEN })).body).toMatchObject({ ok: true, active: true })
  })
  it('someone else is not', async () => {
    const w = await subscribed({ email: 'eve@x.com', confirmed: true })
    expect((await w.call('subscription.mine', { token: TOKEN })).body).toMatchObject({ ok: true, active: false, plans: [] })
  })
  it('an unconfirmed address, a bad token or an email sent by the page proves nothing', async () => {
    const w = await subscribed({ email: 'asha@x.com', confirmed: false })
    expect((await w.call('subscription.mine', { token: TOKEN })).status).toBe(401)
    expect((await w.call('subscription.mine', { token: 'x.y.z', email: 'asha@x.com' })).status).toBe(401)
    expect((await w.call('subscription.mine', { email: 'asha@x.com' })).status).toBe(401)
  })
  it('can cancel their own, and keep access until the paid-up date', async () => {
    const w = await subscribed()
    expect((await w.call('subscription.cancel', { token: TOKEN })).body).toMatchObject({ ok: true, cancelled: 1 })
    expect(w.calls.some(c => c.url === 'https://api.stripe.com/v1/subscriptions/sub_1' && c.body === 'cancel_at_period_end=true')).toBe(true)
    expect(w.subs[0].cancel_at_period_end).toBe(true)
    await w.hook({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled' } } })
    expect(entitled(w.subs[0], NOW)).toBe(true)
    expect(entitled(w.subs[0], END * 1000 + 1000)).toBe(false)
  })
  it('only the app\'s own Supabase is ever asked who someone is', async () => {
    let asked = false
    const spy: Fetcher = async () => { asked = true; return { status: 200, text: '{}' } }
    expect(await verifiedMember({ url: 'https://evil.example.com', anonKey: 'a' }, TOKEN, spy)).toBeNull()
    expect(asked).toBe(false)
  })
})

describe('the app file and the table', () => {
  it('gives every provider the member calls, and compiles', async () => {
    for (const provider of ['stripe', 'razorpay', 'dodo'] as const) {
      const src = clientSource(PID, 'https://wyberai.com', provider)
      expect(src).toContain('export async function mySubscription')
      await expect(transform(src, { loader: 'ts' })).resolves.toBeTruthy()
    }
  })
  it('the table is closed to everyone but the server', async () => {
    const db = new PGlite()
    await db.exec(`create role anon nologin; create role authenticated nologin; create table projects (id uuid primary key); create table app_orders (id uuid primary key);
      grant usage on schema public to anon, authenticated; alter default privileges in schema public grant all on tables to anon, authenticated;`)
    const sql = readFileSync('supabase/migrations/20261207160000_app_subscriptions.sql', 'utf8')
    await db.exec(sql); await db.exec(sql)
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`)
      await expect(db.query('select * from app_subscriptions')).rejects.toThrow(/permission denied/)
      await db.exec('reset role')
    }
  }, 60_000)
})
