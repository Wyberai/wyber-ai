// What the sales team costs against what it brings in, for one month. Pure.

export interface Cost { id: string; month: string; label: string; amount_usd: number }
export interface CallRow { id: string; contact_id: string | null; by: string; created_at: string; duration_s: number | null; status: string | null; recording_sid: string | null; cost_usd: number | null; name?: string }
export interface Deal { owner_email: string | null; stage: string; value_usd: number; closed_at?: string | null }

export function spendReport(month: string, costs: Cost[], calls: CallRow[], deals: Deal[]) {
  const within = (at: string | null | undefined) => !!at && at.slice(0, 7) === month
  const fixed = costs.filter(c => c.month.slice(0, 7) === month)
  const made = calls.filter(c => within(c.created_at))
  const callSpend = made.reduce((n, c) => n + Number(c.cost_usd ?? 0), 0)
  const spend = fixed.reduce((n, c) => n + Number(c.amount_usd), 0) + callSpend
  const won = deals.filter(d => d.stage === 'won' && within(d.closed_at))
  const revenue = won.reduce((n, d) => n + Number(d.value_usd ?? 0), 0)
  const pipeline = deals.filter(d => !['won', 'lost', 'nurture'].includes(d.stage)).reduce((n, d) => n + Number(d.value_usd ?? 0), 0)
  return {
    fixed, made, spend, callSpend, revenue, pipeline, wins: won.length,
    perWin: won.length ? spend / won.length : null,
    // Money back for each unit spent. Nothing spent means there is no ratio to show.
    back: spend ? revenue / spend : null,
    minutes: Math.round(made.reduce((n, c) => n + (c.duration_s ?? 0), 0) / 60),
  }
}
