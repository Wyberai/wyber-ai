// One look at one competitor. Used when the owner presses the button and by the scheduled run. Server only.

import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkServerUrl, guardedFetch } from '@/lib/mcp-client/guarded-fetch'
import { MAX_FINDINGS, REPORT_TOOL, RESEARCH_SYSTEM, researchMessage, toFindings, type Competitor, type Finding } from './competitors'
import { ESTIMATES } from './pricing'
import { askModel, charged } from './spend'
import type { Profile } from './studio'

/** A mark of the words on their page, so a scheduled look can tell that nothing changed without paying to read it. */
export async function pagePrint(url: string, f: typeof guardedFetch = guardedFetch): Promise<string> {
  if (!url || typeof checkServerUrl(url) === 'string') return ''
  try {
    const res = await f(url, { headers: { 'user-agent': 'WyberAi competitor watch' } })
    if (!res.ok) return ''
    const words = (await res.text()).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    return words ? createHash('sha256').update(words).digest('hex') : ''
  } catch { return '' }
}

export async function research(db: SupabaseClient, userId: string, profile: Profile | null, c: Competitor, instructions: string, now = new Date()): Promise<'poor' | { found: Finding[] | null; credits: number }> {
  const done = await charged(db, userId, ESTIMATES.research, 'competitor-research', async () => {
    const { input, costUsd, searched } = await askModel('competitor-watch', {
      system: RESEARCH_SYSTEM, content: researchMessage(profile, c, instructions, now.toISOString().slice(0, 10)), tool: REPORT_TOOL, searches: 3,
    })
    // An empty answer is still an answer; no answer at all is not charged.
    return { value: input ? toFindings(input, searched, now) : null, costUsd }
  })
  return done === 'poor' ? 'poor' : { found: done.value, credits: done.credits }
}

/** Puts what was found on the competitor, newest first. */
export function keepFindings(c: Competitor, found: Finding[], print: string, now = new Date()): void {
  c.findings = [...found, ...c.findings].slice(0, MAX_FINDINGS)
  c.checkedAt = now.toISOString()
  if (print) c.print = print
}
