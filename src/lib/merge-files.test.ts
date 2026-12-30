import { describe, expect, it } from 'vitest'
import { mergeProjects, mergeText } from './merge-files'

const base = 'a\nb\nc\nd\ne'

describe('merging a side copy', () => {
  it('takes both changes when they are in different places', () => {
    expect(mergeText(base, 'A\nb\nc\nd\ne', 'a\nb\nc\nd\nE\nf')).toBe('A\nb\nc\nd\nE\nf')
    expect(mergeText(base, 'a\nc\nd\ne', 'a\nb\nc\nd\nx\ne')).toBe('a\nc\nd\nx\ne')
  })

  it('will not choose between two changes to the same line, or two additions at one place', () => {
    expect(mergeText(base, 'a\nMINE\nc\nd\ne', 'a\nTHEIRS\nc\nd\ne')).toBeNull()
    expect(mergeText('a\nb', 'a\nx\nb', 'a\ny\nb')).toBeNull()
    expect(mergeText(base, 'a\nsame\nc\nd\ne', 'a\nsame\nc\nd\ne')).toBe('a\nsame\nc\nd\ne')
  })

  it('keeps what only the original changed and applies what only the copy changed', () => {
    const m = mergeProjects({ x: '1', y: '1', gone: '1' }, { x: '2', y: '1', gone: '1', mine: 'new' }, { x: '1', y: '3', added: 'z' })
    expect(m.files).toEqual({ x: '2', y: '3', mine: 'new', added: 'z' })
    expect(m.changed.sort()).toEqual(['added', 'gone', 'y'])
    expect(m.conflicts).toEqual([])
  })

  it('leaves a clashing file alone unless the person picks the copy', () => {
    const args = [{ x: '1' }, { x: '2' }, { x: '3' }] as const
    expect(mergeProjects(...args)).toMatchObject({ files: { x: '2' }, conflicts: ['x'], changed: [] })
    expect(mergeProjects(...args, new Set(['x']))).toMatchObject({ files: { x: '3' }, changed: ['x'] })
  })

  it('applies the choice to the clashing lines only, keeping the other edits of both sides', () => {
    const args = [{ x: base }, { x: 'a\nHERE\nc\nd\nE' }, { x: 'a\nCOPY\nc\nD\ne' }] as const
    expect(mergeText(base, 'a\nHERE\nc\nd\nE', 'A\nCOPY\nc\nd\ne')).toBeNull()
    expect(mergeProjects(...args).files.x).toBe(mergeText(base, args[1].x, args[2].x, 'mine'))
    const wide = [{ x: 'a\nb\nc\nd\ne\nf\ng' }, { x: 'a\nHERE\nc\nd\ne\nF\ng' }, { x: 'a\nCOPY\nc\nD\ne\nf\ng' }] as const
    expect(mergeProjects(...wide).files.x).toBe('a\nHERE\nc\nD\ne\nF\ng')
    expect(mergeProjects(...wide, new Set(['x'])).files.x).toBe('a\nCOPY\nc\nD\ne\nF\ng')
  })

  it('does not delete a file the original has since changed without asking', () => {
    expect(mergeProjects({ x: '1' }, { x: '2' }, {})).toMatchObject({ files: { x: '2' }, conflicts: ['x'] })
  })
})
