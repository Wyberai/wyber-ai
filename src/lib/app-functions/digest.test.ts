import { describe, it, expect } from 'vitest'
import { summarise, digestEmail, type DigestOrder } from './digest'

const o = (project_id: string, item_name: string, quantity: number, amount: number, status = 'paid', currency = 'INR'): DigestOrder => ({ project_id, item_name, quantity, amount, currency, status })

describe('the weekly sales summary', () => {
  const orders = [o('a', 'Tee', 2, 99800), o('a', 'Mug', 1, 29900), o('a', 'Tee', 1, 49900), o('a', 'Tee', 1, 100, 'mismatch'), o('b', 'Pro', 1, 2900, 'paid', 'USD'), o('c', 'Odd', 1, 1, 'mismatch')]
  const shops = summarise(orders, { a: 'Tee shop', b: 'SaaS' })
  it('counts only paid orders as sales, adds up per currency, and lists best sellers by units', () => {
    const a = shops.find(s => s.projectId === 'a')!
    expect(a).toMatchObject({ name: 'Tee shop', sales: 3, unconfirmed: 1 })
    expect(a.byCurrency).toEqual([{ currency: 'INR', total: 179600 }])
    expect(a.top[0]).toEqual({ item: 'Tee', units: 3 })
  })
  it('keeps currencies apart, orders shops by sales, and reports a shop that only has unmatched payments', () => {
    expect(shops.map(s => s.projectId)).toEqual(['a', 'b', 'c'])
    expect(shops.find(s => s.projectId === 'b')?.byCurrency).toEqual([{ currency: 'USD', total: 2900 }])
    expect(shops.find(s => s.projectId === 'c')).toMatchObject({ sales: 0, unconfirmed: 1, name: 'Your shop' })
  })
  it('says nothing for a shop with no orders', () => {
    expect(summarise([], {})).toEqual([])
    expect(summarise([o('a', 'Tee', 1, 100, 'failed')], {})).toEqual([])
  })
})

describe('the email', () => {
  it('names the shop, the sales and the total, links to the project, and warns about unmatched payments without counting them', () => {
    const m = digestEmail(summarise([o('p 1', 'Tee <b>', 2, 99800), o('p 1', 'Tee <b>', 1, 100, 'mismatch')], { 'p 1': 'Tee shop' }), 'https://wyberai.com/')
    expect(m.subject).toBe('Your week in sales: 1 sale')
    expect(m.html).toContain('1 sale, 998.00 INR')
    expect(m.html).toContain('https://wyberai.com/project/p%201')
    expect(m.html).toContain('2 × Tee &lt;b&gt;')
    expect(m.html).toContain('did not match the price')
    expect(m.text).toContain('Tee shop: 1 sale, 998.00 INR (1 unmatched, not counted)')
  })
})
