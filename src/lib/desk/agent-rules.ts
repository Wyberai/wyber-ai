// The follow-up agent's rules: when a nudge or a reminder is due, the booking link, the plain drafts used when no
// model answers, and the checks on what a model wrote. Pure: no I/O.

import { doNotCall, type DeskLead } from './rules'
import { meetingTime } from './when'

/** Marks a meeting booked on Cal.com, which sends its own reminders. */
export const CAL_MEETING = 'Meeting (booked online)'

export type DraftKind = 'reply' | 'nudge' | 'reminder'
export interface Draft { subject: string; body: string; whatsapp: string; warning: string | null }

export const BOOKING_URL = 'https://cal.com/wyberai/wyber-ai-build-consultation'

/** Filled in with who they are, so the booking comes back matched to this lead. */
export function bookingLink(lead: { name: string; email: string | null }): string {
  const q = new URLSearchParams({ name: lead.name })
  if (lead.email) q.set('email', lead.email)
  return `${BOOKING_URL}?${q}`
}

/** Days of silence before the first, second and third nudge. After the third the agent stops. */
export const NUDGE_DAYS = [1, 3, 7]
const NUDGE_STAGES = ['new', 'contacted', 'replied']

type Engaged = DeskLead & { enquired_at?: string | null; answered_at?: string | null }

/** Only people who showed interest, were answered and then went quiet. Cold leads have their own email plays. */
export function nudgeDue(lead: Engaged, lastContactAt: string | null, nudgesSoFar: number, now: Date): boolean {
  if (!lead.enquired_at || !lead.answered_at || doNotCall(lead) || !NUDGE_STAGES.includes(lead.stage)) return false
  if (nudgesSoFar >= NUDGE_DAYS.length || !lastContactAt) return false
  return now.getTime() - new Date(lastContactAt).getTime() >= NUDGE_DAYS[nudgesSoFar] * 86_400_000
}

/** Hours until a booked meeting, or null when there is none ahead. */
export function hoursToMeeting(lead: { stage: string; next_action_at?: string | null }, now: Date): number | null {
  if (lead.stage !== 'meeting_booked' || !lead.next_action_at) return null
  const h = (new Date(lead.next_action_at).getTime() - now.getTime()) / 3600_000
  return h > 0 ? h : null
}

export { meetingTime }

const first = (name: string) => name.trim().split(/\s+/)[0] || 'there'

/** Used when there is no model key or the model fails: true of anyone, so an SDR can send it as it is. */
export function plainDraft(kind: DraftKind, lead: Engaged, sdr: string, nudge = 0): Draft {
  const hi = `Hi ${first(lead.name)},`
  const link = bookingLink(lead)
  const sign = `\n\n${sdr}\nWyberAi`
  const make = (subject: string, body: string, whatsapp: string): Draft => ({ subject, body: `${hi}\n\n${body}${sign}`, whatsapp: `${hi} ${whatsapp}`, warning: null })
  if (kind === 'reminder') {
    const when = meetingTime(lead.next_action_at!, lead)
    return make('Our meeting', `A reminder that we meet on ${when}. If the time no longer works, reply and we will move it.`, `a reminder that we meet on ${when}. Does that still work?`)
  }
  if (kind === 'reply') return make('Your message', `Thank you for writing back. A short call is the quickest way to answer properly. Pick a time here: ${link}`, `thank you for your message. Shall we talk it through? Pick a time: ${link}`)
  const lines = [
    `Following up on your enquiry. Is this still something you want to look at? You can pick a time here: ${link}`,
    'One question that helps: which task takes your team the most time each week? A one line answer is enough.',
    'I will leave it here for now. If software for your business moves up the list, reply to this and I will pick it up.',
  ]
  const text = lines[Math.min(nudge, lines.length - 1)]
  return make('Following up', text, text.charAt(0).toLowerCase() + text.slice(1))
}

const MONEY = /(?:[$€£₹]|\b(?:usd|aed|inr|rs\.?)\s?)\s?\d|\b\d[\d,.]*\s?(?:k\b|dollars|dirhams|rupees|lakh)/i

/**
 * What a model wrote, made safe to show an SDR: no links but the booking link, no merge marks or HTML, and a warning
 * when it names money, since no price is ever ours to invent.
 */
export function readDraft(text: string, link: string): Draft | null {
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as Record<string, unknown>
    const clean = (v: unknown, max: number) => String(v ?? '')
      .replace(/https?:\/\/\S+/g, '').replace(/\{\{booking_link\}\}/g, link).replace(/\{\{|\}\}|[<>]/g, '')
      .replace(/\r\n/g, '\n').trim().slice(0, max)
    const subject = clean(j.subject, 150).replace(/\s+/g, ' ')
    const body = clean(j.email, 2500)
    const whatsapp = clean(j.whatsapp, 700)
    if (!body || !subject) return null
    return { subject, body, whatsapp, warning: MONEY.test(`${body} ${whatsapp}`) ? 'This mentions money. Check the figure before sending.' : null }
  } catch { return null }
}
