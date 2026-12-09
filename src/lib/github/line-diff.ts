// What would change in one file, line by line, so a person can read it before bringing it in. Safe for the browser.

export type DiffRow =
  | { kind: 'same' | 'added' | 'removed'; text: string }
  /** Unchanged lines folded away. */
  | { kind: 'gap'; count: number }

/** Past this many changed-region lines on both sides, a line-by-line match costs too much memory. */
const MAX_CELLS = 4_000_000
export const MAX_ROWS = 600

const split = (text: string): string[] => (text === '' ? [] : text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'))

function middle(a: string[], b: string[]): DiffRow[] {
  const removed = (): DiffRow[] => a.map(text => ({ kind: 'removed', text }))
  const added = (): DiffRow[] => b.map(text => ({ kind: 'added', text }))
  if (!a.length || !b.length || a.length * b.length > MAX_CELLS) return [...removed(), ...added()]
  // Longest common run of lines, counted from the end so the result can be read off from the start.
  const width = b.length + 1
  const table = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
    }
  }
  const rows: DiffRow[] = []
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { rows.push({ kind: 'same', text: a[i] }); i++; j++ }
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) rows.push({ kind: 'removed', text: a[i++] })
    else rows.push({ kind: 'added', text: b[j++] })
  }
  while (i < a.length) rows.push({ kind: 'removed', text: a[i++] })
  while (j < b.length) rows.push({ kind: 'added', text: b[j++] })
  return rows
}

/** From `before` to `after`, with long unchanged stretches folded to `context` lines on each side of a change. */
export function lineDiff(before: string, after: string, context = 3): { rows: DiffRow[]; added: number; removed: number; cut: boolean } {
  const a = split(before)
  const b = split(after)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const same = (text: string): DiffRow => ({ kind: 'same', text })
  const all = [...a.slice(0, start).map(same), ...middle(a.slice(start, a.length - end), b.slice(start, b.length - end)), ...a.slice(a.length - end).map(same)]

  const keep = new Array<boolean>(all.length).fill(false)
  all.forEach((row, i) => {
    if (row.kind !== 'same') for (let k = Math.max(0, i - context); k <= Math.min(all.length - 1, i + context); k++) keep[k] = true
  })
  const rows: DiffRow[] = []
  let hidden = 0
  all.forEach((row, i) => {
    if (!keep[i]) { hidden++; return }
    if (hidden) { rows.push({ kind: 'gap', count: hidden }); hidden = 0 }
    rows.push(row)
  })
  if (hidden && rows.length) rows.push({ kind: 'gap', count: hidden })
  return {
    rows: rows.slice(0, MAX_ROWS),
    added: all.filter(r => r.kind === 'added').length,
    removed: all.filter(r => r.kind === 'removed').length,
    cut: rows.length > MAX_ROWS,
  }
}
