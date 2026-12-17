import { describe, it, expect } from 'vitest'
import { groupOpen, unfinishedEmail, windowFor, SHOWN_PER_SHOP, type OpenOrder } from './unfinished'

const o = (over: Partial<OpenOrder> = {}): OpenOrder => ({ id: 'a1b2c3d4-0000', project_id: 'p1', item_name: 'Rice 5kg', quantity: 2, amount: 50000, currency: 'INR', email: null, status: 'created', created_at: '2026-12-06T10:00:00Z', ...over })

describe('unfinished checkouts', () => {
  it('windows are 24 hours wide and do not overlap day to day', () => {
    const now = Date.parse('2026-12-07T04:45:00Z')
    const a = windowFor(now); const b = windowFor(now + 86_400_000)
    expect(Date.parse(a.to) - Date.parse(a.from)).toBe(86_400_000)
    expect(b.from).toBe(a.to)
  })
  it('counts only open or failed orders, never paid or mismatched ones', () => {
    const g = groupOpen([o(), o({ status: 'failed' }), o({ status: 'paid' }), o({ status: 'mismatch' })], { p1: 'Shop' })
    expect(g).toHaveLength(1)
    expect(g[0].total).toBe(2)
  })
  it('groups by shop and lists the busiest first', () => {
    const g = groupOpen([o({ project_id: 'a' }), o({ project_id: 'b' }), o({ project_id: 'b' })], { a: 'A', b: 'B' })
    expect(g.map(s => s.name)).toEqual(['B', 'A'])
  })
  it('shows at most ten per shop but reports the full count', () => {
    const g = groupOpen(Array.from({ length: 14 }, () => o()), { p1: 'Shop' })
    expect(g[0].orders).toHaveLength(SHOWN_PER_SHOP)
    expect(g[0].total).toBe(14)
    expect(unfinishedEmail(g, 'https://wyberai.com').html).toContain('and 4 more')
  })
  it('does not turn a typed address or item name into markup', () => {
    const m = unfinishedEmail(groupOpen([o({ email: '"><script>x</script>@a.com', item_name: '<img src=x>' })], { p1: '<b>Shop</b>' }), 'https://wyberai.com')
    expect(m.html).not.toContain('<script>')
    expect(m.html).not.toContain('<img src=x>')
    expect(m.html).not.toContain('<b>Shop</b>')
  })
  it('says the address is unchecked and that visitors are not emailed', () => {
    const m = unfinishedEmail(groupOpen([o({ email: 'a@b.com' })], { p1: 'Shop' }), 'https://wyberai.com')
    expect(m.html).toContain('not checked')
    expect(m.html).toContain('we do not email visitors')
    expect(m.subject).toBe('1 checkout not finished')
  })
})
