// What a visitor's browser may tell us it did on a page. Only a known set of kinds and names is kept, every text is cut short, and a number
// is held to a sane range, so a forged beacon can add noise to its own project's numbers and nothing more.

export const EVENT_KINDS = new Set(['contact', 'click', 'form', 'scroll', 'time', 'vital'])
const CONTACT = new Set(['call', 'whatsapp', 'email', 'upi'])
export const MAX_EVENTS = 12

export interface CleanEvent { kind: string; name: string; value: number | null; path: string }

export function cleanEvents(raw: unknown): CleanEvent[] {
  if (!Array.isArray(raw)) return []
  const out: CleanEvent[] = []
  for (const e of raw.slice(0, MAX_EVENTS)) {
    if (!e || typeof e !== 'object') continue
    const kind = String((e as { kind?: unknown }).kind ?? '')
    if (!EVENT_KINDS.has(kind)) continue
    const name = String((e as { name?: unknown }).name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
    if (kind === 'contact' && !CONTACT.has(name)) continue
    if (kind === 'scroll' && !['25', '50', '75', '100'].includes(name)) continue
    if (kind === 'vital' && !['lcp', 'cls'].includes(name)) continue
    const v = Number((e as { value?: unknown }).value)
    const value = Number.isFinite(v) ? Math.max(0, Math.min(1e7, v)) : null
    out.push({ kind, name, value, path: String((e as { path?: unknown }).path ?? '/').slice(0, 300) })
  }
  return out
}
