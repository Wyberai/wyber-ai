import type { Segment, Stage } from './stages'

// Shape of a crm_contacts row, plus normalisation helpers. Pure.

export interface Contact {
  id: string
  created_at: string
  updated_at: string
  name: string
  email: string | null
  phone: string | null
  phone_norm: string | null
  company: string | null
  title: string | null
  country: string | null
  segment: Segment
  source: string
  source_ref: string | null
  stage: Stage
  value_usd: number
  score: number
  tags: string[]
  next_action: string | null
  next_action_at: string | null
  last_touch_at: string | null
  closed_at: string | null
  lost_reason: string | null
  notes: string | null
}

/** Last 10 digits, so +91 98765 43210 and 098765-43210 match. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const d = (raw ?? '').replace(/\D/g, '')
  // A UAE mobile written locally (050…, 50…) is the same person as +971 50…, whose last ten digits are 150….
  const uae = /^(?:(?:00)?9710?|0)?(5\d{8})$/.exec(d)
  if (uae) return `1${uae[1]}`
  return d.length >= 10 ? d.slice(-10) : null
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  const e = (raw ?? '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null
}

// The founder's own and test addresses are never leads (standing rule).
const OWNED = ['hello@wyberai.com', 'sumeet.sutar@tryreconsignal.com', 'sumit.sutar259@gmail.com', 'reconsignal', 'continuum', 'vthaku89', 'signalpulsehq.com']
export function isOwnedEmail(email: string | null | undefined): boolean {
  const v = (email ?? '').toLowerCase()
  return !!v && (/@(wyberai\.com|sendkar\.shop)$/.test(v) || OWNED.some(o => v.includes(o)))
}

/** One of our own addresses named in DESK_TEST_EMAILS, so the sales desk can be tried end to end. */
export function isTestAddress(email: string | null | undefined): boolean {
  const v = (email ?? '').trim().toLowerCase()
  return isOwnedEmail(v) && (process.env.DESK_TEST_EMAILS ?? '').toLowerCase().split(/[\s,]+/).includes(v)
}

/** Why the sales desk must not email this address, or null. With DESK_TEST_ONLY=true only test addresses get mail. */
export function mayNotEmail(email: string | null | undefined): string | null {
  if (isTestAddress(email)) return null
  if (isOwnedEmail(email)) return 'That is one of our own addresses'
  return process.env.DESK_TEST_ONLY === 'true' ? 'Test mode is on: only our test addresses get email. Nothing was sent.' : null
}

/** Key used to find "the same person" across sources: email first, then phone. */
export function matchKeys(c: { email?: string | null; phone?: string | null }): { email: string | null; phone: string | null } {
  return { email: normalizeEmail(c.email), phone: normalizePhone(c.phone) }
}
