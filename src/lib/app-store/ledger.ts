// The real ledger: the purchases table plus the existing credit functions.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Ledger } from './purchase'

const TABLE = 'app_store_purchases'

export function supabaseLedger(admin: SupabaseClient): Ledger {
  const where = (u: string, s: string, a: string) => ({ user_id: u, slug: s, action: a })
  const must = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
  return {
    async find(u, s, a) {
      const { data, error } = await admin.from(TABLE).select('status, project_id, created_at').match(where(u, s, a)).maybeSingle()
      must(error)
      return data
    },
    async claim(u, s, a) {
      const { error } = await admin.from(TABLE).insert({ ...where(u, s, a), status: 'pending' })
      if (error?.code === '23505') return false
      must(error)
      return true
    },
    async set(u, s, a, patch) { must((await admin.from(TABLE).update(patch).match(where(u, s, a))).error) },
    async drop(u, s, a) { must((await admin.from(TABLE).delete().match(where(u, s, a))).error) },
    async charge(u, amount, reason) {
      const { data, error } = await admin.rpc('deduct_credits', { p_user_id: u, p_amount: amount })
      must(error)
      if (data === null || data?.new_credits === undefined) return null
      await admin.from('credit_usage').insert({ user_id: u, amount, reason, credits_before: data.new_credits + amount, credits_after: data.new_credits })
      return data.new_credits
    },
    async refund(u, amount, reason) {
      must((await admin.rpc('adjust_credits', { p_user_id: u, p_delta: amount })).error)
      await admin.from('credit_usage').insert({ user_id: u, amount: -amount, reason })
    },
  }
}
