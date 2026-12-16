import { headers, cookies } from 'next/headers'
import { DOOR_COOKIE, parseDoorCookie } from '@/lib/intent/persona'
import { resolveRegion, isOwnerPreview } from '@/lib/region'
import { resolveHeroSegment, type HeroSegment } from '@/lib/hero-segments'
import { buildPrior } from '@/lib/intent/prior'
import { intentExperimentOn, decodeXp, XP_COOKIE } from '@/lib/intent/experiment'
import type { Door, Prior } from '@/lib/intent/types'
import type { Currency } from '@/lib/currency'

export type HomePersonal = {
  currency: Currency
  owner: boolean
  segment: HeroSegment | null
  intentPrior: Prior | null
  initialDoor: Door | null
  initialAsking: boolean
}

/**
 * What the homepage knows about this visitor, resolved on the server so the first paint is already right (same rules as the
 * previous homepage): currency from the IP country, hero segment from utm/referer, and, only while the India intent
 * experiment flag is on, the visitor's door. Untagged visitors outside India get the plain page.
 */
export async function resolveHomePersonal(sp: Record<string, string | string[] | undefined>): Promise<HomePersonal> {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null
  const currency = await resolveRegion()
  const owner = await isOwnerPreview()
  const h = await headers()
  let segment: HeroSegment | null = null
  if (process.env.NEXT_PUBLIC_ADAPTIVE_HERO !== '0') {
    segment = resolveHeroSegment({ utmSource: one(sp.utm_source), utmCampaign: one(sp.utm_campaign), referer: h.get('referer') })
  }
  let intentPrior: Prior | null = null
  let initialDoor: Door | null = null
  let initialAsking = false
  if (intentExperimentOn(process.env.NEXT_PUBLIC_INTENT_EXPERIMENT) && currency === 'INR') {
    intentPrior = buildPrior({
      path: '/',
      utmSource: one(sp.utm_source), utmCampaign: one(sp.utm_campaign), utmContent: one(sp.utm_content), forParam: one(sp.for),
      referer: h.get('referer'), country: h.get('x-vercel-ip-country'), region: h.get('x-vercel-ip-country-region'), acceptLanguage: h.get('accept-language'),
    })
    const jar = await cookies()
    const placed = decodeXp(jar.get(XP_COOKIE)?.value)?.variant
    const forcedControl = one(sp.xp) === 'control' || (placed === 'control' && one(sp.xp) !== 'intent')
    if (!forcedControl) {
      initialDoor = parseDoorCookie(jar.get(DOOR_COOKIE)?.value) ?? (intentPrior.confidence >= 0.75 ? intentPrior.door : null)
      initialAsking = !initialDoor
    }
  }
  return { currency, owner, segment, intentPrior, initialDoor, initialAsking }
}
