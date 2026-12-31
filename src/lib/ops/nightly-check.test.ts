import { describe, expect, it } from 'vitest'
import { verdict } from './nightly-check'

describe('what the nightly check calls broken', () => {
  it('reports a crash or an empty page, and ignores browser noise', () => {
    expect(verdict(['Uncaught TypeError: x is undefined'], 40)).toBe('TypeError: x is undefined')
    expect(verdict([], 0)).toContain('nothing on it')
    expect(verdict(['ResizeObserver loop limit exceeded'], 40)).toBeNull()
    expect(verdict([], 40)).toBeNull()
  })
})
