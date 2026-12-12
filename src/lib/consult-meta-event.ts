// A booked consultation call, told to Meta so ad campaigns can optimise for booked calls and not just clicks.
// Pure: turns a Cal.com booking into the input for `sendMetaEvent` (src/lib/meta-capi.ts). Sent from the Cal.com webhook
// on BOOKING_CREATED only (not on a reschedule or a cancel).
//
// What Meta receives: the standard `Schedule` event, a hashed email (hashed inside sendMetaEvent), the page the booking
// came from, and the ad's click id when the booking carried one. No name, no phone, no intake answers, no money value.

import { isOwnedEmail } from './crm/contact'
import type { MetaEventInput } from './meta-capi'

const SITE = 'https://wyberai.com'

export interface BookingForMeta {
  uid?: string
  attendees?: { email?: string }[]
  metadata?: Record<string, unknown> | null
}

/** The ad click id as Meta's `fbc` value: fb.<subdomain index>.<time in ms>.<click id>. */
export function fbcFromClickId(clickId: string, now: number = Date.now()): string {
  return `fb.1.${now}.${clickId}`
}

const cleanClickId = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\w.\-~]/g, '').slice(0, 100) : '')

/**
 * Null when there is nothing safe to send: no booking id (it is the dedupe key, so a webhook retry counts once), no email,
 * or one of the founder's own or test addresses (those are never leads, and would teach Meta the wrong audience).
 */
export function scheduleEventFor(b: BookingForMeta, now: number = Date.now()): MetaEventInput | null {
  const uid = (b.uid ?? '').trim()
  const email = (b.attendees?.[0]?.email ?? '').trim()
  if (!uid || !email || isOwnedEmail(email)) return null
  const md = b.metadata ?? {}
  const click = cleanClickId(md.fbclid)
  // Same shape buildCalSrc allows: one path segment, so nothing odd ends up in the source url.
  const landing = typeof md.landing === 'string' && /^\/[a-z-]{1,40}$/.test(md.landing) ? md.landing : '/consult'
  return {
    eventName: 'Schedule',
    eventId: `cal_${uid}`,
    email,
    eventSourceUrl: `${SITE}${landing}`,
    fbc: click ? fbcFromClickId(click, now) : null,
  }
}
