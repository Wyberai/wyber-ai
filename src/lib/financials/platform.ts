// Our own checkout's records (what a published app sold through WyberAi) in the shared shape. A payment that did not match the price
// is never counted as money in: it is reported on its own, as "unconfirmed".

import type { Payment, Subscription } from './types'

export interface OrderRow { id: string; item_name: string; amount: number; currency: string; status: string; created_at: string; paid_at: string | null }
export interface SubRow { id: string; status: string; amount: number; currency: string; billing: string; created_at: string; updated_at: string }

export function fromOrders(rows: OrderRow[]): Payment[] {
  return rows.map(o => ({
    id: o.id, at: o.status === 'paid' && o.paid_at ? o.paid_at : o.created_at, amount: o.amount, currency: o.currency.toUpperCase(),
    status: o.status === 'paid' ? 'paid' : o.status === 'failed' ? 'failed' : o.status === 'mismatch' ? 'unconfirmed' : 'pending',
    refunded: 0, item: o.item_name.slice(0, 60),
  }))
}

export function fromSubs(rows: SubRow[]): Subscription[] {
  return rows.map(s => ({
    id: s.id, status: s.status === 'active' ? 'active' : s.status === 'past_due' ? 'past_due' : 'cancelled', monthly: s.billing === 'year' ? Math.round(s.amount / 12) : s.amount,
    currency: s.currency.toUpperCase(), createdAt: s.created_at, cancelledAt: s.status === 'cancelled' ? s.updated_at : undefined,
  }))
}
