// The site assistant is part of the paid plans (pilot). The free plan never has it: it costs an AI call per message, and nothing is given away.
// A failed lookup counts as NOT paid, so an error can only switch the assistant off, never on.
import { PLAN_FACTS } from '@/lib/plans'
import { createTtlMemo } from '@/lib/ttl-memo'

export const isPaidPlan = (plan: unknown): boolean => typeof plan === 'string' && plan !== 'free' && Object.prototype.hasOwnProperty.call(PLAN_FACTS, plan)

interface Db { from: (table: string) => { select: (cols: string) => { eq: (col: string, v: string) => { single: () => PromiseLike<{ data: { plan?: unknown } | null }> } } } }

const memo = createTtlMemo<boolean>({ ttlMs: 60_000, max: 200, keep: () => true, enabled: process.env.NODE_ENV !== 'test' })

/** Is this owner on a paid plan? Remembered for a minute, so a busy chat does not look it up for every message. */
export function ownerIsPaid(db: unknown, userId: string): Promise<boolean> {
  return memo.get(userId, async () => {
    try {
      const { data } = await (db as Db).from('profiles').select('plan').eq('id', userId).single()
      return isPaidPlan(data?.plan)
    } catch { return false }
  })
}
