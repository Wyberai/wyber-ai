// Who gets the free first project, decided on the server. The record is a zero-amount line in credit_usage, which only the
// server can write (migration 20261207140000), so no new table is needed and it shows in the person's credit history.
// Any database error means "not free": the normal price applies rather than giving builds away blindly.

import type { SupabaseClient } from '@supabase/supabase-js'
import { holidayOfferLive } from './holiday'

export const HOLIDAY_CLAIM = 'holiday-free:'
export const HOLIDAY_PLAN = 'holiday-free-plan'
/** A first build that fails or stops can be tried again on the same project, but not for ever. */
const MAX_ATTEMPTS = 5
const MAX_FREE_PLANS = 3
/** Pictures are free while the project is being made, not for the life of the project. */
const PICTURES_FREE_MS = 24 * 3600_000
const BUILD_REASONS = ['web-build', 'mobile-build', 'website-build', 'saas-build']

async function claims(db: SupabaseClient, userId: string) {
  const { data, error } = await db.from('credit_usage').select('reason, created_at')
    .eq('user_id', userId).like('reason', `${HOLIDAY_CLAIM}%`).order('created_at', { ascending: true }).limit(50)
  if (error) throw error
  return (data ?? []) as { reason: string; created_at: string }[]
}

async function hasBuiltBefore(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.from('credit_usage').select('reason').eq('user_id', userId).in('reason', BUILD_REASONS).limit(1)
  if (error) throw error
  return (data ?? []).length > 0
}

/** Would a first build of this project (or, with no project yet, of a new one) be free? Records nothing. */
export async function freeFirstBuildAvailable(db: SupabaseClient, userId: string, projectId?: string | null): Promise<boolean> {
  if (!holidayOfferLive()) return false
  try {
    const mine = await claims(db, userId)
    if (mine.length === 0) return !(await hasBuiltBefore(db, userId))
    return !!projectId && mine[0].reason === HOLIDAY_CLAIM + projectId && mine.length < MAX_ATTEMPTS
  } catch (e) {
    console.error('[holiday] check failed', e)
    return false
  }
}

/** Take the free first build for this project. True means charge nothing. */
export async function claimFreeFirstBuild(db: SupabaseClient, userId: string, projectId: unknown, balance: number): Promise<boolean> {
  if (typeof projectId !== 'string' || !/^[0-9a-f-]{36}$/i.test(projectId)) return false
  if (!(await freeFirstBuildAvailable(db, userId, projectId))) return false
  try {
    const { error } = await db.from('credit_usage').insert({
      user_id: userId, amount: 0, reason: HOLIDAY_CLAIM + projectId, credits_before: balance, credits_after: balance,
    })
    if (error) throw error
    // Two projects started at the same moment both get this far; only the earlier claim stands.
    return (await claims(db, userId))[0]?.reason === HOLIDAY_CLAIM + projectId
  } catch (e) {
    console.error('[holiday] claim failed', e)
    return false
  }
}

/** Are this project's build pictures covered by the free first project? */
export async function holidayPicturesFree(db: SupabaseClient, userId: string, projectId: string): Promise<boolean> {
  if (!holidayOfferLive()) return false
  try {
    const first = (await claims(db, userId))[0]
    return !!first && first.reason === HOLIDAY_CLAIM + projectId && Date.now() - Date.parse(first.created_at) < PICTURES_FREE_MS
  } catch {
    return false
  }
}

/** A build plan before the first project is part of creating it: free a few times. True means charge nothing. */
export async function claimFreePlan(db: SupabaseClient, userId: string, balance: number): Promise<boolean> {
  if (!(await freeFirstBuildAvailable(db, userId))) return false
  try {
    const { data, error } = await db.from('credit_usage').select('reason').eq('user_id', userId).eq('reason', HOLIDAY_PLAN).limit(MAX_FREE_PLANS)
    if (error || (data ?? []).length >= MAX_FREE_PLANS) return false
    const saved = await db.from('credit_usage').insert({ user_id: userId, amount: 0, reason: HOLIDAY_PLAN, credits_before: balance, credits_after: balance })
    return !saved.error
  } catch (e) {
    console.error('[holiday] plan claim failed', e)
    return false
  }
}
