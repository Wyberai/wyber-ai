// The dialer's rules: which country a number is in, whether it may be rung now, and who is next. One lead at a time
// per SDR, so nobody is ever rung with no one there to speak. Pure: no I/O.

import { callQueue, type QueueLead } from './work'
import { doNotCall } from './rules'
import { waiting } from './speed'

export type Market = 'AE' | 'IN' | 'US'
export interface Window { name: string; tz: string; from: number; to: number; days: number[]; hours: string; note: string }

// days: 0 is Sunday. The US and Canada share +1 and four time zones; this Eastern window is inside 8am to 5pm Pacific too.
export const MARKETS: Record<Market, Window> = {
  AE: { name: 'UAE', tz: 'Asia/Dubai', from: 9, to: 18, days: [1, 2, 3, 4, 5], hours: 'Mon to Fri, 9am to 6pm Dubai', note: 'Marketing calls need a UAE licensed company, its own registered numbers and checking the Do Not Call Register.' },
  IN: { name: 'India', tz: 'Asia/Kolkata', from: 10, to: 19, days: [1, 2, 3, 4, 5, 6], hours: 'Mon to Sat, 10am to 7pm India', note: 'Marketing calls need telemarketer registration, 140-series numbers and checking the Do Not Disturb list.' },
  US: { name: 'US and Canada', tz: 'America/New_York', from: 11, to: 20, days: [1, 2, 3, 4, 5], hours: 'Mon to Fri, 11am to 8pm Eastern', note: 'Do not auto-dial mobiles without consent, and check the Do Not Call Registry.' },
}

const COUNTRY: [RegExp, Market][] = [[/^(uae|united arab emirates|dubai|ae)$/i, 'AE'], [/^(india|in)$/i, 'IN'], [/^(us|usa|united states|united states of america|canada)$/i, 'US']]
const CODE: Record<Market, string> = { AE: '971', IN: '91', US: '1' }

/** The full international number and its market, or null when the country cannot be told. */
export function dialable(phone: string | null, country?: string | null): { number: string; market: Market } | null {
  const raw = (phone ?? '').trim()
  let d = raw.replace(/\D/g, '')
  if (!d) return null
  let full = raw.startsWith('+')
  if (!full && d.startsWith('00')) { d = d.slice(2); full = true }
  if (!full) {
    // A local number: the lead's country says which code to put in front.
    const m = COUNTRY.find(([re]) => re.test((country ?? '').trim()))?.[1]
    if (!m) return null
    // Some lists write the code without the plus.
    if (!(d.startsWith(CODE[m]) && d.length >= 11)) d = CODE[m] + d.replace(/^0+/, '')
  }
  const market: Market | null = d.startsWith('971') && d.length >= 11 ? 'AE' : d.startsWith('91') && d.length === 12 ? 'IN' : d.startsWith('1') && d.length === 11 ? 'US' : null
  return market ? { number: `+${d}`, market } : null
}

/** The weekday and hour on the clock in a time zone. */
function clock(now: Date, tz: string): { day: number; hour: number; time: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type, p.value]))
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), hour: Number(parts.hour), time: `${parts.hour}:${parts.minute}` }
}

export function marketNow(market: Market, now: Date): { open: boolean; time: string } {
  const w = MARKETS[market]
  const c = clock(now, w.tz)
  return { open: w.days.includes(c.day) && c.hour >= w.from && c.hour < w.to, time: c.time }
}

export const MAX_PER_DAY = 2
export const MAX_UNANSWERED = 6
const RETRY = ['no_answer', 'busy', 'voicemail']

export interface CallStats { tries: number; today: number; lastAt: string | null; lastOutcome: string | null }
export interface DialLead extends QueueLead { country: string | null; enquired_at?: string | null; answered_at?: string | null }
export type DialWhy = 'enquiry' | 'overdue' | 'today' | 'new' | 'retry'

/**
 * Who the dialer rings next: the call queue, then people who did not pick up on an earlier day. Left out: anyone
 * outside their calling hours, already rung twice today, or with a number whose country is unknown.
 */
export function dialQueue<T extends DialLead & CallStats>(leads: T[], now: Date, only?: Market | null): (T & { why: DialWhy; number: string; market: Market })[] {
  const due = callQueue(leads, now)
  const queued = new Set(due.map(l => l.id))
  const retry = leads.filter(l => !queued.has(l.id) && !l.next_action_at && !doNotCall(l) && (l.stage === 'new' || l.stage === 'contacted')
    && RETRY.includes(l.lastOutcome ?? '') && l.tries < MAX_UNANSWERED && !!l.lastAt && now.getTime() - new Date(l.lastAt).getTime() > 20 * 3600_000)
    .map(l => ({ ...l, why: 'retry' as const }))
  // Someone who showed interest and is still waiting goes to the front, longest wait first.
  const hot = waiting(leads.filter(l => !doNotCall(l))).map(l => ({ ...l, why: 'enquiry' as const }))
  const first = new Set(hot.map(l => l.id))
  return [...hot, ...[...due, ...retry].filter(l => !first.has(l.id))].flatMap(l => {
    const n = dialable(l.phone, l.country)
    if (!n || (only && n.market !== only) || l.today >= MAX_PER_DAY || !marketNow(n.market, now).open) return []
    return [{ ...l, ...n }]
  })
}
