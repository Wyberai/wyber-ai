// Brings the changes made in a copy back into the original. A file changed on one side only is taken from that side; a file
// changed on both is merged line by line, and where both touched the same lines the person chooses. Nothing is guessed.
export type Files = Record<string, string>

const MAX_LINES = 4000

/** For each line of `base` that survives in `other`, the line it survives as (longest common subsequence). */
function kept(base: string[], other: string[]): Map<number, number> {
  const n = base.length, m = other.length
  const len = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i][j] = base[i] === other[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1])
  const map = new Map<number, number>()
  for (let i = 0, j = 0; i < n && j < m;) {
    if (base[i] === other[j]) { map.set(i, j); i++; j++ }
    else if (len[i + 1][j] >= len[i][j + 1]) i++
    else j++
  }
  return map
}

/** The merged text, or null when both sides changed the same lines and no side is preferred for those lines. */
export function mergeText(base: string, mine: string, theirs: string, prefer?: 'mine' | 'theirs'): string | null {
  if (mine === theirs || theirs === base) return mine
  if (mine === base) return theirs
  const b = base.split('\n'), x = mine.split('\n'), y = theirs.split('\n')
  if (Math.max(b.length, x.length, y.length) > MAX_LINES) return null
  const inMine = kept(b, x), inTheirs = kept(b, y)
  const out: string[] = []
  let i = 0, j = 0, k = 0
  // Walk from one line all three still share to the next, and settle what lies between.
  for (let at = 0; at <= b.length; at++) {
    const end = at === b.length
    const mx = end ? x.length : inMine.get(at), ty = end ? y.length : inTheirs.get(at)
    if (mx === undefined || ty === undefined) continue
    const was = b.slice(i, at).join('\n'), me = x.slice(j, mx), them = y.slice(k, ty)
    const meText = me.join('\n'), themText = them.join('\n')
    const meSame = meText === was && me.length === at - i, themSame = themText === was && them.length === at - i
    if (meSame) out.push(...them)
    else if (themSame || (meText === themText && me.length === them.length)) out.push(...me)
    else if (prefer) out.push(...(prefer === 'mine' ? me : them))
    else return null
    if (!end) out.push(b[at])
    i = at + 1; j = mx + 1; k = ty + 1
  }
  return out.join('\n')
}

export interface Merge { files: Files; changed: string[]; conflicts: string[] }

/**
 * `base` is the copy as it was made, `original` is the original now, `copy` is the copy now.
 * `takeCopy` lists the clashing files where the person chose the copy's version. The choice covers only the lines both
 * sides changed; everything else either side changed in that file is kept.
 */
export function mergeProjects(base: Files, original: Files, copy: Files, takeCopy: ReadonlySet<string> = new Set()): Merge {
  const files: Files = { ...original }
  const changed: string[] = [], conflicts: string[] = []
  for (const path of new Set([...Object.keys(base), ...Object.keys(copy)])) {
    const was = base[path], now = copy[path], here = original[path]
    if (now === was || now === here) continue
    let next: string | undefined = now
    if (here !== was) {
      const merged = was !== undefined && here !== undefined && now !== undefined ? mergeText(was, here, now) : null
      if (merged !== null) next = merged
      else {
        conflicts.push(path)
        const chosen = takeCopy.has(path)
        const lines = was !== undefined && here !== undefined && now !== undefined ? mergeText(was, here, now, chosen ? 'theirs' : 'mine') : null
        // A file removed or added on one side, or too large to compare, can only be taken whole.
        if (lines !== null) next = lines
        else if (!chosen) continue
      }
    }
    if (next === undefined) delete files[path]; else files[path] = next
    if (files[path] !== here) changed.push(path)
  }
  return { files, changed, conflicts }
}
