// A search ad campaign written out as a file the owner imports into Google Ads Editor, under their own account. We never touch
// their ad account or their money, and take nothing from their spend.

export interface AdPlan { campaign: string; dailyBudget: number; keywords: string[]; headlines: string[]; descriptions: string[] }

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').replace(/!{2,}/g, '!').trim().slice(0, max).trim() : '')
const list = (v: unknown, max: number, count: number) => (Array.isArray(v) ? [...new Set(v.map(x => clean(x, max)).filter(Boolean))].slice(0, count) : [])

/** Null unless it has enough for Google to accept: 3 headlines, 2 descriptions and a keyword. Lengths are Google's limits. */
export function readPlan(reply: string): AdPlan | null {
  try {
    const raw = JSON.parse(/\{[\s\S]*\}/.exec(reply)?.[0] ?? '')
    const plan: AdPlan = { campaign: clean(raw.campaign, 80) || 'New campaign', dailyBudget: Math.max(0, Number(raw.dailyBudget) || 0), keywords: list(raw.keywords, 80, 20), headlines: list(raw.headlines, 30, 15), descriptions: list(raw.descriptions, 90, 4) }
    return plan.headlines.length >= 3 && plan.descriptions.length >= 2 && plan.keywords.length ? plan : null
  } catch { return null }
}

// A cell starting with these is run as a formula by spreadsheets.
const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`

/** Everything is written as Paused: nothing spends until the owner switches it on. */
export function adsEditorCsv(plan: AdPlan, url: string, budget: number): string {
  const heads = Array.from({ length: 15 }, (_, i) => `Headline ${i + 1}`)
  const descs = Array.from({ length: 4 }, (_, i) => `Description ${i + 1}`)
  const columns = ['Campaign', 'Campaign Type', 'Budget', 'Campaign Status', 'Ad Group', 'Keyword', 'Criterion Type', 'Ad type', 'Final URL', ...heads, ...descs, 'Status']
  const row = (v: Record<string, string | number>) => columns.map(c => cell(v[c] ?? '')).join(',')
  const group = { Campaign: plan.campaign, 'Ad Group': 'Ad group 1' }
  return [
    columns.map(cell).join(','),
    row({ Campaign: plan.campaign, 'Campaign Type': 'Search', Budget: budget, 'Campaign Status': 'Paused' }),
    ...plan.keywords.map(k => row({ ...group, Keyword: k, 'Criterion Type': 'Phrase', Status: 'Paused' })),
    row({ ...group, 'Ad type': 'Responsive search ad', 'Final URL': url, ...Object.fromEntries(plan.headlines.map((h, i) => [`Headline ${i + 1}`, h])), ...Object.fromEntries(plan.descriptions.map((d, i) => [`Description ${i + 1}`, d])), Status: 'Paused' }),
  ].join('\r\n')
}
