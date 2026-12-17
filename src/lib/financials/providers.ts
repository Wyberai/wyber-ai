// Reading the person's own payment account: payments, refunds and subscriptions, with read requests only. Their key is saved encrypted
// and is only ever sent to the one service it belongs to; the addresses are fixed here, never typed in. Server only.
// Stripe: a restricted key with read access is enough. Razorpay does not issue read-only keys, so its key can do more than we ask of it:
// we only make list requests, and it can be replaced in Razorpay at any time.

import type { Fetched, Payment, Subscription } from './types'

type Fetch = typeof fetch
export type FinProviderId = 'stripe' | 'razorpay' | 'revenuecat'

export interface FinProvider { id: FinProviderId; label: string; host: string; url: string; keyHint: string; secretHint?: string; help: string }
export const FIN_PROVIDERS: FinProvider[] = [
  { id: 'stripe', label: 'Stripe', host: 'api.stripe.com', url: 'https://api.stripe.com/', keyHint: 'A restricted key: starts with rk_live_', help: 'In Stripe, open Developers, then API keys, then Create restricted key. Give it Read access to Charges, Refunds, Disputes and Subscriptions, and nothing else.' },
  { id: 'razorpay', label: 'Razorpay', host: 'api.razorpay.com', url: 'https://api.razorpay.com/', keyHint: 'Key ID: starts with rzp_live_', secretHint: 'Key secret', help: 'In Razorpay, open Account and Settings, then API keys, and generate a key. Razorpay cannot make a read-only key, so this one can do more than we use it for. Replace it in Razorpay whenever you like.' },
  { id: 'revenuecat', label: 'RevenueCat (phone apps)', host: 'api.revenuecat.com', url: 'https://api.revenuecat.com/', keyHint: 'Secret API key v2: starts with sk_', secretHint: 'Project ID', help: 'In RevenueCat, open your project, then API keys, and create a secret key (v2) with read access to Metrics. Paste it with your project ID.' },
]
export const finProviderOfUrl = (raw: string): FinProvider | null => { try { const h = new URL(raw).hostname; return FIN_PROVIDERS.find(p => p.host === h) ?? null } catch { return null } }
export const isFinancialUrl = (raw: string): boolean => !!finProviderOfUrl(raw)

const MAX_PAGES = 8
const iso = (sec: number) => new Date(sec * 1000).toISOString()
const reason = (j: unknown): string => { const e = ((j ?? {}) as { error?: { message?: string; description?: string } }).error; return String(e?.message ?? e?.description ?? 'The service refused the request.').replace(/\s+/g, ' ').slice(0, 200) }

// ── Stripe ──────────────────────────────────────────────────────────────────────────────────────────
interface StripeCharge { id: string; amount: number; currency: string; status: string; paid?: boolean; refunded?: boolean; amount_refunded?: number; disputed?: boolean; created: number; failure_message?: string | null; failure_code?: string | null; description?: string | null; payment_method_details?: { type?: string } | null }
interface StripeSub { id: string; status: string; created: number; canceled_at?: number | null; currency: string; items?: { data?: { quantity?: number; price?: { unit_amount?: number | null; recurring?: { interval?: string; interval_count?: number } | null } }[] } }

export function stripeCharge(c: StripeCharge): Payment {
  const refunded = c.amount_refunded ?? 0
  const status = c.status === 'failed' ? 'failed' : c.status === 'pending' ? 'pending' : c.disputed ? 'disputed' : c.refunded || (refunded > 0 && refunded >= c.amount) ? 'refunded' : 'paid'
  return { id: c.id, at: iso(c.created), amount: c.amount, currency: c.currency.toUpperCase(), status, refunded, method: c.payment_method_details?.type ?? undefined, reason: c.status === 'failed' ? (c.failure_message ?? c.failure_code ?? 'failed').slice(0, 80) : undefined, item: c.description?.slice(0, 60) ?? undefined }
}

const PER_MONTH: Record<string, number> = { day: 365 / 12, week: 52 / 12, month: 1, year: 1 / 12 }
export function stripeSub(s: StripeSub): Subscription {
  let monthly = 0
  for (const it of s.items?.data ?? []) {
    const r = it.price?.recurring
    if (!r || it.price?.unit_amount == null) continue
    monthly += Math.round((it.price.unit_amount * (it.quantity ?? 1) * (PER_MONTH[r.interval ?? 'month'] ?? 1)) / (r.interval_count || 1))
  }
  const status = s.status === 'active' || s.status === 'trialing' ? 'active' : s.status === 'past_due' || s.status === 'unpaid' ? 'past_due' : 'cancelled'
  return { id: s.id, status, monthly, currency: s.currency.toUpperCase(), createdAt: iso(s.created), cancelledAt: s.canceled_at ? iso(s.canceled_at) : undefined }
}

export async function fetchStripe(key: string, sinceMs: number, f: Fetch = fetch): Promise<Fetched> {
  const headers = { Authorization: `Bearer ${key}` }
  const payments: Payment[] = [], subs: Subscription[] = []
  let truncated = false
  const page = async <T extends { id: string }>(path: string, into: (x: T) => void): Promise<string | null> => {
    let after = ''
    for (let i = 0; i < MAX_PAGES; i++) {
      const res = await f(`https://api.stripe.com${path}${after ? `&starting_after=${after}` : ''}`, { headers })
      const j = await res.json().catch(() => ({})) as { data?: T[]; has_more?: boolean; error?: unknown }
      if (!res.ok) return res.status === 401 || res.status === 403 ? 'Stripe refused the key. Check it has read access to Charges and Subscriptions.' : reason(j)
      const rows = j.data ?? []
      rows.forEach(into)
      if (!j.has_more || !rows.length) return null
      after = rows[rows.length - 1].id
      if (i === MAX_PAGES - 1) truncated = true
    }
    return null
  }
  const e1 = await page<StripeCharge>(`/v1/charges?limit=100&created[gte]=${Math.floor(sinceMs / 1000)}`, c => payments.push(stripeCharge(c)))
  if (e1) return { payments: [], subs: [], truncated: false, error: e1 }
  // Subscriptions are best effort: a key without that access still gives the payments.
  await page<StripeSub>('/v1/subscriptions?status=all&limit=100', s => subs.push(stripeSub(s)))
  return { payments, subs, truncated }
}

// ── Razorpay ────────────────────────────────────────────────────────────────────────────────────────
interface RzpPayment { id: string; amount: number; currency: string; status: string; amount_refunded?: number; method?: string; created_at: number; error_description?: string | null; description?: string | null }
interface RzpSub { id: string; status: string; created_at: number; ended_at?: number | null }

export function razorpayPayment(p: RzpPayment): Payment {
  const refunded = p.amount_refunded ?? 0
  const status = p.status === 'captured' ? (refunded >= p.amount ? 'refunded' : 'paid') : p.status === 'refunded' ? 'refunded' : p.status === 'failed' ? 'failed' : 'pending'
  return { id: p.id, at: iso(p.created_at), amount: p.amount, currency: (p.currency || 'INR').toUpperCase(), status, refunded: p.status === 'refunded' ? Math.max(refunded, p.amount) : refunded, method: p.method, reason: p.status === 'failed' ? (p.error_description ?? 'failed').slice(0, 80) : undefined, item: p.description?.slice(0, 60) ?? undefined }
}
export function razorpaySub(s: RzpSub): Subscription {
  const status = s.status === 'active' || s.status === 'authenticated' ? 'active' : s.status === 'halted' || s.status === 'pending' ? 'past_due' : 'cancelled'
  return { id: s.id, status, monthly: 0, currency: 'INR', createdAt: iso(s.created_at), cancelledAt: status === 'cancelled' && s.ended_at ? iso(s.ended_at) : undefined }
}

export async function fetchRazorpay(keyId: string, secret: string, sinceMs: number, f: Fetch = fetch): Promise<Fetched> {
  const headers = { Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}` }
  const payments: Payment[] = [], subs: Subscription[] = []
  let truncated = false
  const from = Math.floor(sinceMs / 1000), to = Math.floor(Date.now() / 1000) + 60
  for (let i = 0; i < MAX_PAGES; i++) {
    const res = await f(`https://api.razorpay.com/v1/payments?count=100&skip=${i * 100}&from=${from}&to=${to}`, { headers })
    const j = await res.json().catch(() => ({})) as { items?: RzpPayment[]; error?: unknown }
    if (!res.ok) return { payments: [], subs: [], truncated: false, error: res.status === 401 ? 'Razorpay refused the key. Check the key ID and secret.' : reason(j) }
    const rows = j.items ?? []
    rows.forEach(p => payments.push(razorpayPayment(p)))
    if (rows.length < 100) break
    if (i === MAX_PAGES - 1) truncated = true
  }
  try {
    const res = await f('https://api.razorpay.com/v1/subscriptions?count=100', { headers })
    const j = await res.json().catch(() => ({})) as { items?: RzpSub[] }
    if (res.ok) (j.items ?? []).forEach(s => subs.push(razorpaySub(s)))
  } catch { /* subscriptions are best effort */ }
  return { payments, subs, truncated }
}

/** Whether the key is accepted, using one small read request. */
export async function checkFinKey(id: FinProviderId, key: string, secret: string | undefined, f: Fetch = fetch): Promise<'yes' | 'no' | 'unchecked'> {
  try {
    if (id === 'stripe') { const r = await f('https://api.stripe.com/v1/charges?limit=1', { headers: { Authorization: `Bearer ${key}` } }); return r.ok ? 'yes' : r.status === 401 || r.status === 403 ? 'no' : 'unchecked' }
    if (id === 'razorpay') { const r = await f('https://api.razorpay.com/v1/payments?count=1', { headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret ?? ''}`).toString('base64')}` } }); return r.ok ? 'yes' : r.status === 401 ? 'no' : 'unchecked' }
    if (id === 'revenuecat' && secret) { const r = await f(`https://api.revenuecat.com/v2/projects/${encodeURIComponent(secret)}/metrics/overview`, { headers: { Authorization: `Bearer ${key}` } }); return r.ok ? 'yes' : r.status === 401 || r.status === 403 ? 'no' : 'unchecked' }
  } catch { /* fall through */ }
  return 'unchecked'
}

// ── RevenueCat (phone apps) ──────────────────────────────────────────────────────────────────────────
export interface AppMetrics { metrics: { id: string; label: string; value: number; unit: string }[]; error?: string }
const LABELS: Record<string, string> = { mrr: 'Monthly recurring revenue', revenue: 'Revenue (last 28 days)', active_subscriptions: 'Active subscriptions', active_trials: 'Active trials', active_customers: 'Active customers', new_customers: 'New customers (last 28 days)' }

/** Reads the overview figures. The answer is read loosely (a list of {id, value, unit}) so a small change in its shape does not break it. */
export async function fetchRevenueCat(key: string, projectId: string, f: Fetch = fetch): Promise<AppMetrics> {
  const res = await f(`https://api.revenuecat.com/v2/projects/${encodeURIComponent(projectId)}/metrics/overview`, { headers: { Authorization: `Bearer ${key}` } })
  const j = await res.json().catch(() => ({})) as { metrics?: { id?: string; name?: string; value?: number; unit?: string }[] }
  if (!res.ok) return { metrics: [], error: res.status === 401 || res.status === 403 ? 'RevenueCat refused the key. Check it can read Metrics.' : reason(j) }
  const metrics = (j.metrics ?? []).filter(m => typeof m.value === 'number' && (m.id || m.name)).map(m => ({ id: String(m.id ?? m.name), label: LABELS[String(m.id)] ?? String(m.name ?? m.id).replace(/_/g, ' '), value: Number(m.value), unit: String(m.unit ?? '') })).slice(0, 12)
  return { metrics }
}
