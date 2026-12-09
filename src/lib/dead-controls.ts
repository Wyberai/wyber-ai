// Links and buttons that visibly do nothing when used. Only patterns that cannot be working are reported: a link to "#"
// or to nothing with no click handler, and a click handler with an empty body. A passing result does not prove the other
// controls work; only using the app can show that.

type FileVal = { content?: string; language?: string } | string

export interface DeadControl {
  file: string
  line: number
  what: 'link that goes nowhere' | 'click that does nothing'
}

const SCREEN_FILE = /\.(tsx|jsx|html)$/

const lineOf = (code: string, index: number): number => code.slice(0, index).split('\n').length

/** Comments are blanked, keeping line numbers, so that commented-out markup is not reported. */
const withoutComments = (code: string): string =>
  code.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^[ \t]*\/\/[^\n]*/gm, m => m.replace(/[^\n]/g, ' '))

export function findDeadControls(files: Record<string, FileVal>): DeadControl[] {
  const found: DeadControl[] = []
  for (const [file, value] of Object.entries(files)) {
    if (!SCREEN_FILE.test(file)) continue
    const code = withoutComments(typeof value === 'string' ? value : (value?.content ?? ''))
    // The opening <a ...> tag. "=>" inside a handler must not end it.
    for (const m of code.matchAll(/<a\b(?:=>|[^>])*>/g)) {
      if (/\bhref\s*=\s*(?:"#?"|'#?'|\{\s*(?:"#?"|'#?')\s*\})/.test(m[0]) && !/\bon[A-Z]?[Cc]lick\s*=|\{\s*\.\.\./.test(m[0])) {
        found.push({ file, line: lineOf(code, m.index!), what: 'link that goes nowhere' })
      }
    }
    for (const m of code.matchAll(/\bon(?:Click|Press|Submit)\s*=\s*\{\s*\(\s*\)\s*=>\s*\{\s*\}\s*\}/g)) {
      found.push({ file, line: lineOf(code, m.index!), what: 'click that does nothing' })
    }
  }
  return found
}
