// What came in, what did not, and what is coming: worked out from payments and subscriptions in one shape. Pure.
// Revenue is what was paid minus what was given back. A disputed payment is not counted as money in until the dispute is settled.

import type { Payment, Subscription } from './types'

export interface CurrencyTotal { currency: string; revenue: number; refunded: number; paid: number; average: number }
export interface Count { label: string; count: number }
export interface FinSummary {
  currencies: CurrencyTotal[]
  primary: string | null
  counts: { paid: number; failed: number; refunded: number; pending: number; disputed: number; unconfirmed: number }
  successRate: number | null
  refundRate: number | null
  /** Revenue and paid count in the main currency, against the same length of time before. */
  change: { revenue: number | null; paid: number | null }
  daily: { date: string; revenue: number }[]
  failures: Count[]
  methods: Count[]
  subs: { active: number; pastDue: number; cancelled: number; mrr: { currency: string; amount: number }[]; churn: number | null; mrrKnown: boolean }
  truncated: boolean
}

const DAY = 86_400_000
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
const top = (m: Map<string, number>, n = 5): Count[] => [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, n)
const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null)

function totals(list: Payment[]): Map<string, CurrencyTotal> {
  const out = new Map<string, CurrencyTotal>()
  for (const p of list) {
    if (p.status !== 'paid' && p.status !== 'refunded') continue
    const t = out.get(p.currency) ?? { currency: p.currency, revenue: 0, refunded: 0, paid: 0, average: 0 }
    t.revenue += p.amount - Math.min(p.refunded, p.amount)
    t.refunded += Math.min(p.refunded, p.amount)
    if (p.status === 'paid') t.paid++
    out.set(p.currency, t)
  }
  for (const t of out.values()) t.average = t.paid ? Math.round(t.revenue / t.paid) : 0
  return out
}

export function financialSummary(input: { payments: Payment[]; subs: Subscription[]; days: number; now?: number; truncated?: boolean }): FinSummary {
  const now = input.now ?? Date.now()
  const since = now - input.days * DAY
  const before = since - input.days * DAY
  const current = input.payments.filter(p => Date.parse(p.at) >= since)
  const previous = input.payments.filter(p => { const t = Date.parse(p.at); return t >= before && t < since })

  const cur = totals(current)
  const currencies = [...cur.values()].sort((a, b) => b.revenue - a.revenue)
  const primary = currencies[0]?.currency ?? null
  const counts = { paid: 0, failed: 0, refunded: 0, pending: 0, disputed: 0, unconfirmed: 0 }
  const failures = new Map<string, number>(), methods = new Map<string, number>()
  for (const p of current) {
    if (p.status === 'paid') { counts.paid++; if (p.refunded > 0) counts.refunded++; if (p.method) bump(methods, p.method) }
    else if (p.status === 'refunded') counts.refunded++
    else counts[p.status]++
    if (p.status === 'failed') bump(failures, p.reason?.trim() || 'No reason given')
  }
  const tried = counts.paid + counts.failed

  const prevMain = primary ? totals(previous).get(primary) : undefined
  const daily: { date: string; revenue: number }[] = []
  if (primary) {
    const byDay = new Map<string, number>()
    for (const p of current) if (p.currency === primary && (p.status === 'paid' || p.status === 'refunded')) { const d = p.at.slice(0, 10); byDay.set(d, (byDay.get(d) ?? 0) + p.amount - Math.min(p.refunded, p.amount)) }
    for (let i = input.days - 1; i >= 0; i--) { const d = new Date(now - i * DAY).toISOString().slice(0, 10); daily.push({ date: d, revenue: byDay.get(d) ?? 0 }) }
  }

  const active = input.subs.filter(s => s.status === 'active')
  const cancelled = input.subs.filter(s => s.status === 'cancelled' && s.cancelledAt && Date.parse(s.cancelledAt) >= since).length
  const mrr = new Map<string, number>()
  for (const s of active) mrr.set(s.currency, (mrr.get(s.currency) ?? 0) + s.monthly)
  const lifeBase = active.length + cancelled

  return {
    currencies, primary, counts,
    successRate: tried ? Math.round((counts.paid / tried) * 100) : null,
    refundRate: counts.paid + counts.refunded ? Math.round((counts.refunded / (counts.paid + counts.refunded)) * 100) : null,
    change: { revenue: primary && cur.get(primary) ? pct(cur.get(primary)!.revenue, prevMain?.revenue ?? 0) : null, paid: primary && cur.get(primary) ? pct(cur.get(primary)!.paid, prevMain?.paid ?? 0) : null },
    daily, failures: top(failures), methods: top(methods),
    subs: { active: active.length, pastDue: input.subs.filter(s => s.status === 'past_due').length, cancelled, mrr: [...mrr].map(([currency, amount]) => ({ currency, amount })), churn: lifeBase ? Math.round((cancelled / lifeBase) * 100) : null, mrrKnown: active.every(s => s.monthly > 0) },
    truncated: !!input.truncated,
  }
}
