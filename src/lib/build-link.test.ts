import { describe, expect, it } from 'vitest'
import { ideaFromLink, MAX_IDEA } from './build-link'

describe('build links', () => {
  it('keeps what a person can read and nothing hidden', () => {
    expect(ideaFromLink('  A bakery\u202e order\u200b app\n')).toBe('A bakery order app')
    expect(ideaFromLink(['one', 'two'])).toBe('one')
    expect(ideaFromLink(undefined)).toBe('')
    expect(ideaFromLink('x'.repeat(5000))).toHaveLength(MAX_IDEA)
  })
})
