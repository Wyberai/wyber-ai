// One shape for money coming in, whatever it came through: our own checkout, Stripe or Razorpay. Amounts are in the smallest unit
// (paise, cents). Nothing here holds a name, an email or a card detail: a payment is when, how much, how it went and how it was paid.

export type PayStatus = 'paid' | 'failed' | 'refunded' | 'pending' | 'disputed' | 'unconfirmed'
export interface Payment {
  id: string
  /** ISO time. */
  at: string
  amount: number
  currency: string
  status: PayStatus
  /** The part given back, in the same unit. */
  refunded: number
  method?: string
  /** Why it failed, in the provider's own short words. */
  reason?: string
  item?: string
}

export type SubStatus = 'active' | 'past_due' | 'cancelled'
export interface Subscription {
  id: string
  status: SubStatus
  /** What it brings in each month, in the smallest unit. 0 when the provider does not say. */
  monthly: number
  currency: string
  createdAt: string
  cancelledAt?: string
}

export interface Fetched { payments: Payment[]; subs: Subscription[]; /** Pages were cut off at the limit. */ truncated: boolean; error?: string }
