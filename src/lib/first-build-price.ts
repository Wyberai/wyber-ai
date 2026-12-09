// The approximate price of a first build, shown next to the build button before anything is sent. Display only: it reads the same
// tables the server charges from, and changes no price.
//
// A build is priced by its size tier and by one of two columns, chosen from how complex the request is rated. The size is not known
// until the plan exists, so this shows the usual size for the type with both columns as the range. A very large build can cost more,
// and the owner gets a receipt when it does.

import { creditCost, type ActionType, type BuildSizeTier, type ModelTier } from './credits'
import { isLaunchReadyApp, LAUNCH_READY_MIN_TIER } from './launch-ready'
import { isLaunchReadyWebsite, WEBSITE_MIN_TIER } from './website-ready'
import { isLaunchReadySaas, SAAS_MIN_TIER } from './saas-ready'
import { isLaunchReadyMobile, MOBILE_MIN_TIER } from './mobile-ready'

export type BuildMode = 'app' | 'mobile' | 'website' | 'saas'

const ACTION: Record<BuildMode, ActionType> = { app: 'web-build', mobile: 'mobile-build', website: 'website-build', saas: 'saas-build' }

/** The smallest size a build of this type is priced at, when the type has a floor. */
function floorTier(mode: BuildMode): BuildSizeTier | null {
  if (mode === 'app' && isLaunchReadyApp(mode)) return LAUNCH_READY_MIN_TIER
  if (mode === 'website' && isLaunchReadyWebsite(mode)) return WEBSITE_MIN_TIER
  if (mode === 'saas' && isLaunchReadySaas(mode)) return SAAS_MIN_TIER
  if (mode === 'mobile' && isLaunchReadyMobile(mode)) return MOBILE_MIN_TIER
  return null
}

/**
 * With a floor, every build is at least that size, so the range is that size in both columns. Without one the size depends on the
 * plan, so the range runs from the smallest size to a large build rather than understating a big one.
 */
export function firstBuildPriceRange(mode: BuildMode): { low: number; high: number } {
  const floor = floorTier(mode)
  const low = creditCost(ACTION[mode], 'fast', floor ?? 'small')
  const high = creditCost(ACTION[mode], 'default', floor ?? 'large')
  return { low, high: Math.max(low, high) }
}

/**
 * One column of the price table in Settings: from the smallest size this type of build can be charged at (the launch-ready floor when
 * it is on) up to the largest. Before this, the table started at the small size even where every build is charged at least large.
 */
export function buildRowPriceRange(mode: BuildMode, column: ModelTier): { low: number; high: number } {
  const low = creditCost(ACTION[mode], column, floorTier(mode) ?? 'small')
  return { low, high: Math.max(low, creditCost(ACTION[mode], column, 'xl')) }
}

export function firstBuildPriceText(mode: BuildMode): string {
  const { low, high } = firstBuildPriceRange(mode)
  return low === high ? `~${low} cr` : `~${low}–${high} cr`
}

export const FIRST_BUILD_PRICE_NOTE =
  'About what a first build of this kind costs. The exact price is set once your plan is made. A very large build can cost more, and you get a receipt if it does.'
