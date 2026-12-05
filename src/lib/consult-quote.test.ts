import { describe, expect, it } from 'vitest'
import { formatDeliveryDate, formatShortDate, hasQuote, MAX_QUOTE_USD, QUOTE_SIZES, todayIso, validateQuote } from './consult-quote'

const TODAY = '2026-12-05'

describe('validateQuote', () => {
  it('accepts no quote at all, so an older credits-only breakdown still sends', () => {
    expect(validateQuote({}, TODAY)).toBeNull()
    expect(validateQuote({ price_usd: '', delivery_date: null }, TODAY)).toBeNull()
  })
  it('accepts a whole-dollar price with a real date from today on', () => {
    expect(validateQuote({ price_usd: 399, delivery_date: '2026-12-08' }, TODAY)).toBeNull()
    expect(validateQuote({ price_usd: 199, delivery_date: TODAY }, TODAY)).toBeNull()
  })
  it('rejects half a quote: the call promises both', () => {
    expect(validateQuote({ price_usd: 399 }, TODAY)).toMatch(/both/)
    expect(validateQuote({ delivery_date: '2026-12-08' }, TODAY)).toMatch(/both/)
  })
  it.each([0, -5, 12.5, MAX_QUOTE_USD + 1, '399', NaN])('rejects the price %s', price => {
    expect(validateQuote({ price_usd: price, delivery_date: '2026-12-08' }, TODAY)).toMatch(/price/)
  })
  it.each(['2026-12-04', '2026-02-31', '12/08/2026', '2026-13-01', 'tomorrow', 20261208])('rejects the date %s', d => {
    expect(validateQuote({ price_usd: 399, delivery_date: d }, TODAY)).toMatch(/date/)
  })
  it('uses the three build sizes and prices from /consult', () => {
    expect(QUOTE_SIZES.map(s => [s.name, s.price, s.when])).toEqual([['Simple', 199, '24 hours'], ['Medium', 399, '3 working days'], ['Complex', 799, '1 week']])
  })
})

describe('dates', () => {
  it('spells the delivery date out the same way on every server', () => {
    expect(formatDeliveryDate('2026-12-14')).toBe('Monday 14 December 2026')
    expect(formatDeliveryDate('2027-01-01')).toBe('Friday 1 January 2027')
    expect(formatShortDate('2026-12-14')).toBe('14 Dec')
  })
  it('leaves a bad date as it was, never crashing an email', () => {
    expect(formatDeliveryDate('soon')).toBe('soon')
    expect(formatShortDate('soon')).toBe('soon')
  })
  it('knows today in UTC', () => {
    expect(todayIso(new Date('2026-12-05T23:30:00Z'))).toBe('2026-12-05')
  })
  it('narrows a present quote', () => {
    expect(hasQuote({ price_usd: 399, delivery_date: '2026-12-08' })).toBe(true)
    expect(hasQuote({ price_usd: 399 })).toBe(false)
  })
})
