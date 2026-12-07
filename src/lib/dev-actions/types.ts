export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info'

export interface Finding {
  id: string
  severity: Severity
  title: string
  /** What was seen, in plain words. */
  detail: string
  /** What to do about it. */
  fix?: string
  where?: string
}

export type FileVal = { content?: string; language?: string } | string
export type ProjectFiles = Record<string, FileVal>

export const fileText = (v: FileVal | undefined): string => (v == null ? '' : typeof v === 'string' ? v : (v.content ?? ''))

export interface ActionContext {
  name: string
  files: ProjectFiles
  /** The address this project is published at, from our own records. Never taken from the request. */
  publishedUrl: string | null
  /** The last saved version of the project, when there is one. Only the release notes action reads it. */
  previousFiles?: ProjectFiles | null
  /** The built page as published. Only the real-browser run reads it. */
  publishedHtml?: string | null
}

export interface ActionResult {
  actionId: string
  title: string
  /** One or two sentences that say what was found. */
  summary: string
  /** 0 to 100 when the action produces a score, otherwise null. */
  score: number | null
  findings: Finding[]
  /** What was checked and found fine. */
  passed: string[]
  /** What this action did not look at. Always shown, so a clean result is never read as a certificate. */
  notChecked: string[]
  /** Files to add to the project (path to content). Only set by actions that write something. */
  files?: Record<string, string>
  /** The whole report as Markdown, saved to the project when the person asks. */
  markdown: string
  /** Something only the editor can do, such as saving a restore point. */
  clientAction?: 'checkpoint'
}

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info']
export const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 30, high: 15, medium: 7, low: 3, info: 0 }

/** 100 minus a weight for each finding, never below 0. */
export function scoreFrom(findings: Finding[]): number {
  return Math.max(0, 100 - findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0))
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
}

export function toMarkdown(title: string, summary: string, score: number | null, findings: Finding[], passed: string[], notChecked: string[], extra = ''): string {
  const lines: string[] = [`# ${title}`, '', summary, '']
  if (score !== null) lines.push(`Score: ${score}/100`, '')
  if (findings.length) {
    lines.push('## Findings', '')
    for (const f of sortFindings(findings)) {
      lines.push(`- **${f.severity.toUpperCase()}: ${f.title}**${f.where ? ` (${f.where})` : ''}. ${f.detail}${f.fix ? ` Fix: ${f.fix}` : ''}`)
    }
    lines.push('')
  }
  if (passed.length) lines.push('## Checked and fine', '', ...passed.map(p => `- ${p}`), '')
  if (extra) lines.push(extra, '')
  lines.push('## Not checked', '', ...notChecked.map(n => `- ${n}`), '')
  return lines.join('\n')
}

export function finish(actionId: string, title: string, summary: string, findings: Finding[], passed: string[], notChecked: string[], opts: { score?: boolean; extra?: string; files?: Record<string, string> } = {}): ActionResult {
  const score = opts.score === false ? null : scoreFrom(findings)
  return { actionId, title, summary, score, findings: sortFindings(findings), passed, notChecked, files: opts.files, markdown: toMarkdown(title, summary, score, findings, passed, notChecked, opts.extra) }
}
