import { describe, it, expect } from 'vitest'
import { buildColorChips, parseCssColor, toHex, type ColorSample } from './visual-edit-colors'

const sample = (over: Partial<ColorSample> = {}): ColorSample => ({
  tokens: {}, text: [], bg: [], ...over,
})

describe('parseCssColor', () => {
  it('reads computed rgb and rgba', () => {
    expect(parseCssColor('rgb(194, 65, 12)')).toEqual({ r: 194, g: 65, b: 12, a: 1 })
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toMatchObject({ a: 0 })
    expect(parseCssColor('rgb(10 20 30 / 50%)')).toMatchObject({ r: 10, a: 0.5 })
  })
  it('reads hex and rejects junk', () => {
    expect(toHex(parseCssColor('#c41')!)).toBe('#cc4411')
    expect(parseCssColor('hsl(var(--primary, 0 0% 50%))')).toBeNull()
    expect(parseCssColor('')).toBeNull()
    expect(parseCssColor(null)).toBeNull()
  })
})

describe('buildColorChips', () => {
  it('hides every token the page does not define, so no fallback grey ever shows', () => {
    const chips = buildColorChips(sample({ tokens: { primary: null, foreground: null, muted: null } }), 'bg')
    expect(chips).toEqual([])
  })

  it('offers the page real colours when no tokens exist', () => {
    const s = sample({
      text: [{ css: 'rgb(23, 23, 23)', n: 40 }, { css: 'rgb(194, 65, 12)', n: 9 }],
      bg: [{ css: 'rgb(255, 247, 237)', n: 90 }, { css: 'rgba(0, 0, 0, 0)', n: 50 }, { css: 'rgb(194, 65, 12)', n: 10 }],
    })
    expect(buildColorChips(s, 'text').map(c => c.css)).toEqual(['#171717', '#c2410c'])
    expect(buildColorChips(s, 'bg').map(c => c.css)).toEqual(['#fff7ed', '#c2410c'])
  })

  it('page colours go through the existing class path as arbitrary values', () => {
    const [chip] = buildColorChips(sample({ text: [{ css: 'rgb(194, 65, 12)', n: 1 }] }), 'text')
    expect(chip.token).toBe('[#c2410c]')
  })

  it('keeps defined tokens first, with their real colour, and drops duplicates of them', () => {
    const s = sample({
      tokens: { primary: 'rgb(194, 65, 12)', foreground: 'rgb(23, 23, 23)' },
      text: [{ css: 'rgb(194, 65, 12)', n: 5 }, { css: 'rgb(60, 60, 60)', n: 3 }],
    })
    const chips = buildColorChips(s, 'text')
    expect(chips.map(c => [c.token, c.css, c.source])).toEqual([
      ['foreground', '#171717', 'token'],
      ['primary', '#c2410c', 'token'],
      ['[#3c3c3c]', '#3c3c3c', 'page'],
    ])
  })

  it('never offers a transparent colour and caps the row at six', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ css: `rgb(${i * 20}, 10, 10)`, n: 12 - i }))
    const chips = buildColorChips(sample({ tokens: { primary: 'rgba(0, 0, 0, 0)' }, bg: many }), 'bg')
    expect(chips).toHaveLength(6)
    expect(chips.every(c => /^#[0-9a-f]{6}$/.test(c.css))).toBe(true)
    expect(chips.find(c => c.token === 'primary')).toBeUndefined()
  })

  it('returns nothing without a sample', () => {
    expect(buildColorChips(null, 'text')).toEqual([])
  })
})
