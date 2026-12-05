// The fixed quote in a consultation breakdown: one price in US dollars and one delivery date.
// /consult and the UAE ads promise "a fixed price and a delivery date in writing within 24 hours", so the breakdown email carries them.
// Pure and shared: the admin form, the API route and the email all use the same checks and the same date wording.

/** The three build sizes on /consult, for quick-filling the price. The delivery date is always typed by a person. */
export const QUOTE_SIZES = [
  { name: 'Simple', price: 199, when: '24 hours' },
  { name: 'Medium', price: 399, when: '3 working days' },
  { name: 'Complex', price: 799, when: '1 week' },
] as const

export const MAX_QUOTE_USD = 50_000

export interface QuoteInput { price_usd?: unknown; delivery_date?: unknown }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const blank = (v: unknown) => v === undefined || v === null || v === ''

/** Today as YYYY-MM-DD (UTC). */
export function todayIso(now: Date = new Date()): string { return now.toISOString().slice(0, 10) }

function parseIso(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  // a round trip rejects 2026-02-31 and similar
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null
}

/** "Monday 14 December 2026". Built by hand so it never depends on the server's locale. */
export function formatDeliveryDate(iso: string): string {
  const dt = parseIso(iso)
  if (!dt) return iso
  return `${DAYS[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`
}

/** "14 Dec". */
export function formatShortDate(iso: string): string {
  const dt = parseIso(iso)
  return dt ? `${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()].slice(0, 3)}` : iso
}

/**
 * Null when there is no quote at all or a good one. A message when the price or the date is wrong, or when only one is given:
 * half a quote is worse than none, because the call promised both.
 */
export function validateQuote(q: QuoteInput, today: string = todayIso()): string | null {
  const hasPrice = !blank(q.price_usd)
  const hasDate = !blank(q.delivery_date)
  if (!hasPrice && !hasDate) return null
  if (hasPrice !== hasDate) return 'Give both a fixed price and a delivery date, or neither.'
  const price = q.price_usd
  if (typeof price !== 'number' || !Number.isInteger(price) || price < 1 || price > MAX_QUOTE_USD) return `The price must be a whole number of US dollars from 1 to ${MAX_QUOTE_USD.toLocaleString('en-US')}.`
  const date = q.delivery_date
  if (typeof date !== 'string' || !parseIso(date)) return 'The delivery date must be a real date.'
  if (date < today) return 'The delivery date is in the past.'
  return null
}

/** True when a validated quote is present, so callers can narrow the types. */
export function hasQuote(q: QuoteInput): q is { price_usd: number; delivery_date: string } {
  return !blank(q.price_usd) && !blank(q.delivery_date)
}
