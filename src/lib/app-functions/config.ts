// The platform function gateway lets a published web app do things that need a secret key (take a payment) without the key ever being in the
// app. What the app may ask for is written down in app-functions.json inside the project, by the owner, and the gateway only ever does what it
// says. For payments that means the price of every item is set here on the server side: a visitor's browser can pick an item and a quantity,
// and nothing else, so nobody can pay a different amount than the owner chose.

export type Provider = 'razorpay' | 'stripe' | 'dodo'
export const PROVIDERS: Provider[] = ['razorpay', 'stripe', 'dodo']
export const CONFIG_PATH = 'app-functions.json'

export interface PayItem { name: string; /** Smallest currency unit: paise, cents. */ amount: number; maxQuantity: number; /** Dodo Payments only: the product the owner created in Dodo. Its price is the real price. */ productId?: string; /** Set for a subscription: billed again every month or year. */ billing?: 'month' | 'year' }
export interface CheckoutConfig { provider: Provider; currency: string; items: Record<string, PayItem>; maxTotal: number; /** Dodo Payments only: which of its two environments the keys belong to. */ mode?: 'test' | 'live' }
const DODO_PRODUCT = /^[A-Za-z0-9_-]{3,80}$/

export const MIN_AMOUNT = 100
export const MAX_ITEM_AMOUNT = 100_000_000
export const DEFAULT_MAX_TOTAL = 50_000_000
const ITEM_KEY = /^[a-z0-9][a-z0-9_-]{0,39}$/

type FileVal = { content?: string } | string | undefined
const text = (v: FileVal) => (typeof v === 'string' ? v : v?.content ?? '')

export type ConfigResult = { ok: true; checkout: CheckoutConfig } | { ok: false; error: string }

/** Validates a checkout section as the owner (or the builder) wrote it. Everything is checked; nothing is repaired silently. */
export function parseCheckout(raw: unknown): ConfigResult {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const provider = String(c.provider ?? '').toLowerCase() as Provider
  if (!PROVIDERS.includes(provider)) return { ok: false, error: 'Choose Razorpay, Stripe or Dodo Payments.' }
  const mode = c.mode === 'test' || c.mode === 'live' ? c.mode : undefined
  if (provider === 'dodo' && !mode) return { ok: false, error: 'Choose test or live mode for Dodo Payments.' }
  const currency = String(c.currency ?? '').toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: 'The currency must be a three-letter code such as INR or USD.' }
  const itemsIn = c.items && typeof c.items === 'object' && !Array.isArray(c.items) ? (c.items as Record<string, unknown>) : {}
  const keys = Object.keys(itemsIn)
  if (!keys.length) return { ok: false, error: 'Add at least one item with a price.' }
  if (keys.length > 50) return { ok: false, error: 'At most 50 items.' }
  const items: Record<string, PayItem> = {}
  for (const k of keys) {
    if (!ITEM_KEY.test(k)) return { ok: false, error: `"${k}" is not a valid item key. Use lowercase letters, numbers, dashes and underscores.` }
    const it = (itemsIn[k] && typeof itemsIn[k] === 'object' ? itemsIn[k] : {}) as Record<string, unknown>
    const name = String(it.name ?? '').trim()
    const amount = Number(it.amount)
    if (it.billing !== undefined && it.billing !== 'once' && it.billing !== 'month' && it.billing !== 'year') return { ok: false, error: `"${k}" can be billed once, every month or every year.` }
    const billing = it.billing === 'month' || it.billing === 'year' ? it.billing : undefined
    // A person holds one of a subscription.
    const maxQuantity = billing ? 1 : it.maxQuantity === undefined ? 10 : Number(it.maxQuantity)
    if (!name || name.length > 80) return { ok: false, error: `Give "${k}" a name of up to 80 characters.` }
    if (!Number.isInteger(amount) || amount < MIN_AMOUNT || amount > MAX_ITEM_AMOUNT) return { ok: false, error: `The price of "${k}" must be a whole number of the smallest unit (paise or cents), at least ${MIN_AMOUNT}.` }
    if (!Number.isInteger(maxQuantity) || maxQuantity < 1 || maxQuantity > 100) return { ok: false, error: `The most of "${k}" per order must be between 1 and 100.` }
    const productId = typeof it.productId === 'string' ? it.productId.trim() : ''
    if (provider === 'dodo' && !DODO_PRODUCT.test(productId)) return { ok: false, error: `Add the Dodo product id for "${k}" (it looks like pdt_...).` }
    items[k] = { name, amount, maxQuantity, ...(provider === 'dodo' ? { productId } : {}), ...(billing ? { billing } : {}) }
  }
  const maxTotal = c.maxTotal === undefined ? DEFAULT_MAX_TOTAL : Number(c.maxTotal)
  if (!Number.isInteger(maxTotal) || maxTotal < MIN_AMOUNT || maxTotal > 500_000_000) return { ok: false, error: 'The most one order can cost is out of range.' }
  return { ok: true, checkout: { provider, currency, items, maxTotal, ...(provider === 'dodo' ? { mode } : {}) } }
}

/** The checkout section of a project's app-functions.json. */
export function readConfig(files: Record<string, FileVal> | null | undefined): ConfigResult {
  const raw = text(files?.[CONFIG_PATH])
  if (!raw) return { ok: false, error: 'Payments are not set up for this app.' }
  let j: { checkout?: unknown }
  try { j = JSON.parse(raw) } catch { return { ok: false, error: 'app-functions.json is not valid.' } }
  return parseCheckout(j.checkout)
}

/** The secret names this provider needs in the owner's vault. Prefixed so they can never collide with a key saved for something else. */
export const SECRET_NAMES: Record<Provider, { required: string[]; webhook: string }> = {
  razorpay: { required: ['PAY_RAZORPAY_KEY_ID', 'PAY_RAZORPAY_KEY_SECRET'], webhook: 'PAY_RAZORPAY_WEBHOOK_SECRET' },
  stripe: { required: ['PAY_STRIPE_SECRET_KEY'], webhook: 'PAY_STRIPE_WEBHOOK_SECRET' },
  // Dodo has no receipt the buyer's browser can hand back, so the webhook secret is not optional.
  dodo: { required: ['PAY_DODO_API_KEY', 'PAY_DODO_WEBHOOK_SECRET'], webhook: 'PAY_DODO_WEBHOOK_SECRET' },
}

/** `invoice` is the owner's invoice details (lib/app-functions/invoice.ts), kept beside the price list. Neither holds a secret. */
export function configFileContent(checkout: CheckoutConfig, invoice: object | null = null): string {
  return JSON.stringify(invoice ? { checkout, invoice } : { checkout }, null, 2) + '\n'
}
