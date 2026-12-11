// Reviewing what an AI build changed: a line diff, the changes grouped into hunks, and keep / undo for a hunk or a whole file.
// Pure functions on text. Every apply step checks that the text it is about to change is what it expects, and says no otherwise,
// so an undo can never silently land in the wrong place or claim a result it did not produce.

export type LineOp = { t: 'eq' | 'add' | 'del'; text: string }

export interface Hunk {
  /** Stable while the base and current text stay as they are. */
  id: string
  /** 0-based line index where the removed lines start in the base text. */
  oldStart: number
  oldLines: string[]
  /** 0-based line index where the added lines start in the current text. */
  newStart: number
  newLines: string[]
}

export type FileStatus = 'added' | 'modified' | 'deleted'
export interface FileChange { path: string; status: FileStatus; additions: number; deletions: number }

const MAX_CELLS = 6_000_000

/** Line diff by longest common subsequence, after trimming the common start and end. Huge unrelated texts become one replace. */
export function diffLines(a: string[], b: string[]): LineOp[] {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length, endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const head = a.slice(0, start).map(text => ({ t: 'eq' as const, text }))
  const tail = a.slice(endA).map(text => ({ t: 'eq' as const, text }))
  const x = a.slice(start, endA), y = b.slice(start, endB)
  let mid: LineOp[]
  if (!x.length) mid = y.map(text => ({ t: 'add' as const, text }))
  else if (!y.length) mid = x.map(text => ({ t: 'del' as const, text }))
  else if (x.length * y.length > MAX_CELLS) mid = [...x.map(text => ({ t: 'del' as const, text })), ...y.map(text => ({ t: 'add' as const, text }))]
  else {
    const n = x.length, m = y.length
    const w = m + 1
    const L = new Uint32Array((n + 1) * w)
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1])
    mid = []
    let i = 0, j = 0
    while (i < n && j < m) {
      if (x[i] === y[j]) { mid.push({ t: 'eq', text: x[i] }); i++; j++ }
      else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) { mid.push({ t: 'del', text: x[i] }); i++ }
      else { mid.push({ t: 'add', text: y[j] }); j++ }
    }
    while (i < n) mid.push({ t: 'del', text: x[i++] })
    while (j < m) mid.push({ t: 'add', text: y[j++] })
  }
  return [...head, ...mid, ...tail]
}

const split = (s: string): string[] => s.split('\n')
const join = (l: string[]): string => l.join('\n')

function hashOf(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/** The separate changes between two texts. Neighbouring changed lines form one hunk. */
export function hunksBetween(base: string, current: string): Hunk[] {
  if (base === current) return []
  const ops = diffLines(split(base), split(current))
  const hunks: Hunk[] = []
  let oldIdx = 0, newIdx = 0
  let open: Hunk | null = null
  for (const op of ops) {
    if (op.t === 'eq') { open = null; oldIdx++; newIdx++; continue }
    if (!open) { open = { id: '', oldStart: oldIdx, oldLines: [], newStart: newIdx, newLines: [] }; hunks.push(open) }
    if (op.t === 'del') { open.oldLines.push(op.text); oldIdx++ } else { open.newLines.push(op.text); newIdx++ }
  }
  for (const h of hunks) h.id = `${h.oldStart}:${h.newStart}:${hashOf(h.oldLines.join('\n') + '\u0000' + h.newLines.join('\n'))}`
  return hunks
}

const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((l, i) => l === b[i])

export type Applied = { ok: true; text: string } | { ok: false; reason: string }

/** Keep a change: the base text takes on the hunk. Refuses if the base is no longer what the hunk was made from. */
export function keepHunk(base: string, hunk: Hunk): Applied {
  const lines = split(base)
  if (!same(lines.slice(hunk.oldStart, hunk.oldStart + hunk.oldLines.length), hunk.oldLines)) return { ok: false, reason: 'The original text around this change is no longer the same.' }
  lines.splice(hunk.oldStart, hunk.oldLines.length, ...hunk.newLines)
  return { ok: true, text: join(lines) }
}

/** Undo a change: the current text goes back to the hunk's original lines. Refuses if the lines there were edited since. */
export function undoHunk(current: string, hunk: Hunk): Applied {
  const lines = split(current)
  if (!same(lines.slice(hunk.newStart, hunk.newStart + hunk.newLines.length), hunk.newLines)) return { ok: false, reason: 'These lines were edited after the change, so they were left alone.' }
  lines.splice(hunk.newStart, hunk.newLines.length, ...hunk.oldLines)
  return { ok: true, text: join(lines) }
}

const count = (h: Hunk[], k: 'oldLines' | 'newLines'): number => h.reduce((n, x) => n + x[k].length, 0)

/** Every file that differs from the base: added, modified or deleted, with +/- line counts. Sorted by path. */
export function changedFiles(base: Record<string, string>, files: Record<string, { content?: string }>): FileChange[] {
  const out: FileChange[] = []
  const paths = new Set([...Object.keys(base), ...Object.keys(files)])
  for (const path of [...paths].sort()) {
    const before = base[path]
    const after = files[path]?.content
    if (before === after) continue
    if (before === undefined) { out.push({ path, status: 'added', additions: split(after ?? '').length, deletions: 0 }); continue }
    if (after === undefined) { out.push({ path, status: 'deleted', additions: 0, deletions: split(before).length }); continue }
    const h = hunksBetween(before, after)
    out.push({ path, status: 'modified', additions: count(h, 'newLines'), deletions: count(h, 'oldLines') })
  }
  return out
}

export function totals(changes: FileChange[]): { files: number; additions: number; deletions: number } {
  return { files: changes.length, additions: changes.reduce((n, c) => n + c.additions, 0), deletions: changes.reduce((n, c) => n + c.deletions, 0) }
}
