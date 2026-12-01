import { describe, it, expect } from 'vitest'
import { unsavedPaths, forSaving, savedPaths } from './hand-edits'

const file = (path: string, content: string, isDirty?: boolean) => ({ path, content, language: 'typescript', isDirty })

describe('saving hand edits', () => {
  const files = { 'a.ts': file('a.ts', '1', true), 'b.ts': file('b.ts', '2') }
  it('knows which files are unsaved', () => {
    expect(unsavedPaths(files)).toEqual(['a.ts'])
  })
  it('stores every file, without the unsaved mark', () => {
    expect(forSaving(files)).toEqual({ 'a.ts': { path: 'a.ts', content: '1', language: 'typescript' }, 'b.ts': { path: 'b.ts', content: '2', language: 'typescript' } })
  })
  it('keeps the mark on a file typed in again during the save, or gone since', () => {
    const sent = forSaving(files)
    expect(savedPaths(sent, files, ['a.ts'])).toEqual(['a.ts'])
    expect(savedPaths(sent, { 'a.ts': file('a.ts', '1 more', true) }, ['a.ts'])).toEqual([])
    expect(savedPaths(sent, {}, ['a.ts'])).toEqual([])
  })
})
