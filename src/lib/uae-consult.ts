// What is different on /uae-consult from the shared consult page (src/app/consult/ConsultView.tsx). English only, prices in US dollars.
// Everything here is either a promise the shared page already makes or a plain statement of how the UAE call works.

export interface UaeBuild { kind: string; title: string; what: string; parts: string }
export type UaeFact = [title: string, text: string]
export type UaeFaq = [question: string, answer: string]

/** When calls can be booked. The Cal.com UAE event must be set to the same hours (docs: the founder chose seven days, 09:00 to 18:00 Gulf time). */
export const UAE_HOURS = 'Monday to Sunday, 09:00 to 18:00 Gulf time'

/**
 * Whether the page may state the opening hours. In production only once a UAE calendar is linked (CAL_UAE_LINK), so the page can
 * never promise hours the booking calendar does not offer. On previews and in development it is on, so the page can be reviewed.
 */
export function uaeHoursLive(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.CAL_UAE_LINK?.trim()) || env.VERCEL_ENV !== 'production'
}

export const UAE_TITLE = 'Free app idea call for UAE businesses: leave with a plan to build it'
export const UAE_DESCRIPTION = '30 minutes with the founder. A written plan, a fixed price in US dollars and a delivery date within 24 hours. Free, no card, no obligation.'

export const UAE_LEDE = 'Starting or growing a business in the UAE? Book 30 minutes with the founder of WyberAi. Describe your idea in plain English, and within 24 hours you get it in writing: what to build first, the tools it needs, a fixed price and a delivery date.'

export const UAE_BUILDS: UaeBuild[] = [
  { kind: 'SaaS', title: 'A booking platform for service businesses', what: 'Clinics, salons and studios take bookings online and run their day from one screen.', parts: 'Accounts and staff, availability, public booking pages, reminders, plans and billing, an admin view.' },
  { kind: 'Web app', title: 'A customer portal for a trading company', what: 'Customers log in to see their quotes, orders and invoices.', parts: 'Logins, quotes and orders, invoices, status updates, a back office for your team.' },
  { kind: 'Mobile app', title: 'An ordering and delivery app', what: 'A real phone app your customers install, with a web panel for you.', parts: 'A menu or catalogue, orders, live status, notifications, an admin panel for your team.' },
  { kind: 'Website', title: 'A business site that sells', what: 'A multi-page site that looks like you and takes orders or bookings.', parts: 'Pages, a catalogue or services list, checkout or booking, content you can change yourself.' },
]

export function uaeFacts(hoursLive: boolean): UaeFact[] {
  // Always four cards, so the grid never leaves an orphan gap.
  return [
    hoursLive
      ? ['Open every day', `Calls run ${UAE_HOURS}. The calendar shows times in your own time zone.`]
      : ['Pick your own time', 'The calendar shows times in your own time zone, so you book when it suits you.'],
    ['Prices in US dollars', 'Your quote and the three build sizes are in US dollars, so you know the price before you commit.'],
    ['Built in English', 'What we build today is in English. If you need Arabic, say so on the call and you get a plain answer on what is and is not possible.'],
    ['In writing within 24 hours', 'The plan, the fixed price and the delivery date arrive by email, so you can decide at your own pace.'],
  ]
}

/** The questions only a UAE visitor asks, added to the shared list: opening hours first, currency and language last. */
export function uaeFaqBefore(hoursLive: boolean): UaeFaq[] {
  return hoursLive ? [['When can I book?', `Every day, ${UAE_HOURS}. The calendar shows times in your own time zone.`]] : []
}
export const UAE_FAQ_AFTER: UaeFaq[] = [
  ['What currency are prices in?', 'US dollars. After the call you get one fixed price in US dollars and one delivery date.'],
  ['Can the app or site be in Arabic?', 'Not yet. What we build today is in English. If you need Arabic, tell us on the call and we will say plainly what is and is not possible.'],
]
