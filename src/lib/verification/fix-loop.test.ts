import { describe, expect, it } from 'vitest'
import { anotherRound } from './fix-loop'

describe('fix and check again', () => {
  const going = { left: 1, changed: true, stillBroken: 1, before: 2 }
  it('goes on only while it is helping', () => {
    expect(anotherRound(going)).toBe(true)
    expect(anotherRound({ ...going, left: 0 })).toBe(false)
    expect(anotherRound({ ...going, changed: false })).toBe(false)
    expect(anotherRound({ ...going, stillBroken: 0 })).toBe(false)
    expect(anotherRound({ ...going, stillBroken: 3 })).toBe(false)
  })
})
