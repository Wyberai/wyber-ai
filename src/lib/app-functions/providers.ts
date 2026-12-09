// Talking to the payment providers, and checking that a message really came from them. No secrets are ever returned or logged from here.
import { createHmac, timingSafeEqual } from 'crypto'
import { judgeRefusal } from '../key-judge'

export interface HttpResult { status: number; text: string }
export type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<HttpResult>

/** The provider said the owner's key is not accepted (401 or 403). The owner must act, so this is told apart from a provider that is simply down. */
export class KeyRefused extends Error { constructor() { super('The payment provider does not accept the saved key.') } }
const refusedKey = (status: number): void => { if (status === 401 || status === 403) throw new KeyRefused() }

export const realFetch: Fetcher = async (url, init) => {
  const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) })
  return { status: r.status, text: (await r.text()).slice(0, 200_000) }
}

const hmacHex = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')
function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a); const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// ── Signatures ───────────────────────────────────────────────────────────────

/** Stripe-Signature: t=<seconds>,v1=<hex>[,v1=...]. The signed text is "<t>.<raw body>". Old messages are refused (replay). */
export function verifyStripeSignature(raw: string, header: string | null | undefined, secret: string, nowSeconds: number, toleranceSeconds = 300): boolean {
  if (!header || !secret) return false
  const parts = header.split(',').map(p => p.trim().split('='))
  const t = parts.find(p => p[0] === 't')?.[1]
  const sigs = parts.filter(p => p[0] === 'v1' && p[1]).map(p => p[1])
  if (!t || !/^\d+$/.test(t) || !sigs.length) return false
  if (Math.abs(nowSeconds - Number(t)) > toleranceSeconds) return false
  const expected = hmacHex(secret, `${t}.${raw}`)
  return sigs.some(s => safeEqual(s, expected))
}

/** X-Razorpay-Signature on a webhook: HMAC-SHA256 of the raw body with the webhook secret. */
export function verifyRazorpayWebhook(raw: string, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret) return false
  return safeEqual(signature, hmacHex(secret, raw))
}

/** The signature Razorpay Checkout returns in the browser after a payment: HMAC-SHA256 of "<order_id>|<payment_id>" with the key secret. */
export function verifyRazorpayPayment(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false
  return safeEqual(signature, hmacHex(keySecret, `${orderId}|${paymentId}`))
}

/**
 * Standard Webhooks, which Dodo Payments uses: headers webhook-id, webhook-timestamp and webhook-signature ("v1,<base64>", several allowed, space
 * separated). The signed text is "<id>.<timestamp>.<raw body>", signed with the secret's bytes (the part after "whsec_", base64). Old messages are refused.
 */
export function verifyStandardWebhook(raw: string, id: string | null | undefined, timestamp: string | null | undefined, signatures: string | null | undefined, secret: string, nowSeconds: number, toleranceSeconds = 300): boolean {
  if (!id || !timestamp || !signatures || !secret || !/^[0-9]+$/.test(timestamp)) return false
  if (Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds) return false
  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64')
  if (!key.length) return false
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${raw}`).digest('base64')
  return signatures.split(' ').some(part => { const [v, sig] = part.split(','); return v === 'v1' && !!sig && safeEqual(sig, expected) })
}

// ── Creating a payment ───────────────────────────────────────────────────────

const parse = (t: string): Record<string, unknown> => { try { const j = JSON.parse(t); return j && typeof j === 'object' ? j : {} } catch { return {} } }
const basic = (a: string, b: string) => 'Basic ' + Buffer.from(`${a}:${b}`).toString('base64')

/** Stripe wants form fields, with nesting written as line_items[0][quantity]. */
export function stripeForm(obj: Record<string, unknown>, prefix = ''): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k
    if (v === undefined || v === null) continue
    if (Array.isArray(v)) v.forEach((x, i) => { if (x && typeof x === 'object') out.push(...stripeForm(x as Record<string, unknown>, `${key}[${i}]`)); else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`) })
    else if (typeof v === 'object') out.push(...stripeForm(v as Record<string, unknown>, key))
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`)
  }
  return out
}

export interface NewOrder { id: string; name: string; amount: number; quantity: number; currency: string; email?: string | null }

export async function createStripeSession(secretKey: string, o: NewOrder, urls: { success: string; cancel: string }, http: Fetcher = realFetch): Promise<{ id: string; url: string }> {
  const unit = Math.round(o.amount / o.quantity)
  const body = stripeForm({
    mode: 'payment',
    line_items: [{ quantity: o.quantity, price_data: { currency: o.currency.toLowerCase(), unit_amount: unit, product_data: { name: o.name } } }],
    success_url: urls.success, cancel_url: urls.cancel,
    client_reference_id: o.id, 'metadata': { order_id: o.id },
    ...(o.email ? { customer_email: o.email } : {}),
  }).join('&')
  const r = await http('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + secretKey, 'Content-Type': 'application/x-www-form-urlencoded' }, body })
  const j = parse(r.text)
  refusedKey(r.status)
  if (r.status >= 300 || typeof j.id !== 'string' || typeof j.url !== 'string') throw new Error('The payment provider refused the request.')
  return { id: j.id, url: j.url }
}

export async function createRazorpayOrder(keyId: string, keySecret: string, o: NewOrder, http: Fetcher = realFetch): Promise<{ id: string }> {
  const r = await http('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: basic(keyId, keySecret), 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: o.amount, currency: o.currency, receipt: o.id.slice(0, 40), notes: { order_id: o.id } }) })
  const j = parse(r.text)
  refusedKey(r.status)
  if (r.status >= 300 || typeof j.id !== 'string') throw new Error('The payment provider refused the request.')
  return { id: j.id }
}

export const dodoBase = (mode: 'test' | 'live'): string => (mode === 'test' ? 'https://test.dodopayments.com' : 'https://live.dodopayments.com')

/** Dodo Payments takes its price from the product the owner made in Dodo, so only the product id, the quantity and our order id are sent. */
export async function createDodoCheckout(apiKey: string, mode: 'test' | 'live', o: NewOrder, productId: string, returnUrl: string, http: Fetcher = realFetch): Promise<{ id: string; url: string }> {
  const body = { product_cart: [{ product_id: productId, quantity: o.quantity }], return_url: returnUrl, metadata: { order_id: o.id }, ...(o.email ? { customer: { email: o.email } } : {}) }
  const r = await http(`${dodoBase(mode)}/checkouts`, { method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = parse(r.text)
  const url = typeof j.checkout_url === 'string' ? j.checkout_url : ''
  refusedKey(r.status)
  if (r.status >= 300 || !url) throw new Error('The payment provider refused the request.')
  return { id: typeof j.session_id === 'string' ? j.session_id : o.id, url }
}

/** One harmless read that proves a key is accepted. 'unknown' when the provider could not be reached or answered oddly. */
export async function checkKeys(provider: 'razorpay' | 'stripe' | 'dodo', secrets: Record<string, string>, http: Fetcher = realFetch, mode: 'test' | 'live' = 'live'): Promise<'yes' | 'no' | 'limited' | 'unknown'> {
  try {
    const r = provider === 'dodo'
      ? await http(`${dodoBase(mode)}/products?page_size=1`, { method: 'GET', headers: { Authorization: 'Bearer ' + secrets.PAY_DODO_API_KEY } })
      : provider === 'stripe'
      ? await http('https://api.stripe.com/v1/balance', { method: 'GET', headers: { Authorization: 'Bearer ' + secrets.PAY_STRIPE_SECRET_KEY } })
      : await http('https://api.razorpay.com/v1/orders?count=1', { method: 'GET', headers: { Authorization: basic(secrets.PAY_RAZORPAY_KEY_ID, secrets.PAY_RAZORPAY_KEY_SECRET) } })
    // A restricted Stripe key without balance access is 403: a real key that cannot make this read, not a wrong key.
    return r.status < 300 ? 'yes' : judgeRefusal(r.status, r.text)
  } catch { return 'unknown' }
}
