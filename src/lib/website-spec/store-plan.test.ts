import { describe, it, expect } from 'vitest'
import { classifyIntent } from './intents'
import { planWebsite } from './plan'

const words = (prompt: string, kind?: 'store') => planWebsite(prompt, { seed: 's', kind }).sections.map(s => s.id + ' ' + s.purpose).join(' | ')

describe('an online store while checkout is not built', () => {
  const consumer = ['online store selling handmade candles with cart and checkout', 'ecommerce website for my saree brand', 'I sell pickles, make me a webshop with a cart']

  it.each(consumer)('keeps a shopper-facing store plan: %s', prompt => {
    const plan = planWebsite(prompt, { seed: 's' })
    expect(plan.brief.intent).toBe('store')
    expect(plan.brief.goalAction).toBe('send an order enquiry')
    expect(plan.sections.map(s => s.id)).toContain('shop')
    expect(plan.sections.map(s => s.id)).not.toContain('buyers')
    expect(words(prompt)).not.toMatch(/who the business supplies|quote|dispatch|minimum order/i)
    expect(words(prompt)).toMatch(/no online checkout/)
  })

  it('never promises the checkout, and says so', () => {
    const brief = classifyIntent(consumer[0])
    expect(brief.modules).not.toContain('checkout')
    expect(brief.unsupported).toContain('checkout')
    expect(brief.modules).toEqual(expect.arrayContaining(['enquiry', 'whatsapp', 'catalogue']))
    expect(brief.note).toMatch(/checkout is not built/i)
  })

  it('is the same when the Understand step says it is a store', () => {
    expect(planWebsite('shop for my candles', { seed: 's', kind: 'store' }).brief.intent).toBe('store')
  })

  it.each(['wholesale online store for steel suppliers with checkout', 'ecommerce site for a textile manufacturer taking bulk orders'])('keeps the quote catalogue for a seller to businesses: %s', prompt => {
    const brief = classifyIntent(prompt, {}, 'store')
    expect(brief.intent).toBe('catalogue')
    expect(brief.note).toMatch(/checkout is not built/i)
  })
})
