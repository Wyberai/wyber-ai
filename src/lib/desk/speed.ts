// Speed to lead: how long someone who showed interest has waited, who takes them, and whether they asked for
// information. Pure: no I/O.

export interface Enquired { enquired_at?: string | null; answered_at?: string | null }

/** Past this many minutes a waiting enquiry is shown as late. */
export const LATE_AFTER_MIN = 5

export const isWaiting = (l: Enquired): boolean => !!l.enquired_at && !l.answered_at

export const minutesBetween = (from: string, to: Date | string): number =>
  Math.max(0, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / 60_000))

export function showWait(min: number): string {
  if (min < 60) return `${min} min`
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ${min % 60} min`
  return `${Math.floor(min / 1440)} days`
}

/** Longest wait first. */
export const waiting = <T extends Enquired>(leads: T[]): T[] =>
  leads.filter(isWaiting).sort((a, b) => a.enquired_at!.localeCompare(b.enquired_at!))

/** Enquiries of the last `days` days (each lead's latest): how many, how fast the typical answer was, who still waits. */
export function responseStats(leads: Enquired[], now: Date, days = 7): { enquiries: number; medianMin: number | null; waiting: number } {
  const since = now.getTime() - days * 86_400_000
  const recent = leads.filter(l => l.enquired_at && new Date(l.enquired_at).getTime() >= since)
  const times = recent.filter(l => l.answered_at).map(l => minutesBetween(l.enquired_at!, l.answered_at!)).sort((a, b) => a - b)
  const mid = Math.floor(times.length / 2)
  const median = !times.length ? null : times.length % 2 ? times[mid] : Math.round((times[mid - 1] + times[mid]) / 2)
  return { enquiries: recent.length, medianMin: median, waiting: leads.filter(isWaiting).length }
}

/** The SDR with the fewest recent enquiries takes the next one. Team leads only when there is no SDR. */
export function pickOwner(team: { email: string; role?: string | null }[], recentOwners: (string | null)[]): string | null {
  const sdrs = team.filter(t => t.role !== 'lead')
  const load = new Map<string, number>()
  for (const o of recentOwners) if (o) load.set(o, (load.get(o) ?? 0) + 1)
  const ranked = [...(sdrs.length ? sdrs : team)].sort((a, b) => (load.get(a.email) ?? 0) - (load.get(b.email) ?? 0) || a.email.localeCompare(b.email))
  return ranked[0]?.email ?? null
}

/**
 * Whether a written reply asks to be sent something. Deliberately narrow: a wrong yes emails someone an answer they
 * did not ask for, a wrong no still alerts their SDR.
 */
export function asksForInfo(text: string): boolean {
  const t = text.toLowerCase()
  if (/\b(don'?t|do not|no need to|stop)\s+(send|share|email)/.test(t)) return false
  return /\b(send|share|email)\b[^.?!]{0,40}\b(info|information|details|deck|brochure|portfolio|pricing|price|examples)\b/.test(t)
    || /\b(more (info|information|details)|tell me more|know more)\b/.test(t)
}

/** wa.me needs the country code, so a short national number gets no link. */
export function whatsappLink(phone: string | null | undefined, text = ''): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (digits.length < 11 || digits.startsWith('0')) return null
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
