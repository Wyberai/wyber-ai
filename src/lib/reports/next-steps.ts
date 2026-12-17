// The next steps after a report: three to five things to do, each tied to a number that was in the file. The writer sees only the figures
// and short labels worked out from the report, never the file itself, and is told to invent nothing. Without a writer the steps come
// straight from the findings.

import type { ModelCall } from '@/lib/build-spec/types'
import type { Analysis } from './analyze'

export function plainSteps(a: Analysis): string[] {
  const steps = a.findings.filter(f => f.tone !== 'good' || f.action).map(f => f.title.replace(/\.$/, '') + (f.action ? '. Ask the chat to do it.' : '.')).slice(0, 5)
  if (!steps.length) steps.push('Download this report again in a month and compare it with this one.')
  return steps
}

export async function nextSteps(a: Analysis, business: string, call: ModelCall | null): Promise<string[]> {
  if (!call || (!a.findings.length && !a.stats.length)) return plainSteps(a)
  try {
    const { text } = await call(
      'You advise the owner of a small business on what to do next after reading a report about their website or social media. Reply with only a JSON array of 3 to 5 short strings. Each is one concrete thing the owner can do this week, in plain words, tied to a figure in the facts you are given. Never invent a number, a competitor, a keyword or a result that is not in the facts. If the facts are thin, say what to measure next instead. No jargon, no hype.',
      `The business:\n${business.slice(0, 1500)}\n\nWhat the report says (${a.label}):\n${JSON.stringify({ stats: a.stats, findings: a.findings.map(f => ({ title: f.title, detail: f.detail })), facts: a.facts }).slice(0, 5000)}`,
    )
    const json = /\[[\s\S]*\]/.exec(text)?.[0]
    const list = json ? JSON.parse(json) : null
    const steps = Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string' && s.trim().length >= 15).map(s => s.replace(/\s+/g, ' ').trim().slice(0, 300)).slice(0, 5) : []
    return steps.length >= 2 ? steps : plainSteps(a)
  } catch {
    return plainSteps(a)
  }
}
