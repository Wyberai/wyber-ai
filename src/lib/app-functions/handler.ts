// The gateway for published web apps. A published app is a page in a sandbox: it has no server of its own and must never hold a key. It asks
// this gateway to do one of a short fixed list of things, and the gateway uses the key the project's owner saved in their vault.
//   checkout.create   pick an item and a quantity; the price comes from the owner's app-functions.json, never from the request
//   checkout.confirm  Razorpay only: the browser hands back the signed receipt of a payment, which is checked with the key secret
//   checkout.status   has this order been paid
// Providers also tell us directly (webhooks), which is the safer record of a payment: see handleWebhook.
import { readConfig, SECRET_NAMES, type CheckoutConfig } from './config'
import { KeyRefused, createDodoCheckout, createRazorpayOrder, createStripeSession, realFetch, verifyRazorpayPayment, verifyRazorpayWebhook, verifyStandardWebhook, verifyStripeSignature, type Fetcher } from './providers'
import type { AppFnStore, OrderRow, ProjectRow } from './store'
import { applySubscriptionChange, cancelAtProvider, createRazorpaySubscription, createStripeSubscription, entitled, planSummary, readSubscriptionEvent, verifiedMember, type SubStore } from './subscriptions'

export interface Ctx {
  store: AppFnStore; ip: string; allow: (key: string, max: number, windowMs: number) => boolean; fetcher?: Fetcher; now?: () => number
  /** Called once, when an order first becomes paid. Receipts go here. Never throws into the payment. */
  onPaid?: (order: OrderRow, project: ProjectRow, buyerEmail: string | null) => Promise<void>
  /** Without this, recurring items cannot be sold. */
  subs?: SubStore
  /** The provider does not accept the owner's saved key: the owner needs to hear about it, the visitor only needs to know the shop cannot take payments. Never throws into the payment. */
  onKeyRefused?: (project: ProjectRow, provider: string) => Promise<void>
}
export type Reply = { status: number; body: Record<string, unknown> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]{1,100}@[^\s@]{1,100}\.[^\s@]{2,30}$/
const fail = (status: number, error: string): Reply => ({ status, body: { ok: false, error } })
const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

async function load(store: AppFnStore, projectId: unknown): Promise<{ project: ProjectRow; checkout: CheckoutConfig } | Reply> {
  if (typeof projectId !== 'string' || !UUID.test(projectId)) return fail(400, 'Missing project.')
  const project = await store.project(projectId)
  // A project that is not published is not reachable from outside, and says nothing about whether it exists.
  if (!project || !project.is_public || !project.published_url) return fail(404, 'Not available.')
  const cfg = readConfig(project.files as Record<string, { content?: string } | string>)
  if (!cfg.ok) return fail(404, 'Payments are not set up for this app.')
  return { project, checkout: cfg.checkout }
}
const isReply = (x: unknown): x is Reply => !!x && typeof x === 'object' && 'status' in x && 'body' in x

export async function handleAppFunction(input: unknown, ctx: Ctx): Promise<Reply> {
  const body = asObj(input)
  const action = String(body.action ?? '')
  if (!['checkout.create', 'checkout.confirm', 'checkout.status', 'subscription.mine', 'subscription.cancel'].includes(action)) return fail(400, 'Unknown action.')
  const loaded = await load(ctx.store, body.projectId)
  if (isReply(loaded)) return loaded
  const { project, checkout } = loaded
  const args = asObj(body.input)
  const http = ctx.fetcher ?? realFetch

  const create = action === 'checkout.create' || action === 'subscription.cancel'
  if (!ctx.allow(`appfn:${action}:${project.id}:${ctx.ip}`, create ? 20 : 60, 10 * 60_000)) return fail(429, 'Too many requests. Try again shortly.')

  if (action === 'checkout.status') {
    const id = String(args.orderId ?? '')
    if (!UUID.test(id)) return fail(400, 'Missing order.')
    const o = await ctx.store.getOrder(project.id, id)
    return o ? { status: 200, body: { ok: true, status: o.status, item: o.item_name, quantity: o.quantity } } : fail(404, 'Order not found.')
  }

  if (action === 'subscription.mine' || action === 'subscription.cancel') {
    const signIn = ctx.subs ? await ctx.subs.memberSignIn(project.id) : null
    if (!ctx.subs || !signIn) return fail(503, 'Members cannot be checked: this app has no database connected.')
    const email = await verifiedMember(signIn, String(args.token ?? ''), http).catch(() => null)
    if (!email) return fail(401, 'Sign in with a confirmed email address first.')
    const now = ctx.now?.() ?? Date.now()
    const mine = await ctx.subs.forMember(project.id, email)
    if (action === 'subscription.mine') {
      const plans = mine.map(s => planSummary(s, now))
      return { status: 200, body: { ok: true, active: plans.some(p => p.active), plans } }
    }
    const live = mine.filter(s => s.status !== 'cancelled' && !s.cancel_at_period_end && (!args.item || s.item_key === String(args.item)))
    if (!live.length) return fail(404, 'There is no running subscription to cancel.')
    const keys = await ctx.store.ownerSecrets(project.user_id, [...SECRET_NAMES[checkout.provider].required])
    let stopped = 0
    for (const s of live) {
      if (s.provider !== checkout.provider) continue
      if (await cancelAtProvider(s, keys, checkout.mode ?? 'live', http).catch(() => false)) { await ctx.subs.update(s.id, { cancel_at_period_end: true }); stopped++ }
    }
    return stopped ? { status: 200, body: { ok: true, cancelled: stopped, stillActive: live.some(s => entitled(s, now)) } } : fail(502, 'The payment service did not accept the cancellation. Try again.')
  }

  const secretNames = [...SECRET_NAMES[checkout.provider].required]
  const secrets = await ctx.store.ownerSecrets(project.user_id, secretNames)
  if (secretNames.some(n => !secrets[n])) return fail(503, 'This shop cannot take payments right now.')

  if (action === 'checkout.confirm') {
    if (checkout.provider !== 'razorpay') return fail(400, 'Not available for this provider.')
    const orderId = String(args.orderId ?? '')
    if (!UUID.test(orderId)) return fail(400, 'Missing order.')
    const order = await ctx.store.getOrder(project.id, orderId)
    if (!order || order.provider !== 'razorpay' || !order.provider_ref) return fail(404, 'Order not found.')
    if (order.status === 'paid') return { status: 200, body: { ok: true, status: 'paid' } }
    if (!verifyRazorpayPayment(order.provider_ref, String(args.paymentId ?? ''), String(args.signature ?? ''), secrets.PAY_RAZORPAY_KEY_SECRET)) return fail(400, 'The payment could not be verified.')
    const moved = await ctx.store.settle(order.id, 'paid')
    if (moved) await paid(ctx, order, project, null)
    const now = moved ? 'paid' : (await ctx.store.getOrder(project.id, order.id))?.status ?? 'created'
    return { status: 200, body: { ok: now === 'paid', status: now } }
  }

  // checkout.create
  const key = String(args.item ?? '')
  const item = Object.prototype.hasOwnProperty.call(checkout.items, key) ? checkout.items[key] : undefined
  if (!item) return fail(400, 'That item is not for sale.')
  const quantity = args.quantity === undefined ? 1 : Number(args.quantity)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > item.maxQuantity) return fail(400, `Choose between 1 and ${item.maxQuantity}.`)
  const total = item.amount * quantity
  if (total > checkout.maxTotal) return fail(400, 'That order is too large.')
  const emailRaw = typeof args.email === 'string' ? args.email.trim() : ''
  if (emailRaw && !EMAIL.test(emailRaw)) return fail(400, 'That email address does not look right.')

  const order = await ctx.store.createOrder({ project_id: project.id, provider: checkout.provider, item_key: key, item_name: item.name, quantity, amount: total, currency: checkout.currency, email: emailRaw || null })
  if (!order) return fail(500, 'Could not start the payment.')
  const spec = { id: order.id, name: item.name, amount: total, quantity, currency: checkout.currency, email: emailRaw || null }
  try {
    if (item.billing && checkout.provider !== 'dodo') {
      if (!ctx.subs) throw new Error('subscriptions are not available')
      const home = project.published_url!
      const s = checkout.provider === 'stripe'
        ? await createStripeSubscription(secrets.PAY_STRIPE_SECRET_KEY, spec, item.billing, { success: `${home}${home.includes('?') ? '&' : '?'}paid=${order.id}`, cancel: home }, http)
        : await createRazorpaySubscription(secrets.PAY_RAZORPAY_KEY_ID, secrets.PAY_RAZORPAY_KEY_SECRET, spec, item.billing, http)
      await ctx.store.setProviderRef(order.id, s.id)
      return { status: 200, body: { ok: true, provider: checkout.provider, subscription: true, orderId: order.id, url: s.url } }
    }
    if (checkout.provider === 'dodo') {
      const home = project.published_url!
      const d = await createDodoCheckout(secrets.PAY_DODO_API_KEY, checkout.mode ?? 'live', spec, item.productId ?? '', `${home}${home.includes('?') ? '&' : '?'}paid=${order.id}`, http)
      await ctx.store.setProviderRef(order.id, d.id)
      return { status: 200, body: { ok: true, provider: 'dodo', orderId: order.id, url: d.url } }
    }
    if (checkout.provider === 'stripe') {
      const home = project.published_url!
      const s = await createStripeSession(secrets.PAY_STRIPE_SECRET_KEY, spec, { success: `${home}${home.includes('?') ? '&' : '?'}paid=${order.id}`, cancel: home }, http)
      await ctx.store.setProviderRef(order.id, s.id)
      return { status: 200, body: { ok: true, provider: 'stripe', orderId: order.id, url: s.url } }
    }
    const r = await createRazorpayOrder(secrets.PAY_RAZORPAY_KEY_ID, secrets.PAY_RAZORPAY_KEY_SECRET, spec, http)
    await ctx.store.setProviderRef(order.id, r.id)
    return { status: 200, body: { ok: true, provider: 'razorpay', orderId: order.id, keyId: secrets.PAY_RAZORPAY_KEY_ID, razorpayOrderId: r.id, amount: total, currency: checkout.currency, name: item.name } }
  } catch (e) {
    await ctx.store.settle(order.id, 'failed')
    if (e instanceof KeyRefused) {
      try { await ctx.onKeyRefused?.(project, checkout.provider) } catch (err) { console.error('[app-fn] owner alert failed:', String(err).slice(0, 200)) }
      return fail(503, 'This shop cannot take payments right now. Nothing was charged.')
    }
    return fail(502, 'The payment service did not answer. Nothing was charged.')
  }
}

/**
 * A provider telling us a payment happened. The signature is checked with the owner's webhook secret before anything is read, the amount the
 * provider reports must equal the amount we asked for (an underpayment is recorded as a mismatch, not as paid), and a repeated message changes nothing.
 */
export async function handleWebhook(provider: string, projectId: string, raw: string, headers: (name: string) => string | null, ctx: Ctx): Promise<Reply> {
  const loaded = await load(ctx.store, projectId)
  if (isReply(loaded)) return loaded
  const { project, checkout } = loaded
  if (provider !== checkout.provider) return fail(404, 'Not available.')
  const secrets = await ctx.store.ownerSecrets(project.user_id, [SECRET_NAMES[provider].webhook])
  const secret = secrets[SECRET_NAMES[provider].webhook]
  if (!secret) return fail(503, 'Webhook secret not saved.')
  const now = Math.floor((ctx.now?.() ?? Date.now()) / 1000)
  let event: Record<string, unknown>

  if (provider === 'stripe') {
    if (!verifyStripeSignature(raw, headers('stripe-signature'), secret, now)) return fail(400, 'Bad signature.')
    try { event = JSON.parse(raw) } catch { return fail(400, 'Bad body.') }
    const sub = await handleSubscription('stripe', event, ctx, project, checkout)
    if (sub) return sub
    const type = String(event.type ?? '')
    const obj = asObj(asObj(event.data).object)
    const orderId = String(obj.client_reference_id ?? asObj(obj.metadata).order_id ?? '')
    if (!UUID.test(orderId)) return { status: 200, body: { ok: true, ignored: true } }
    const order = await ctx.store.getOrder(project.id, orderId)
    if (!order) return { status: 200, body: { ok: true, ignored: true } }
    if (type === 'checkout.session.expired') { await ctx.store.settle(order.id, 'failed'); return { status: 200, body: { ok: true } } }
    if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
      if (obj.payment_status !== 'paid') return { status: 200, body: { ok: true, ignored: true } }
      await settleChecked(ctx, project, order, Number(obj.amount_total), String(obj.currency ?? ''), String(asObj(obj.customer_details).email ?? '') || null)
    }
    return { status: 200, body: { ok: true } }
  }

  if (provider === 'dodo') {
    if (!verifyStandardWebhook(raw, headers('webhook-id'), headers('webhook-timestamp'), headers('webhook-signature'), secret, now)) return fail(400, 'Bad signature.')
    try { event = JSON.parse(raw) } catch { return fail(400, 'Bad body.') }
    const sub = await handleSubscription('dodo', event, ctx, project, checkout)
    if (sub) return sub
    const data = asObj(event.data)
    const orderId = String(asObj(data.metadata).order_id ?? '')
    if (!UUID.test(orderId)) return { status: 200, body: { ok: true, ignored: true } }
    const order = await ctx.store.getOrder(project.id, orderId)
    if (!order) return { status: 200, body: { ok: true, ignored: true } }
    // A recurring order is recorded from the subscription messages, not from the payment ones.
    if (checkout.items[order.item_key]?.billing) return { status: 200, body: { ok: true, ignored: true } }
    const type = String(event.type ?? '')
    // A signed event is not enough: it must be a payment for the product and quantity this order was created for. Anyone can start a Dodo payment of
    // their own (for a cheaper product, say) and try to attach one of our order ids to it, so the product is checked against our price list here.
    // Dodo may add tax or show another currency, so the amount is only compared when it is reported in the order's own currency.
    if (type === 'payment.succeeded') {
      const ok = dodoPaymentMatches(data, order, checkout)
      const moved = await ctx.store.settle(order.id, ok ? 'paid' : 'mismatch')
      if (moved && ok) await paid(ctx, order, project, String(asObj(data.customer).email ?? '') || null)
    } else if (type === 'payment.failed') await ctx.store.settle(order.id, 'failed')
    return { status: 200, body: { ok: true } }
  }

  // razorpay
  if (!verifyRazorpayWebhook(raw, headers('x-razorpay-signature'), secret)) return fail(400, 'Bad signature.')
  try { event = JSON.parse(raw) } catch { return fail(400, 'Bad body.') }
  const sub = await handleSubscription('razorpay', event, ctx, project, checkout)
  if (sub) return sub
  const type = String(event.type ?? event.event ?? '')
  if (type === 'order.paid' || type === 'payment.captured') {
    const pay = asObj(asObj(asObj(event.payload).payment).entity)
    const ref = String(pay.order_id ?? '')
    const order = ref ? await ctx.store.findOrderByRef(project.id, 'razorpay', ref) : null
    if (order) await settleChecked(ctx, project, order, Number(pay.amount), String(pay.currency ?? ''), null)
  }
  return { status: 200, body: { ok: true } }
}

/** A signed message about a subscription, or null when it is about something else. */
async function handleSubscription(provider: 'stripe' | 'razorpay' | 'dodo', event: Record<string, unknown>, ctx: Ctx, project: ProjectRow, checkout: CheckoutConfig): Promise<Reply | null> {
  const change = readSubscriptionEvent(provider, event)
  if (!change) return null
  // Ask the provider to send it again later rather than lose it.
  if (!ctx.subs) return fail(503, 'Subscriptions are not available.')
  const done = await applySubscriptionChange(provider, change, {
    subs: ctx.subs, project, checkout,
    getOrder: id => (UUID.test(id) ? ctx.store.getOrder(project.id, id) : Promise.resolve(null)),
    findOrderByRef: ref => ctx.store.findOrderByRef(project.id, provider, ref),
    settle: (id, status) => ctx.store.settle(id, status),
    onPaid: (order, email) => paid(ctx, order, project, email),
  })
  return { status: 200, body: { ok: true, ...(done === 'ignored' ? { ignored: true } : {}) } }
}

async function settleChecked(ctx: Ctx, project: ProjectRow, order: OrderRow, reportedAmount: number, reportedCurrency: string, providerEmail: string | null): Promise<void> {
  const ok = reportedAmount === order.amount && reportedCurrency.toUpperCase() === order.currency.toUpperCase()
  const moved = await ctx.store.settle(order.id, ok ? 'paid' : 'mismatch')
  if (moved && ok) await paid(ctx, order, project, providerEmail)
}

/** Receipts, once per order, after the status has really changed. A failure here is logged and never changes the order. */
async function paid(ctx: Ctx, order: OrderRow, project: ProjectRow, providerEmail: string | null): Promise<void> {
  try { await ctx.onPaid?.(order, project, order.email || providerEmail) } catch (e) { console.error('[app-fn] receipt failed:', String(e).slice(0, 200)) }
}

/** Does this Dodo payment cover exactly what the order asked for: only our price list's product for this item, in the quantity ordered, and not less than the price when the currency is ours. */
export function dodoPaymentMatches(data: Record<string, unknown>, order: OrderRow, checkout: CheckoutConfig): boolean {
  const item = Object.prototype.hasOwnProperty.call(checkout.items, order.item_key) ? checkout.items[order.item_key] : undefined
  if (!item?.productId) return false
  const cart = Array.isArray(data.product_cart) ? (data.product_cart as unknown[]).map(asObj) : []
  if (cart.length < 1 || !cart.every(e => e.product_id === item.productId)) return false
  if (cart.reduce((n, e) => n + Number(e.quantity ?? 0), 0) !== order.quantity) return false
  const reported = Number(data.total_amount)
  if (String(data.currency ?? '').toUpperCase() === order.currency.toUpperCase() && Number.isFinite(reported) && reported < order.amount) return false
  return true
}
