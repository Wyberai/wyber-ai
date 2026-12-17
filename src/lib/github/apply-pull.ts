// Deciding what a pull does to the project. Safe for the browser.

import type { PulledChange } from './pull'

export interface PlannedChange extends PulledChange {
  /** True when the project's copy is not what WyberAi last pushed, so taking GitHub's would lose something here. */
  conflict: boolean
}

const same = (a: string, b: string): boolean => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')

/** Changes that would make a difference, each marked if it clashes with the project's own copy. */
export function planPull(local: Record<string, string>, changes: PulledChange[]): PlannedChange[] {
  const planned: PlannedChange[] = []
  for (const c of changes) {
    const mine = Object.prototype.hasOwnProperty.call(local, c.path) ? local[c.path] : null
    if (c.content === null) {
      if (mine === null) continue
      planned.push({ ...c, conflict: c.baseContent === null || !same(mine, c.baseContent) })
    } else {
      if (mine !== null && same(mine, c.content)) continue
      const untouched = mine === null ? c.baseContent === null : c.baseContent !== null && same(mine, c.baseContent)
      planned.push({ ...c, conflict: !untouched })
    }
  }
  return planned
}

/** The project's files with the chosen changes in. The input is not modified. */
export function applyPull(local: Record<string, string>, chosen: PlannedChange[]): Record<string, string> {
  const next = { ...local }
  for (const c of chosen) {
    if (c.content === null) delete next[c.path]
    else next[c.path] = c.content
  }
  return next
}
