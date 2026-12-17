// "Only add a new package if I ask for it" and "Approved packages: …" in project knowledge. The builder is told to follow
// them; this is how the editor checks that it did. Safe for the browser.

type Files = Record<string, { content: string } | undefined>

const ASK_FIRST = /^[ \t]*(?:[-*][ \t]+)?only add (?:a )?new packages? if i ask(?: for (?:it|them))?\.?[ \t]*$/im
const APPROVED = /^[ \t]*(?:[-*#]+[ \t]*)?approved packages?[ \t]*:(.*)$/i
const PACKAGE_NAME = /^(@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/
// Parts of React itself, and what every WyberAi web app already runs on.
const ALWAYS = new Set(['react', 'react-dom'])

/** The names listed after "Approved packages:", or as indented bullets under it. */
export function approvedPackages(knowledge: string): string[] {
  const lines = String(knowledge ?? '').split(/\r?\n/)
  const found: string[] = []
  lines.forEach((line, i) => {
    const m = APPROVED.exec(line)
    if (!m) return
    const indent = line.length - line.trimStart().length
    const bullets: string[] = []
    for (const next of lines.slice(i + 1)) {
      const bullet = /^([ \t]*)[-*][ \t]+(\S+)[ \t]*$/.exec(next)
      if (!bullet || bullet[1].length <= indent) break
      bullets.push(bullet[2])
    }
    found.push(...[...m[1].split(/[,\s]+/), ...bullets].map(s => s.replace(/^[`'"]+|[`'",;.]+$/g, '').toLowerCase()).filter(s => PACKAGE_NAME.test(s)))
  })
  return [...new Set(found)]
}

export const hasPackageRule = (knowledge: string): boolean => ASK_FIRST.test(knowledge ?? '') || approvedPackages(knowledge).length > 0

/** "lodash/debounce" → "lodash"; "@scope/name/part" → "@scope/name". Empty for the project's own files. */
function packageOf(spec: string): string {
  if (/^[./]|^@\/|^~|^node:|^https?:|^virtual:/.test(spec)) return ''
  const parts = spec.split('/')
  const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
  return PACKAGE_NAME.test(name) ? name : ''
}

/** Packages listed in package.json or imported by the code (a build can import one without listing it). */
export function usedPackages(files: Files): string[] {
  const found = new Set<string>()
  try {
    const pkg = JSON.parse(files['package.json']?.content || '{}')
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) found.add(name)
  } catch { /* an unreadable list adds nothing; the imports below still count */ }
  for (const [path, file] of Object.entries(files)) {
    if (!/^src\/.*\.(tsx?|jsx?)$/.test(path) || !file) continue
    for (const m of file.content.matchAll(/(?:^\s*(?:import|export)\b[^'"\n]*?(?:from\s*)?|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*}\s*from\s*)['"]([^'"\n]+)['"]/gm)) {
      const name = packageOf(m[1])
      if (name) found.add(name)
    }
  }
  return [...found].sort()
}

/**
 * Packages this build brought in against the owner's rules. A package named in the request counts as asked for, and
 * anything on the approved list is allowed. With neither rule written, nothing is reported.
 */
export function unapprovedPackages(before: string[], files: Files, knowledge: string, request: string): string[] {
  if (!hasPackageRule(knowledge)) return []
  const approved = new Set(approvedPackages(knowledge))
  const had = new Set(before)
  const words = ` ${request.toLowerCase().replace(/[^a-z0-9@/._-]+/g, ' ').replace(/\.+(?=\s|$)/g, '')} `
  return usedPackages(files).filter(name => !had.has(name) && !approved.has(name) && !ALWAYS.has(name) && !words.includes(` ${name} `))
}
