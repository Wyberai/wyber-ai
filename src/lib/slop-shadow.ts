// Log-only slop check on websites as they are published. It reads the same rendered page the AI-search snapshot is made from, runs the
// deterministic slop scanner (the one behind the public tool), and writes ONE line to the server log. It changes nothing for the person:
// it runs after the response, never throws, and keeps no copy of the page. Its only purpose is to show, from real sites, how often each
// sign of slop appears, before any build is ever held to the rule.
//   SLOP_SHADOW=on  (server setting, default off)
// Read the lines in the Vercel logs by searching for "[slop-shadow]".

import { gradeSlop } from './slop-scan'

export const slopShadowOn = (raw: string | undefined = process.env.SLOP_SHADOW): boolean => raw === 'on'

export interface SlopShadowLine {
  projectId: string
  projectType: string
  score: number
  /** False when the page had too little readable text to judge (the score is then 0 and means nothing). */
  scored: boolean
  verdict: string
  /** Only checks that did not pass, with the first thing each found (a short quote), so a reader can check it by eye. */
  issues: Array<{ id: string; status: 'warn' | 'fail'; found: string[] }>
}

export function slopShadowLine(projectId: string, projectType: string, html: string, url: string): SlopShadowLine {
  const report = gradeSlop({ url, html })
  return {
    projectId, projectType, score: report.score, scored: report.checks.length > 0, verdict: report.verdict,
    issues: report.checks.filter(c => c.status !== 'pass').map(c => ({ id: c.id, status: c.status as 'warn' | 'fail', found: (c.found ?? []).slice(0, 3).map(f => f.slice(0, 80)) })),
  }
}

/** Never throws, and does nothing unless switched on. */
export function logSlopShadow(projectId: string, projectType: string, html: string, url: string, log: (line: string) => void = line => console.log(line)): void {
  if (!slopShadowOn()) return
  try { log(`[slop-shadow] ${JSON.stringify(slopShadowLine(projectId, projectType, html, url))}`) } catch { /* a log line must never matter */ }
}
