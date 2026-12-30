import { describe, expect, it } from 'vitest'
import { missingKept, readKept } from './must-keep'

describe('words that must stay', () => {
  it('finds them across line breaks and ignores case', () => {
    const files = { 'src/App.tsx': { content: '<p>Call us on\n   98765 43210, Free Delivery</p>' } }
    expect(missingKept(files, ['Call us on 98765 43210', 'free delivery'])).toEqual([])
    expect(missingKept(files, ['₹499 a month'])).toEqual(['₹499 a month'])
  })
  it('reads only a list of words', () => {
    expect(readKept('not json')).toEqual([])
    expect(readKept('["a", 3, " "]')).toEqual(['a'])
  })
})
