// Two small things the agency screens got wrong on the live site (8 Dec 2026): a quote opened in US dollars for an
// agency in India, and the project picker listed several projects with the same name and nothing to tell them apart.

const ZONE_CURRENCY: Array<[RegExp, string]> = [
  [/^Asia\/(Kolkata|Calcutta)$/, 'INR'],
  [/^Asia\/Dubai$/, 'AED'],
  [/^Asia\/Singapore$/, 'SGD'],
  [/^Europe\/London$/, 'GBP'],
  [/^Europe\//, 'EUR'],
  [/^Australia\//, 'AUD'],
]

/** The currency a new quote opens in when the business has not chosen one. Always one the quote form offers. */
export function currencyForZone(timeZone: string | undefined, offered: readonly string[]): string {
  const hit = ZONE_CURRENCY.find(([zone]) => zone.test(timeZone ?? ''))?.[1]
  return hit && offered.includes(hit) ? hit : 'USD'
}

type Named = { id: string; name: string | null; updated_at?: string | null }

/** Names for a picker: a repeated name also says when it last changed, and then part of its id if that is not enough. */
export function projectLabels(projects: Named[]): Map<string, string> {
  const count = (values: string[]) => values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())
  const names = projects.map(p => p.name?.trim() || 'Untitled')
  const byName = count(names)
  const dated = projects.map((p, i) => {
    if (byName.get(names[i]) === 1) return names[i]
    const at = p.updated_at ? new Date(p.updated_at) : null
    if (!at || Number.isNaN(at.getTime())) return names[i]
    return `${names[i]} · changed ${at.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
  })
  const byDated = count(dated)
  return new Map(projects.map((p, i) => [p.id, byDated.get(dated[i]) === 1 ? dated[i] : `${dated[i]} · ${p.id.slice(0, 4)}`]))
}
