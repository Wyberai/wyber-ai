// Stripe lets the owner's own key set up the webhook, so nobody has to open their dashboard, tick events and copy a secret
// back. Only the endpoint at this app's own address is ever touched.
import { realFetch, type Fetcher } from './providers'

export const STRIPE_EVENTS = [
  'checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired',
  'customer.subscription.updated', 'customer.subscription.deleted',
]

const API = 'https://api.stripe.com/v1/webhook_endpoints'

/** The new signing secret, or null when Stripe would not allow it (the owner then does it by hand). */
export async function createStripeWebhook(secretKey: string, address: string, http: Fetcher = realFetch): Promise<string | null> {
  const headers = { Authorization: 'Bearer ' + secretKey, 'Content-Type': 'application/x-www-form-urlencoded' }
  try {
    const list = await http(`${API}?limit=100`, { method: 'GET', headers })
    if (list.status >= 300) return null
    // Read the list before anything is made: an endpoint made and then not handed over cannot be undone and would send every event twice.
    const old = (JSON.parse(list.text) as { data?: { id: string; url: string }[] }).data ?? []
    const body = new URLSearchParams({ url: address })
    STRIPE_EVENTS.forEach((event, i) => body.append(`enabled_events[${i}]`, event))
    const made = await http(API, { method: 'POST', headers, body: body.toString() })
    if (made.status >= 300) return null
    const created = JSON.parse(made.text) as { id?: string; secret?: string }
    if (!created.secret) return null
    // Stripe shows a secret only once, so an older endpoint at the same address is of no use and would send everything twice.
    for (const e of old) if (e.url === address && e.id !== created.id) await http(`${API}/${encodeURIComponent(e.id)}`, { method: 'DELETE', headers }).catch(() => undefined)
    return created.secret
  } catch {
    return null
  }
}
