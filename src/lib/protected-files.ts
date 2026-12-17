// "Never change these files" in project knowledge. The builder is told to follow it; this is how the editor checks that
// it did, and puts files back if the owner wants. Safe for the browser.

const HEADING = /^[ \t]*(?:[-*#]+[ \t]*)?never[ \t]+change[ \t]+(?:these[ \t]+|the[ \t]+)?files?[ \t]*:(.*)$/i

const looksLikePath = (s: string): boolean => !/\s/.test(s) && /[./]/.test(s)
const clean = (s: string): string => s.trim().replace(/^[`'"]+|[`'",;.]+$/g, '').replace(/^\.?\//, '')

/** The paths listed after the line, or as indented bullets under it. */
export function protectedPatterns(knowledge: string): string[] {
  const lines = String(knowledge ?? '').split(/\r?\n/)
  const found: string[] = []
  lines.forEach((line, i) => {
    const match = HEADING.exec(line)
    if (!match) return
    const inline = match[1].split(/[,\s]+/)
    const bullets: string[] = []
    const indent = line.length - line.trimStart().length
    for (const next of lines.slice(i + 1)) {
      const bullet = /^([ \t]*)[-*][ \t]+(\S+)[ \t]*$/.exec(next)
      if (!bullet || bullet[1].length <= indent) break
      bullets.push(bullet[2])
    }
    found.push(...[...inline, ...bullets].map(clean).filter(looksLikePath))
  })
  return [...new Set(found)]
}

/** A full path, a folder ending in "/", a bare file name (anywhere in the project), or a pattern using "*". */
export function isProtected(path: string, patterns: string[]): boolean {
  return patterns.some(p => {
    if (p.includes('*')) return new RegExp(`^${p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(path)
    if (p.endsWith('/')) return path.startsWith(p)
    return path === p || (!p.includes('/') && path.endsWith(`/${p}`))
  })
}

export function protectedContents(files: Record<string, { content: string }>, patterns: string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(files).filter(([p]) => isProtected(p, patterns)).map(([p, f]) => [p, f.content]))
}

/** Protected files that are no longer as they were: changed or deleted. */
export function changedSince(before: Record<string, string>, files: Record<string, { content: string }>): string[] {
  return Object.keys(before).filter(p => !files[p] || files[p].content !== before[p]).sort()
}

const LOCK_HEADING = 'Never change these files:'

/** Knowledge text with `path` added to the "Never change these files" list (made if missing). Already listed: unchanged. */
export function lockPath(knowledge: string, path: string): string {
  const text = String(knowledge ?? '')
  if (isProtected(path, protectedPatterns(text))) return text
  const lines = text.split(/\r?\n/)
  const at = lines.findIndex(l => HEADING.test(l))
  if (at === -1) return (text.trimEnd() ? text.trimEnd() + '\n\n' : '') + `${LOCK_HEADING}\n  - ${path}\n`
  let end = at + 1
  while (end < lines.length && /^[ \t]*[-*][ \t]+\S+[ \t]*$/.test(lines[end])) end++
  lines.splice(end, 0, `  - ${path}`)
  return lines.join('\n')
}

/** Knowledge text with exactly `path` removed from the list (bullet or inline). Other paths stay. */
export function unlockPath(knowledge: string, path: string): string {
  const lines = String(knowledge ?? '').split(/\r?\n/)
  const out: string[] = []
  for (const line of lines) {
    const bullet = /^([ \t]*[-*][ \t]+)(\S+)[ \t]*$/.exec(line)
    if (bullet && clean(bullet[2]) === path) continue
    out.push(line)
  }
  return out.join('\n')
}
