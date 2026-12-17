// The numbers behind the Insights panel, worked out from the rows the tracker saved. Pure: the same rows always give the same answer.
// Crawlers are left out. A "session" is one visit (one browser tab's session id); a bounce is a session with one page load and nothing done.

import { parseAgent } from './ua'
import { sourceOf } from './sources'

export interface ViewRow { session_id: string; path?: string | null; referrer: string | null; user_agent: string | null; country?: string | null; device?: string | null; created_at: string }
export interface EventRow { session_id: string; kind: string; name: string; value: number | null; country?: string | null; device?: string | null; created_at: string }

export interface Count { label: string; count: number }
export interface Delta { value: number; previous: number; /** Percent change, null when there was nothing before. */ change: number | null }

export interface Summary {
  sessions: Delta
  views: Delta
  /** Percent of sessions that loaded one page and did nothing else. Null with no sessions. */
  bounceRate: number | null
  pagesPerSession: number | null
  sources: Count[]
  devices: Count[]
  browsers: Count[]
  systems: Count[]
  countries: Count[]
  hours: number[]
  contact: { call: number; whatsapp: number; email: number; upi: number; total: number }
  clicks: Count[]
  forms: number
  scroll: { depth: number; share: number }[]
  /** Average seconds people stay, from visits that reported it. */
  avgSeconds: number | null
  vitals: { lcpMs: number | null; cls: number | null; samples: number }
  /** Share of sessions that did at least one thing (tapped, submitted, or reached the end). */
  engaged: number | null
  hasEvents: boolean
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null)
const delta = (value: number, previous: number): Delta => ({ value, previous, change: previous > 0 ? Math.round(((value - previous) / previous) * 100) : null })
const top = (m: Map<string, number>, n = 8): Count[] => [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, n)
const bump = (m: Map<string, number>, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by)
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const mid = Math.floor(s.length / 2); return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2 }

export function summarize(views: ViewRow[], events: EventRow[], previousViews: ViewRow[] = []): Summary {
  const human = views.filter(v => !parseAgent(v.user_agent).bot)
  const before = previousViews.filter(v => !parseAgent(v.user_agent).bot)
  const bySession = new Map<string, ViewRow[]>()
  for (const v of human) bySession.set(v.session_id, [...(bySession.get(v.session_id) ?? []), v])
  const sessions = bySession.size
  const prevSessions = new Set(before.map(v => v.session_id)).size

  const sources = new Map<string, number>(), devices = new Map<string, number>(), browsers = new Map<string, number>(), systems = new Map<string, number>(), countries = new Map<string, number>()
  const hours = Array.from({ length: 24 }, () => 0)
  for (const rows of bySession.values()) {
    const first = rows.slice().sort((a, b) => a.created_at.localeCompare(b.created_at))[0]
    const a = parseAgent(first.user_agent)
    bump(sources, sourceOf(first.referrer))
    bump(devices, first.device && ['mobile', 'tablet', 'desktop'].includes(first.device) ? first.device : a.device)
    bump(browsers, a.browser)
    bump(systems, a.os)
    if (first.country) bump(countries, first.country.toUpperCase())
    hours[new Date(first.created_at).getUTCHours()]++
  }

  const mine = events.filter(e => bySession.has(e.session_id))
  const doers = new Set<string>()
  const contact = { call: 0, whatsapp: 0, email: 0, upi: 0, total: 0 }
  const clicks = new Map<string, number>()
  let forms = 0
  const reached = new Map<number, Set<string>>()
  const seconds: number[] = []
  const lcp: number[] = [], cls: number[] = []
  for (const e of mine) {
    if (e.kind === 'contact') {
      if (e.name === 'call' || e.name === 'whatsapp' || e.name === 'email' || e.name === 'upi') { contact[e.name]++; contact.total++; doers.add(e.session_id) }
    } else if (e.kind === 'click') { bump(clicks, e.name.slice(0, 40) || 'unnamed'); doers.add(e.session_id) }
    else if (e.kind === 'form') { forms++; doers.add(e.session_id) }
    else if (e.kind === 'scroll') { const d = Number(e.name); if ([25, 50, 75, 100].includes(d)) { (reached.get(d) ?? reached.set(d, new Set()).get(d)!).add(e.session_id); if (d === 100) doers.add(e.session_id) } }
    else if (e.kind === 'time' && e.value != null && e.value > 0 && e.value <= 1800) seconds.push(e.value)
    else if (e.kind === 'vital' && e.value != null) { if (e.name === 'lcp' && e.value > 0 && e.value < 60000) lcp.push(e.value); if (e.name === 'cls' && e.value >= 0 && e.value < 5000) cls.push(e.value / 1000) }
  }
  const bounced = [...bySession.entries()].filter(([id, rows]) => rows.length === 1 && !doers.has(id)).length
  const reportedScroll = new Set(mine.filter(e => e.kind === 'scroll').map(e => e.session_id)).size

  const lcpMedian = median(lcp), clsMedian = median(cls)
  return {
    sessions: delta(sessions, prevSessions),
    views: delta(human.length, before.length),
    bounceRate: pct(bounced, sessions),
    pagesPerSession: sessions ? Math.round((human.length / sessions) * 10) / 10 : null,
    sources: top(sources), devices: top(devices), browsers: top(browsers), systems: top(systems), countries: top(countries, 10),
    hours,
    contact, clicks: top(clicks, 10), forms,
    scroll: [25, 50, 75, 100].map(d => ({ depth: d, share: reportedScroll ? Math.round(((reached.get(d)?.size ?? 0) / reportedScroll) * 100) : 0 })),
    avgSeconds: seconds.length ? Math.round(seconds.reduce((a, b) => a + b, 0) / seconds.length) : null,
    vitals: { lcpMs: lcpMedian == null ? null : Math.round(lcpMedian), cls: clsMedian == null ? null : Math.round(clsMedian * 1000) / 1000, samples: Math.max(lcp.length, cls.length) },
    engaged: pct(doers.size, sessions),
    hasEvents: mine.length > 0,
  }
}

/** A plain-words reading of how fast the page loaded, from the median largest-paint time. */
export function speedWord(lcpMs: number | null): string | null {
  if (lcpMs == null) return null
  return lcpMs <= 2500 ? 'Fast' : lcpMs <= 4000 ? 'Could be faster' : 'Slow'
}
