// Checks made by reading an app's code: unfinished or filler content, controls that do nothing, and common security
// mistakes. Each finding names the file and line so it can be checked. Reading code finds only what these patterns
// cover: it does not run the app, and finding nothing does not show the app works or is safe. Safe for the browser.

export type CheckKind = 'filler' | 'unfinished' | 'security'

export interface Finding {
  id: string
  kind: CheckKind
  problem: string
  file: string
  line: number
}

interface Rule {
  id: string
  kind: CheckKind
  problem: string
  pattern: RegExp
  /** Which files it applies to. */
  files?: RegExp
  /** Not a finding when the line also matches this. */
  unless?: RegExp
}

const SCREEN = /\.(tsx|jsx|html)$/
const CODE = /\.(tsx?|jsx?|mjs|cjs|html)$/
const SERVER = /(^|\/)(api|supabase\/functions|server)\//

export const RULES: Rule[] = [
  // ── Filler that reads as unfinished or machine-written ──
  { id: 'lorem', kind: 'filler', problem: 'Placeholder Latin text', pattern: /\blorem ipsum\b/i, files: SCREEN },
  { id: 'placeholder-person', kind: 'filler', problem: 'A made-up placeholder person or company', pattern: /\b(john doe|jane doe|john smith|acme (?:inc|corp)|your company name|your name here)\b/i, files: SCREEN, unless: /placeholder=/i },
  { id: 'placeholder-contact', kind: 'filler', problem: 'A placeholder phone number or address', pattern: /(\(?555\)?[-\s]\d{3}[-\s]?\d{4}|\b123 main (?:st|street)\b|[\w.]+@example\.(?:com|org))/i, files: SCREEN, unless: /placeholder=|\|\|\s*['"`][^'"`]*@example\./i },
  { id: 'stock-phrase', kind: 'filler', problem: 'A stock marketing phrase that says nothing', pattern: /\b(unlock your (?:full )?potential|take your \w+ to the next level|revolutioni[sz]e (?:the way )?you|seamless(?:ly)? (?:experience|integration)|in today'?s fast[- ]paced world|elevate your \w+|game[- ]changer)\b/i, files: SCREEN },
  { id: 'coming-soon', kind: 'unfinished', problem: 'Says something is coming soon', pattern: /\b(coming soon|under construction|to be implemented|not yet implemented)\b/i, files: SCREEN },
  // ── Controls that do nothing ──
  { id: 'empty-click', kind: 'unfinished', problem: 'A button or control that does nothing when pressed', pattern: /on(?:Click|Press|Submit)=\{\s*(?:\(\s*\w*\s*\)\s*=>\s*(?:\{\s*\}|undefined|null))\s*\}/, files: CODE },
  { id: 'dead-link', kind: 'unfinished', problem: 'A link that goes nowhere', pattern: /<a\s[^>]*href=(?:"#"|'#'|"javascript:[^"]*")(?![^>]*onClick)/, files: SCREEN },
  { id: 'alert-stub', kind: 'unfinished', problem: 'A pop-up message standing in for a feature', pattern: /\balert\(\s*['"`][^'"`]*(?:coming soon|not (?:yet )?(?:available|implemented)|demo only)/i, files: CODE },
  // ── Security ──
  { id: 'raw-html', kind: 'security', problem: 'Puts raw HTML on the page; if it can hold visitor text, scripts can be injected', pattern: /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|document\.write\(/, files: CODE, unless: /DOMPurify|sanitize|JSON\.stringify/i },
  { id: 'eval', kind: 'security', problem: 'Runs text as code', pattern: /\beval\(|\bnew Function\(/, files: CODE },
  { id: 'service-key', kind: 'security', problem: 'Uses the database’s all-access key outside server code', pattern: /service[_-]?role/i, files: CODE },
  { id: 'password-stored', kind: 'security', problem: 'Saves a password in the browser or phone', pattern: /(?:localStorage|sessionStorage|AsyncStorage)\.setItem\(\s*['"`][^'"`]*passw/i, files: CODE },
  { id: 'browser-admin', kind: 'security', problem: 'Decides who is an administrator from something the visitor can change', pattern: /(?:localStorage|sessionStorage)\.getItem\(\s*['"`][^'"`]*(?:admin|role)[^'"`]*['"`]\s*\)/i, files: CODE },
  { id: 'open-cors', kind: 'security', problem: 'Server code accepts requests from any website', pattern: /Access-Control-Allow-Origin['"]?\s*[,:]\s*['"]\*['"]/i },
  { id: 'sql-glue', kind: 'security', problem: 'Builds a database query by joining text, which allows injected commands', pattern: /(?:query|execute|sql)\s*\(\s*`\s*(?:select|insert|update|delete)\b[^`]*\$\{/i, files: CODE },
  { id: 'plain-http', kind: 'security', problem: 'Sends or loads over an unprotected http address', pattern: /(?:fetch\(|src=|action=)\s*[`'"{]*http:\/\/(?!localhost|127\.0\.0\.1|www\.w3\.org)/i, files: CODE },
]

const text = (v: { content?: string } | string): string => (typeof v === 'string' ? v : (v?.content ?? ''))
/** Files WyberAi adds to every app, and files that are not the app itself. */
const SKIP = /(^|\/)(wyber-[\w-]+\.(tsx?|jsx?)|WyberErrorBoundary\.jsx)$|^docs\/|node_modules\/|\.(test|spec)\.(tsx?|jsx?)$|^src\/(lib\/(connectors|hooks|lib)\/|components\/(ConnectModal|ConnectorCard|DataTable|SourceBadge)\.tsx$)/
const MAX_PER_RULE = 8

export function checkApp(files: Record<string, { content?: string } | string>): Finding[] {
  const findings: Finding[] = []
  const counts = new Map<string, number>()
  const add = (finding: Finding) => {
    const seen = counts.get(finding.id) ?? 0
    if (seen < MAX_PER_RULE) findings.push(finding)
    counts.set(finding.id, seen + 1)
  }
  for (const path of Object.keys(files).sort()) {
    if (SKIP.test(path)) continue
    // The injected preview and crash-guard scripts in index.html are WyberAi's own.
    const lines = text(files[path]).split('\n').map(l => (l.includes('wyber-') && l.includes('<script') ? '' : l))
    for (const rule of RULES) {
      if (rule.files && !rule.files.test(path)) continue
      if (rule.id === 'service-key' && SERVER.test(path)) continue
      if (rule.id === 'open-cors' && !SERVER.test(path)) continue
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return
        if (rule.pattern.test(line) && !rule.unless?.test(line)) add({ id: rule.id, kind: rule.kind, problem: rule.problem, file: path, line: i + 1 })
      })
    }
  }
  // Links that open a new tab without cutting the link back to this page.
  for (const path of Object.keys(files).sort()) {
    if (SKIP.test(path) || !SCREEN.test(path)) continue
    const source = text(files[path])
    for (const m of source.matchAll(/<a\s[^>]*target=["']_blank["'][^>]*>/g)) {
      if (!/rel=["'{][^>]*no(?:opener|referrer)/.test(m[0])) add({ id: 'new-tab', kind: 'security', problem: 'Opens a new tab that can change this page', file: path, line: source.slice(0, m.index).split('\n').length })
    }
  }
  return findings
}

export const CHECKS_NOTE = 'These checks read the code for known patterns. They do not run the app, and they cannot show that it works or is secure. Access rules, other people’s records, request forgery and abuse limits need testing.'

export function findingsList(findings: Finding[], kind: CheckKind): string {
  const rows = findings.filter(f => f.kind === kind)
  return rows.length ? rows.map(f => `- ${f.problem}: \`${f.file}\` line ${f.line}`).join('\n') : 'None of the known patterns were found.'
}
