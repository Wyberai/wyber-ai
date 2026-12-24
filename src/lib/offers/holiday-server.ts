// The free first project, decided on the server: who gets it, the limits against misuse, and what stays locked until the
// person pays. One row per person in holiday_claims (migration 20261224000000). Until that table exists nothing is free and
// nothing is locked.

import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { HOLIDAY_LOCK_MESSAGE, holidayOfferLive } from './holiday'

export const HOLIDAY_PLAN = 'holiday-free-plan'
export const HOLIDAY_DEVICE_COOKIE = 'wy_dev'
/** A first build that fails or stops can be tried again on the same project, but not for ever. */
const MAX_ATTEMPTS = 5
const MAX_FREE_PLANS = 3
/** Offices and mobile networks share addresses, so a few people per address are allowed. */
const MAX_PER_IP = 3
/** A ceiling on what the offer can cost in AI bills. */
const MAX_PER_DAY = 40
const MAX_IN_TOTAL = 400
const PICTURES_FREE_MS = 24 * 3600_000
const BUILD_REASONS = ['web-build', 'mobile-build', 'website-build', 'saas-build']
const THROWAWAY = /@(example\.(com|org|net)|[^@]*\.(test|invalid|local)|mailinator\.|yopmail\.|guerrillamail\.|tempmail\.|temp-mail\.|10minutemail\.|sharklasers\.|trashmail\.|maildrop\.|getnada\.|dispostable\.|fakeinbox\.|mintemail\.|emailondeck\.|throwawaymail\.|moakt\.|mohmal\.|1secmail\.)/i

export interface Claimant {
  userId: string
  email?: string | null
  emailConfirmed: boolean
  ip?: string | null
  deviceId?: string | null
}
interface Claim { email_hash: string; user_id: string; project_id: string; attempts: number; paid_at: string | null; created_at: string }

const sha = (s: string) => createHash('sha256').update(`holiday:${s}`).digest('hex')

/** The same inbox written differently is one person: name+tag@, and the dots Gmail ignores. */
export function normaliseEmail(email: string): string {
  const [local = '', domain = ''] = email.trim().toLowerCase().split('@')
  const gmail = domain === 'gmail.com' || domain === 'googlemail.com'
  const name = local.split('+')[0]
  return `${gmail ? name.replace(/\./g, '') : name}@${gmail ? 'gmail.com' : domain}`
}

/** Who is asking, taken from the signed-in user and the request. */
export function claimantFrom(user: { id: string; email?: string | null; email_confirmed_at?: string | null }, req: { headers: Headers }): Claimant {
  const cookie = req.headers.get('cookie') ?? ''
  return {
    userId: user.id,
    email: user.email,
    emailConfirmed: !!user.email_confirmed_at,
    ip: req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? null,
    deviceId: new RegExp(`(?:^|;\\s*)${HOLIDAY_DEVICE_COOKIE}=([0-9a-f-]{36})`).exec(cookie)?.[1] ?? null,
  }
}

async function claimBy(db: SupabaseClient, column: 'email_hash' | 'user_id', value: string): Promise<Claim | null> {
  const { data, error } = await db.from('holiday_claims').select('*').eq(column, value).limit(1)
  if (error) throw error
  return (data?.[0] as Claim | undefined) ?? null
}

async function claimCount(db: SupabaseClient, column: 'ip_hash' | 'device_id' | null, value: string, since?: string): Promise<number> {
  let q = db.from('holiday_claims').select('email_hash', { count: 'exact', head: true })
  if (column) q = q.eq(column, value)
  if (since) q = q.gte('created_at', since)
  const { count, error } = await q
  if (error) throw error
  return count ?? 0
}

/** 'new' for a first claim, the existing row for a retry of the same project, or null for not free. Records nothing. */
async function eligibility(db: SupabaseClient, who: Claimant, projectId?: string | null): Promise<'new' | Claim | null> {
  if (!holidayOfferLive() || !who.emailConfirmed || !who.email) return null
  const email = normaliseEmail(who.email)
  if (THROWAWAY.test(email)) return null
  const mine = await claimBy(db, 'email_hash', sha(email))
  if (mine) return mine.user_id === who.userId && mine.project_id === projectId && mine.attempts < MAX_ATTEMPTS ? mine : null
  if (await claimBy(db, 'user_id', who.userId)) return null
  const built = await db.from('credit_usage').select('reason').eq('user_id', who.userId).in('reason', BUILD_REASONS).limit(1)
  if (built.error) throw built.error
  if ((built.data ?? []).length) return null
  if (who.ip && (await claimCount(db, 'ip_hash', sha(who.ip))) >= MAX_PER_IP) return null
  if (who.deviceId && (await claimCount(db, 'device_id', who.deviceId)) >= 1) return null
  if ((await claimCount(db, null, '', new Date(Date.now() - 24 * 3600_000).toISOString())) >= MAX_PER_DAY) return null
  if ((await claimCount(db, null, '')) >= MAX_IN_TOTAL) return null
  return 'new'
}

/** Would a first build of this project (or, with no project yet, of a new one) be free? */
export async function freeFirstBuildAvailable(db: SupabaseClient, who: Claimant, projectId?: string | null): Promise<boolean> {
  try {
    return (await eligibility(db, who, projectId)) !== null
  } catch (e) {
    console.error('[holiday] check failed', e)
    return false
  }
}

/** Take the free first build for this project. True means charge nothing. */
export async function claimFreeFirstBuild(db: SupabaseClient, who: Claimant, projectId: unknown, balance: number): Promise<boolean> {
  if (typeof projectId !== 'string' || !/^[0-9a-f-]{36}$/i.test(projectId)) return false
  try {
    const state = await eligibility(db, who, projectId)
    if (!state) return false
    if (state === 'new') {
      // Only their own project: one someone else shared with them cannot be built for free.
      const own = await db.from('projects').select('id').eq('id', projectId).eq('user_id', who.userId).limit(1)
      if (own.error || !own.data?.length) return false
      // The unique keys make two requests at the same moment safe: the second insert fails and pays the normal price.
      const { error } = await db.from('holiday_claims').insert({
        email_hash: sha(normaliseEmail(who.email!)), user_id: who.userId, project_id: projectId,
        ip_hash: who.ip ? sha(who.ip) : null, device_id: who.deviceId ?? null,
      })
      if (error) return false
    } else {
      const { error } = await db.from('holiday_claims').update({ attempts: state.attempts + 1 }).eq('email_hash', state.email_hash)
      if (error) return false
    }
    // A line in the person's credit history. The row above is the record that counts.
    await db.from('credit_usage').insert({ user_id: who.userId, amount: 0, reason: `holiday-free:${projectId}`, credits_before: balance, credits_after: balance })
    return true
  } catch (e) {
    console.error('[holiday] claim failed', e)
    return false
  }
}

/** Are this project's build pictures covered? Only while it is being made. */
export async function holidayPicturesFree(db: SupabaseClient, userId: string, projectId: string): Promise<boolean> {
  if (!holidayOfferLive()) return false
  try {
    const mine = await claimBy(db, 'user_id', userId)
    return !!mine && mine.project_id === projectId && Date.now() - Date.parse(mine.created_at) < PICTURES_FREE_MS
  } catch {
    return false
  }
}

/** A build plan before the first project is part of creating it: free a few times. True means charge nothing. */
export async function claimFreePlan(db: SupabaseClient, who: Claimant, balance: number): Promise<boolean> {
  if (!(await freeFirstBuildAvailable(db, who))) return false
  try {
    const { data, error } = await db.from('credit_usage').select('reason').eq('user_id', who.userId).eq('reason', HOLIDAY_PLAN).limit(MAX_FREE_PLANS)
    if (error || (data ?? []).length >= MAX_FREE_PLANS) return false
    const saved = await db.from('credit_usage').insert({ user_id: who.userId, amount: 0, reason: HOLIDAY_PLAN, credits_before: balance, credits_after: balance })
    return !saved.error
  } catch (e) {
    console.error('[holiday] plan claim failed', e)
    return false
  }
}

/**
 * Someone who used the free build cannot take work out until they have paid once, whatever the date. It covers the whole
 * account, so copying the free project into another one gets around nothing. An error here never locks anyone.
 */
export async function holidayLocked(db: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const mine = await claimBy(db, 'user_id', userId)
    if (!mine || mine.paid_at) return false
    const { data } = await db.from('profiles').select('plan').eq('id', userId).limit(1)
    const plan = (data?.[0] as { plan?: string | null } | undefined)?.plan
    return !plan || plan === 'free'
  } catch {
    return false
  }
}

/** The refusal for a locked account, or null to carry on. */
export async function holidayLockResponse(db: SupabaseClient, userId: string): Promise<NextResponse | null> {
  if (!(await holidayLocked(db, userId))) return null
  return NextResponse.json({ error: HOLIDAY_LOCK_MESSAGE, holidayLocked: true }, { status: 402 })
}

/** Called when a payment arrives, so a later cancelled plan does not lock them again. */
export async function markHolidayPaid(db: SupabaseClient, userId: string): Promise<void> {
  try {
    await db.from('holiday_claims').update({ paid_at: new Date().toISOString() }).eq('user_id', userId)
  } catch (e) {
    console.error('[holiday] could not record payment', e)
  }
}
