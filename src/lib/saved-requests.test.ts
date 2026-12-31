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

import { repeatedRequest } from './saved-requests'

describe('a request asked again and again', () => {
  const ask = 'make the prices bigger and bold'
  it('is offered the third time', () => {
    expect(repeatedRequest([ask, 'add a map', ask], [])).toBeNull()
    expect(repeatedRequest([ask, 'Make the prices bigger and bold please', ask], [])).toBe(ask)
  })
  it('is not offered once saved, or when it is a short reply', () => {
    expect(repeatedRequest([ask, ask, ask], [ask])).toBeNull()
    expect(repeatedRequest(['yes do it', 'yes do it', 'yes do it'], [])).toBeNull()
  })
})
