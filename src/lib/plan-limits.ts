// What each plan may keep live, connect and run (approved 2 Dec 2026). Everything is in credits and the existing plans: no new plan and
// no new subscription. A limit is only ever checked when something NEW is added, so nothing a person already has is taken away.
//
//   Live published sites:  an extra one beyond the plan's limit costs EXTRA_LIVE_SITE_CREDITS, once, when it goes live.
//   Custom domains:        a plan's limit is a hard limit (a domain bought through WyberAi is always allowed).
//   WyberCloud databases:  a plan's limit is a hard limit, and creating one costs DATABASE_CREATE_CREDITS.
//
// Pure functions only, so every rule can be tested without a database.

import type { PlanId } from './credits'

export const EXTRA_LIVE_SITE_CREDITS = 40
export const DATABASE_CREATE_CREDITS = 5

// Growth and Scale are sold through checkout but not shown on the pricing page; they continue the ladder at twice the plan below.
export const LIVE_SITE_LIMIT: Record<PlanId, number> = { free: 1, spark: 3, starter: 5, builder: 15, pro: 50, growth: 100, scale: 200 }
export const CUSTOM_DOMAIN_LIMIT: Record<PlanId, number> = { free: 0, spark: 1, starter: 2, builder: 5, pro: 20, growth: 40, scale: 100 }
export const DATABASE_LIMIT: Record<PlanId, number> = { free: 0, spark: 0, starter: 1, builder: 3, pro: 10, growth: 20, scale: 50 }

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
 *  - exempt: support-mode admins, internal tools and demo projects are never limited.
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

export type DatabaseDecision =
  | { action: 'deny'; limit: number; used: number }
  | { action: 'insufficient'; balance: number }
  | { action: 'allow'; credits: number }

export function databaseDecision(i: { plan: unknown; used: number; balance: number; exempt: boolean }): DatabaseDecision {
  if (i.exempt) return { action: 'allow', credits: 0 }
  const limit = DATABASE_LIMIT[planOf(i.plan)]
  if (i.used >= limit) return { action: 'deny', limit, used: i.used }
  if (i.balance < DATABASE_CREATE_CREDITS) return { action: 'insufficient', balance: i.balance }
  return { action: 'allow', credits: DATABASE_CREATE_CREDITS }
}

export const databaseMessage = (limit: number): string =>
  limit === 0
    ? 'WyberCloud databases are available from the Starter plan. You can connect your own Supabase account on any plan.'
    : `Your plan includes ${limit} WyberCloud ${limit === 1 ? 'database' : 'databases'} and you are using ${limit === 1 ? 'it' : 'them all'}. Remove one, or move to a larger plan.`
