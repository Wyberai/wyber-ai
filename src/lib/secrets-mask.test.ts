import { describe, it, expect } from 'vitest'
import { mask } from './secrets-crypto'

describe('secret previews never reveal most of a secret', () => {
  it('a short value shows nothing', () => {
    for (const v of ['a', 'abcdefgh', 'abcdefghi', 'abcdefghijk']) expect(mask(v)).toBe('••••••••')
  })
  it('a medium value shows only its last four characters', () => {
    expect(mask('abcdefghijkl')).toBe('••••••••ijkl')
    expect(mask('a'.repeat(23))).toBe('••••••••aaaa')
  })
  it('a long value such as an API key shows its start and end', () => {
    const key = 'sk-test-' + 'x'.repeat(24) + '4f2a'
    expect(mask(key)).toBe('sk-...4f2a')
  })
  it('never shows more than 7 characters, and never more than a third of a value', () => {
    for (let n = 1; n < 80; n++) {
      const shown = mask('q'.repeat(n)).replace(/[•.]/g, '').length
      expect(shown).toBeLessThanOrEqual(7)
      expect(shown * 3).toBeLessThanOrEqual(n)
    }
  })
})
