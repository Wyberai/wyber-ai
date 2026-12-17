import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { lineDiff, MAX_ROWS } from './line-diff'

const shown = (before: string, after: string, context?: number) => lineDiff(before, after, context).rows.map(r => (r.kind === 'gap' ? `…${r.count}` : `${{ same: ' ', added: '+', removed: '-' }[r.kind]}${r.text}`))

describe('line differences', () => {
  it('shows a changed line as removed then added, with its neighbours', () => {
    expect(shown('a\nb\nc', 'a\nB\nc')).toEqual([' a', '-b', '+B', ' c'])
  })
  it('keeps lines that did not move when one is inserted', () => {
    expect(shown('a\nc', 'a\nb\nc')).toEqual([' a', '+b', ' c'])
  })
  it('handles a new file and a deleted file', () => {
    expect(shown('', 'x\ny')).toEqual(['+x', '+y'])
    expect(shown('x\ny', '')).toEqual(['-x', '-y'])
  })
  it('finds nothing between equal text, whatever the line endings', () => {
    expect(lineDiff('a\r\nb\r\n', 'a\nb')).toEqual({ rows: [], added: 0, removed: 0, cut: false })
  })
  it('folds long unchanged stretches', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `l${i}`)
    const changed = lines.map(l => (l === 'l15' ? 'new' : l))
    expect(shown(lines.join('\n'), changed.join('\n'), 1)).toEqual(['…14', ' l14', '-l15', '+new', ' l16', '…13'])
  })
  it('rebuilds both versions exactly from the rows', () => {
    const before = 'one\ntwo\nthree\nfour\nfive'
    const after = 'zero\none\nthree\nFOUR\nfive\nsix'
    const { rows } = lineDiff(before, after, 100)
    const side = (drop: string) => rows.flatMap(r => (r.kind === 'gap' || r.kind === drop ? [] : [r.text])).join('\n')
    expect(side('added')).toBe(before)
    expect(side('removed')).toBe(after)
  })
  it('stays quick and bounded on very large files', () => {
    const a = Array.from({ length: 6000 }, (_, i) => `a${i}`).join('\n')
    const b = Array.from({ length: 6000 }, (_, i) => `b${i}`).join('\n')
    const diff = lineDiff(a, b)
    expect([diff.added, diff.removed, diff.rows.length, diff.cut]).toEqual([6000, 6000, MAX_ROWS, true])
  })
  it('is offered for each file in a pull', () => {
    expect(fs.readFileSync('src/components/github/GitHubPull.tsx', 'utf8')).toContain('<FileDiff mine=')
  })
})
