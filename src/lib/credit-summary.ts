// "Where did my credits go": the person's own usage rows added up by kind and by day.
export interface UsageRow { amount: number; reason: string; credits_before: number | null; credits_after: number | null; created_at: string; project_id: string | null }

/** Positive is spent, negative is given back. The stored balances are used because the sign of `amount` differs between writers. */
export function spentBy(row: UsageRow): number {
  return row.credits_before !== null && row.credits_after !== null ? row.credits_before - row.credits_after : row.amount
}

const NAMES: [RegExp, string][] = [
  [/web-build|app-build|saas-build|^generation$|mobile-build/, 'Building apps'],
  [/edit|modification/, 'Changes'],
  [/plan/, 'Plans'],
  [/image/, 'Images'],
  [/audio|voice|video/, 'Voice and video'],
  [/agent|canvas/, 'Agents and workflows'],
  [/scan|seo|security/, 'Scans'],
  [/preview/, 'Phone preview'],
]
export const kindOf = (reason: string) => NAMES.find(([re]) => re.test(reason.replace(/^refund:/, '')))?.[1] ?? 'Other'

export interface Bar { label: string; credits: number }
export interface CreditSummary { spent: number; givenBack: number; byKind: Bar[]; byProject: Bar[]; byDay: Bar[] }

export function summarise(rows: UsageRow[], projectNames: Record<string, string> = {}): CreditSummary {
  let spent = 0
  let givenBack = 0
  const kinds: Record<string, number> = {}
  const projects: Record<string, number> = {}
  const days: Record<string, number> = {}
  for (const row of rows) {
    const n = spentBy(row)
    if (!n) continue
    if (n > 0) spent += n
    else givenBack -= n
    const kind = kindOf(row.reason)
    kinds[kind] = (kinds[kind] ?? 0) + n
    if (row.project_id) {
      const name = projectNames[row.project_id] ?? 'A deleted project'
      projects[name] = (projects[name] ?? 0) + n
    }
    const day = row.created_at.slice(0, 10)
    days[day] = (days[day] ?? 0) + n
  }
  const bars = (o: Record<string, number>) => Object.entries(o).filter(([, v]) => v > 0).map(([label, credits]) => ({ label, credits }))
  const biggest = (o: Record<string, number>) => bars(o).sort((a, b) => b.credits - a.credits)
  return { spent, givenBack, byKind: biggest(kinds), byProject: biggest(projects).slice(0, 8), byDay: bars(days).sort((a, b) => a.label.localeCompare(b.label)) }
}
