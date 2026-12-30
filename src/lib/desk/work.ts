// The SDR's day and the manager's numbers: how leads are shared out, what to call next, and what was done. Pure: no I/O.

import { doNotCall } from './rules'
import type { Stage } from '@/lib/crm/stages'

/** Deal the items out one at a time, so nobody gets all of the top of the list. */
export function shareOut<T>(items: T[], owners: string[]): { owner: string; items: T[] }[] {
  const out = owners.map(owner => ({ owner, items: [] as T[] }))
  if (out.length) items.forEach((item, i) => out[i % out.length].items.push(item))
  return out
}

export interface QueueLead { id: string; stage: Stage; tags?: string[] | null; notes?: string | null; lost_reason?: string | null; phone: string | null; next_action_at: string | null; tries: number }
export type Why = 'overdue' | 'today' | 'new'

/**
 * Who to call, in order: promises already late, then what is due later today, then people never called.
 * Anyone who asked not to be called, has no number, or is won, lost or parked stays out.
 */
export function callQueue<T extends QueueLead>(leads: T[], now: Date): (T & { why: Why })[] {
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  const rank: Record<Why, number> = { overdue: 0, today: 1, new: 2 }
  const out: (T & { why: Why })[] = []
  for (const l of leads) {
    if (!l.phone || doNotCall(l) || ['won', 'lost', 'nurture'].includes(l.stage)) continue
    const at = l.next_action_at ? new Date(l.next_action_at).getTime() : null
    const why: Why | null = at !== null ? (at < now.getTime() ? 'overdue' : at < endOfDay ? 'today' : null) : l.tries === 0 ? 'new' : null
    if (why) out.push({ ...l, why })
  }
  return out.sort((a, b) => rank[a.why] - rank[b.why] || (a.next_action_at ?? '').localeCompare(b.next_action_at ?? ''))
}

export interface WorkRow { by: string | null; kind: string; created_at: string; outcome: string | null; duration_min: number | null; contact_id: string; booked: boolean }
export interface PersonNumbers { email: string; calls: number; connected: number; connectRate: number; minutes: number; people: number; meetings: number }

/** What each person did since `from`. Anyone in `team` shows even with nothing logged. */
export function numbers(rows: WorkRow[], team: string[], from: Date): PersonNumbers[] {
  const by = new Map<string, { calls: number; connected: number; minutes: number; people: Set<string>; meetings: Set<string> }>()
  const get = (email: string) => {
    let v = by.get(email)
    if (!v) by.set(email, v = { calls: 0, connected: 0, minutes: 0, people: new Set(), meetings: new Set() })
    return v
  }
  team.forEach(get)
  for (const r of rows) {
    if (!r.by || new Date(r.created_at) < from) continue
    if (r.kind !== 'call' && !r.booked) continue
    const v = get(r.by)
    if (r.kind === 'call') {
      v.calls++
      v.people.add(r.contact_id)
      v.minutes += r.duration_min ?? 0
      if (r.outcome === 'connected' || r.outcome === 'do_not_call') v.connected++
    }
    if (r.booked) v.meetings.add(r.contact_id)
  }
  return [...by.entries()]
    .map(([email, v]) => ({ email, calls: v.calls, connected: v.connected, connectRate: v.calls ? Math.round((100 * v.connected) / v.calls) : 0, minutes: v.minutes, people: v.people.size, meetings: v.meetings.size }))
    .sort((a, b) => b.meetings - a.meetings || b.calls - a.calls || a.email.localeCompare(b.email))
}
