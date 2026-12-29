import { describe, expect, it } from 'vitest'
import { MAX_SAVED, readSaved, withSaved } from './saved-requests'

describe('saved requests', () => {
  it('keeps the newest first, once each, up to a limit', () => {
    let list = withSaved(withSaved(withSaved([], 'a'), 'b'), ' a ')
    expect(list).toEqual(['a', 'b'])
    for (let i = 0; i < 30; i++) list = withSaved(list, `r${i}`)
    expect(list).toHaveLength(MAX_SAVED)
    expect(withSaved(list, '   ')).toBe(list)
  })

  it('survives a broken store', () => {
    expect(readSaved('not json')).toEqual([])
    expect(readSaved('{"a":1}')).toEqual([])
    expect(readSaved('["x", 3, ""]')).toEqual(['x'])
  })
})
