// What each plan may keep live, connect and run (approved 2 Dec 2026). Everything is in credits and the existing plans: no new plan and
// no new subscription. A limit is only ever checked when something NEW is added, so nothing a person already has is taken away.
//
//   Live published sites:  an extra one beyond the plan's limit costs EXTRA_LIVE_SITE_CREDITS, once, when it goes live.
//   Custom domains:        a plan's limit is a hard limit (a domain bought through WyberAi is always allowed).
//   WyberCloud databases:  free for 2 years (the launch offer in the Terms). Each is a real billed server, so a plan's limit is a hard limit and
//                          the number of databases that can exist at once is capped to what the Google Cloud credits can carry.
//
// Pure functions only, so every rule can be tested without a database.

import type { PlanId } from './credits'

export const EXTRA_LIVE_SITE_CREDITS = 40
export const DATABASE_CREATE_CREDITS = 0

// Growth and Scale are sold through checkout but not shown on the pricing page; they continue the ladder at twice the plan below.
export const LIVE_SITE_LIMIT: Record<PlanId, number> = { free: 1, spark: 3, starter: 5, builder: 15, pro: 50, growth: 100, scale: 200 }
export const CUSTOM_DOMAIN_LIMIT: Record<PlanId, number> = { free: 0, spark: 1, starter: 2, builder: 5, pro: 20, growth: 40, scale: 100 }
export const DATABASE_LIMIT: Record<PlanId, number> = { free: 1, spark: 1, starter: 1, builder: 2, pro: 3, growth: 5, scale: 10 }

/** The plan from whatever is stored on the profile. Anything unknown counts as free, the safe side for a limit. */
export function planOf(raw: unknown): PlanId {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(LIVE_SITE_LIMIT, raw) ? (raw as PlanId) : 'free'
}

export type LiveSiteDecision =
  | { action: 'allow' }
  | { action: 'ask'; limit: number; live: number; credits: number }
  | { action: 'charge'; credits: number }
  | { action: 'insufficient'; limit: number; live: number; credits: number; balance: number }

/**
 * Whether a publish may go ahead.
 *  - exempt: support-mode admins and demo projects are never limited.
 *  - alreadyLive: publishing a site that is already live again (an update) is free of this check.
 *  - live: how many sites the owner has live right now.
 *  - confirmed: the person was told the price and agreed.
 */
export function liveSiteDecision(i: { plan: unknown; live: number; alreadyLive: boolean; exempt: boolean; confirmed: boolean; balance: number }): LiveSiteDecision {
  if (i.exempt || i.alreadyLive) return { action: 'allow' }
  const limit = LIVE_SITE_LIMIT[planOf(i.plan)]
  if (i.live < limit) return { action: 'allow' }
  if (!i.confirmed) return { action: 'ask', limit, live: i.live, credits: EXTRA_LIVE_SITE_CREDITS }
  if (i.balance < EXTRA_LIVE_SITE_CREDITS) return { action: 'insufficient', limit, live: i.live, credits: EXTRA_LIVE_SITE_CREDITS, balance: i.balance }
  return { action: 'charge', credits: EXTRA_LIVE_SITE_CREDITS }
}

export const liveSiteMessage = (limit: number, credits = EXTRA_LIVE_SITE_CREDITS): string =>
  `Your plan includes ${limit} live ${limit === 1 ? 'site' : 'sites'}. Putting another one live costs ${credits} credits, once. Updating a site that is already live is always free.`

export type DomainDecision = { action: 'allow' } | { action: 'deny'; limit: number; used: number }

/** A domain bought through WyberAi, an admin acting for a customer, or a domain already on this project is never refused. */
export function domainDecision(i: { plan: unknown; used: number; exempt: boolean; alreadyOnThisProject: boolean }): DomainDecision {
  if (i.exempt || i.alreadyOnThisProject) return { action: 'allow' }
  const limit = CUSTOM_DOMAIN_LIMIT[planOf(i.plan)]
  return i.used < limit ? { action: 'allow' } : { action: 'deny', limit, used: i.used }
}

export const domainMessage = (limit: number): string =>
  limit === 0
    ? 'Connecting your own domain is available on any paid plan.'
    : `Your plan includes ${limit} custom ${limit === 1 ? 'domain' : 'domains'} and you are using ${limit === 1 ? 'it' : 'them all'}. Remove one, or move to a larger plan.`

/**
 * WyberCloud databases are free for 2 years, but every one is a real Google Cloud SQL server. Google for Startups gave $2,000 of credits
 * for two years; a smallest instance costs very roughly $10 a month, so about 8 can run for the whole period. The default cap is that
 * number. Raise it with WYBERCLOUD_MAX_DATABASES once the real monthly cost in the Google Cloud console is known.
 */
export const DEFAULT_DATABASE_CAP = 8
export function databaseCap(raw: string | undefined = process.env.WYBERCLOUD_MAX_DATABASES): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_DATABASE_CAP
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DATABASE_CAP
}

export type DatabaseDecision =
  | { action: 'deny'; limit: number; used: number }
  | { action: 'full'; cap: number }
  | { action: 'allow'; credits: number }

/** used: this person's databases. totalActive: every database that exists right now, for everyone. */
export function databaseDecision(i: { plan: unknown; used: number; totalActive: number; cap?: number; exempt: boolean }): DatabaseDecision {
  if (i.exempt) return { action: 'allow', credits: 0 }
  const limit = DATABASE_LIMIT[planOf(i.plan)]
  if (i.used >= limit) return { action: 'deny', limit, used: i.used }
  const cap = i.cap ?? databaseCap()
  if (i.totalActive >= cap) return { action: 'full', cap }
  return { action: 'allow', credits: DATABASE_CREATE_CREDITS }
}

export const databaseMessage = (limit: number): string =>
  `Your plan includes ${limit} free WyberCloud ${limit === 1 ? 'database' : 'databases'} and you are using ${limit === 1 ? 'it' : 'them all'}. Remove one, or connect your own Supabase account, which works on any plan.`

export const DATABASES_FULL_MESSAGE =
  'All the free WyberCloud databases are taken for now. You can connect your own Supabase account instead, which works on any plan. Tell us in the Feedback panel if you need one here.'
