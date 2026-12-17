// Subscriptions through the gateway. The one-off payment path (handler.ts) is unchanged; this adds what repeats:
//   - starting one (the price and the billing period come from the owner's list, never from the request)
//   - keeping its state from the provider's signed messages (a cancelled subscription is never revived by a late or repeated message)
//   - telling a signed-in member whether they are subscribed, and letting them cancel. Who they are is taken from their own database's sign-in
//     server, with a confirmed email address, never from anything the page claims.
import type { CheckoutConfig, PayItem, Provider } from './config'
import type { Fetcher, NewOrder } from './providers'
import { stripeForm } from './providers'
import type { OrderRow, ProjectRow } from './store'

export type SubStatus = 'active' | 'past_due' | 'cancelled'
export interface SubRow { id: string; project_id: string; order_id: string | null; provider: Provider; provider_ref: string; item_key: string; item_name: string; amount: number; currency: string; billing: 'month' | 'year'; email: string | null; status: SubStatus; cancel_at_period_end: boolean; current_period_end: string | null }
export type NewSub = Omit<SubRow, 'id' | 'status' | 'cancel_at_period_end' | 'current_period_end'> & { current_period_end?: string | null }

export interface SubStore {
  find(projectId: string, provider: Provider, ref: string): Promise<SubRow | null>
  insert(row: NewSub): Promise<void>
  update(id: string, patch: Partial<Pick<SubRow, 'status' | 'cancel_at_period_end' | 'current_period_end'>>): Promise<void>
  forMember(projectId: string, email: string): Promise<SubRow[]>
  /** The database the app signs its members in with: from the owner's saved connection, never from the request. */
  memberSignIn(projectId: string): Promise<{ url: string; anonKey: string } | null>
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const parse = (t: string) => { try { return obj(JSON.parse(t)) } catch { return {} as Record<string, unknown> } }
const unixIso = (v: unknown): string | null => (Number(v) > 0 ? new Date(Number(v) * 1000).toISOString() : null)
const basic = (a: string, b: string) => 'Basic ' + Buffer.from(`${a}:${b}`).toString('base64')

// ── Starting ────────────────────────────────────────────────────────────────

export async function createStripeSubscription(secretKey: string, o: NewOrder, billing: 'month' | 'year', urls: { success: string; cancel: string }, http: Fetcher): Promise<{ id: string; url: string }> {
  const body = stripeForm({
    mode: 'subscription',
    line_items: [{ quantity: 1, price_data: { currency: o.currency.toLowerCase(), unit_amount: o.amount, recurring: { interval: billing }, product_data: { name: o.name } } }],
    success_url: urls.success, cancel_url: urls.cancel,
    client_reference_id: o.id, metadata: { order_id: o.id }, subscription_data: { metadata: { order_id: o.id } },
    ...(o.email ? { customer_email: o.email } : {}),
  }).join('&')
  const r = await http('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + secretKey, 'Content-Type': 'application/x-www-form-urlencoded' }, body })
  const j = parse(r.text)
  if (r.status >= 300 || typeof j.id !== 'string' || typeof j.url !== 'string') throw new Error('The payment provider refused the request.')
  return { id: j.id, url: j.url }
}

/** Razorpay bills from a "plan"; one is made for this price, then the subscription, whose own hosted page takes the first payment. */
export async function createRazorpaySubscription(keyId: string, keySecret: string, o: NewOrder, billing: 'month' | 'year', http: Fetcher): Promise<{ id: string; url: string }> {
  const headers = { Authorization: basic(keyId, keySecret), 'Content-Type': 'application/json' }
  const plan = await http('https://api.razorpay.com/v1/plans', { method: 'POST', headers, body: JSON.stringify({ period: billing === 'month' ? 'monthly' : 'yearly', interval: 1, item: { name: o.name, amount: o.amount, currency: o.currency } }) })
  const planId = parse(plan.text).id
  if (plan.status >= 300 || typeof planId !== 'string') throw new Error('The payment provider refused the request.')
  // total_count is how many times it can bill: ten years.
  const r = await http('https://api.razorpay.com/v1/subscriptions', { method: 'POST', headers, body: JSON.stringify({ plan_id: planId, total_count: billing === 'month' ? 120 : 10, notes: { order_id: o.id } }) })
  const j = parse(r.text)
  if (r.status >= 300 || typeof j.id !== 'string' || typeof j.short_url !== 'string') throw new Error('The payment provider refused the request.')
  return { id: j.id, url: j.short_url }
}

/** Stop billing at the end of the period already paid for. */
export async function cancelAtProvider(sub: SubRow, secrets: Record<string, string>, mode: 'test' | 'live', http: Fetcher): Promise<boolean> {
  const ref = encodeURIComponent(sub.provider_ref)
  const r = sub.provider === 'stripe'
    ? await http(`https://api.stripe.com/v1/subscriptions/${ref}`, { method: 'POST', headers: { Authorization: 'Bearer ' + secrets.PAY_STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'cancel_at_period_end=true' })
    : sub.provider === 'razorpay'
      ? await http(`https://api.razorpay.com/v1/subscriptions/${ref}/cancel`, { method: 'POST', headers: { Authorization: basic(secrets.PAY_RAZORPAY_KEY_ID, secrets.PAY_RAZORPAY_KEY_SECRET), 'Content-Type': 'application/json' }, body: JSON.stringify({ cancel_at_cycle_end: 1 }) })
      : await http(`https://${mode === 'test' ? 'test' : 'live'}.dodopayments.com/subscriptions/${ref}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + secrets.PAY_DODO_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ cancel_at_next_billing_date: true }) })
  return r.status < 300
}

// ── The provider's messages (call only after the signature has been checked) ──

export interface Change { ref: string; orderId: string; status?: SubStatus; cancelAtPeriodEnd?: boolean; periodEnd?: string | null; /** The message that first proves the subscription is running. */ starts?: boolean; paidAmount?: number; paidCurrency?: string; productId?: string; email?: string | null }

/** What a signed provider message says about a subscription, or null when it is not about one. */
export function readSubscriptionEvent(provider: Provider, event: Record<string, unknown>): Change | null {
  const type = String(event.type ?? event.event ?? '')
  if (provider === 'stripe') {
    const o = obj(obj(event.data).object)
    if (type === 'checkout.session.completed' && o.mode === 'subscription') {
      if (o.payment_status !== 'paid') return null
      return { ref: String(o.subscription ?? ''), orderId: String(o.client_reference_id ?? obj(o.metadata).order_id ?? ''), status: 'active', starts: true, paidAmount: Number(o.amount_total), paidCurrency: String(o.currency ?? ''), email: String(obj(o.customer_details).email ?? '') || null }
    }
    if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
      const s = String(o.status ?? '')
      const first = obj((obj(o.items).data as unknown[] | undefined)?.[0])
      const status: SubStatus | undefined = type.endsWith('deleted') || s === 'canceled' || s === 'incomplete_expired' ? 'cancelled' : s === 'active' || s === 'trialing' ? 'active' : s === 'past_due' || s === 'unpaid' ? 'past_due' : undefined
      return { ref: String(o.id ?? ''), orderId: String(obj(o.metadata).order_id ?? ''), status, cancelAtPeriodEnd: o.cancel_at_period_end === true, periodEnd: unixIso(o.current_period_end ?? first.current_period_end) }
    }
    return null
  }
  if (provider === 'razorpay') {
    if (!type.startsWith('subscription.')) return null
    const s = obj(obj(obj(event.payload).subscription).entity)
    const pay = obj(obj(obj(event.payload).payment).entity)
    const kind = type.slice('subscription.'.length)
    const status: SubStatus | undefined = kind === 'activated' || kind === 'charged' || kind === 'resumed' ? 'active' : kind === 'pending' || kind === 'halted' || kind === 'paused' ? 'past_due' : kind === 'cancelled' || kind === 'completed' ? 'cancelled' : undefined
    return { ref: String(s.id ?? ''), orderId: String(obj(s.notes).order_id ?? ''), status, periodEnd: unixIso(s.current_end), starts: kind === 'charged', ...(kind === 'charged' ? { paidAmount: Number(pay.amount), paidCurrency: String(pay.currency ?? ''), email: String(pay.email ?? '') || null } : {}) }
  }
  if (!type.startsWith('subscription.')) return null
  const d = obj(event.data)
  const kind = type.slice('subscription.'.length)
  const status: SubStatus | undefined = kind === 'active' || kind === 'renewed' ? 'active' : kind === 'on_hold' || kind === 'failed' ? 'past_due' : kind === 'cancelled' || kind === 'expired' ? 'cancelled' : undefined
  const next = typeof d.next_billing_date === 'string' && !Number.isNaN(Date.parse(d.next_billing_date)) ? new Date(d.next_billing_date).toISOString() : null
  return { ref: String(d.subscription_id ?? ''), orderId: String(obj(d.metadata).order_id ?? ''), status, periodEnd: next, cancelAtPeriodEnd: d.cancel_at_next_billing_date === true, starts: kind === 'active', productId: String(d.product_id ?? ''), email: String(obj(d.customer).email ?? '') || null }
}

export interface ApplyDeps {
  subs: SubStore
  project: ProjectRow
  checkout: CheckoutConfig
  getOrder: (id: string) => Promise<OrderRow | null>
  findOrderByRef: (ref: string) => Promise<OrderRow | null>
  settle: (orderId: string, status: 'paid' | 'mismatch' | 'failed') => Promise<boolean>
  onPaid: (order: OrderRow, email: string | null) => Promise<void>
}

export async function applySubscriptionChange(provider: Provider, c: Change, d: ApplyDeps): Promise<'applied' | 'ignored'> {
  if (!c.ref) return 'ignored'
  const existing = await d.subs.find(d.project.id, provider, c.ref)

  if (!existing) {
    // A new subscription is only recorded against an order this gateway created for a recurring item.
    if (!c.starts) return 'ignored'
    const order = (c.orderId ? await d.getOrder(c.orderId) : null) ?? await d.findOrderByRef(c.ref)
    if (!order || order.provider !== provider) return 'ignored'
    const item = Object.prototype.hasOwnProperty.call(d.checkout.items, order.item_key) ? d.checkout.items[order.item_key] : undefined
    if (!item?.billing) return 'ignored'
    // Dodo charges the product's own price (plus tax), so the product is what is checked; the others report the amount charged.
    const ok = provider === 'dodo'
      ? !!item.productId && c.productId === item.productId
      : c.paidAmount === order.amount && String(c.paidCurrency ?? '').toUpperCase() === order.currency.toUpperCase()
    const moved = await d.settle(order.id, ok ? 'paid' : 'mismatch')
    if (!ok) return 'ignored'
    // An order already settled as anything else must not start a subscription.
    if (!moved && (await d.getOrder(order.id))?.status !== 'paid') return 'ignored'
    const email = order.email || c.email || null
    await d.subs.insert({ project_id: d.project.id, order_id: order.id, provider, provider_ref: c.ref, item_key: order.item_key, item_name: order.item_name, amount: order.amount, currency: order.currency, billing: item.billing, email: email?.toLowerCase() ?? null, current_period_end: c.periodEnd ?? null })
    if (moved) await d.onPaid(order, email)
    return 'applied'
  }

  if (existing.status === 'cancelled') return 'ignored'
  const patch: Parameters<SubStore['update']>[1] = {}
  if (c.status) patch.status = c.status
  if (c.cancelAtPeriodEnd !== undefined) patch.cancel_at_period_end = c.cancelAtPeriodEnd
  // The paid-up date only moves forward, so an older message arriving late cannot take time away.
  if (c.periodEnd && (!existing.current_period_end || Date.parse(c.periodEnd) > Date.parse(existing.current_period_end))) patch.current_period_end = c.periodEnd
  if (Object.keys(patch).length) await d.subs.update(existing.id, patch)
  return 'applied'
}

// ── Members ─────────────────────────────────────────────────────────────────

/** Is access still owed: running, or cancelled but paid up to a later date. A failed renewal is not access. */
export const entitled = (s: SubRow, now: number): boolean => s.status === 'active' || (s.status === 'cancelled' && !!s.current_period_end && Date.parse(s.current_period_end) > now)

/** Who is signed in, according to the app's own database. Null unless it says the email address is confirmed. */
export async function verifiedMember(signIn: { url: string; anonKey: string }, token: string, http: Fetcher): Promise<string | null> {
  if (!/^https:\/\/[a-z0-9]{15,40}\.supabase\.co$/.test(signIn.url) || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) || token.length > 4000) return null
  const r = await http(`${signIn.url}/auth/v1/user`, { method: 'GET', headers: { apikey: signIn.anonKey, Authorization: 'Bearer ' + token } })
  if (r.status !== 200) return null
  const u = parse(r.text)
  const email = typeof u.email === 'string' ? u.email.toLowerCase() : ''
  return email && (u.email_confirmed_at || u.confirmed_at) ? email : null
}

export const planSummary = (s: SubRow, now: number) => ({ item: s.item_key, name: s.item_name, status: s.status, active: entitled(s, now), until: s.current_period_end, cancelling: s.cancel_at_period_end || (s.status === 'cancelled') })

export type { PayItem }
