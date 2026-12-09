import { describe, it, expect } from 'vitest'
import { buyButtonsPrompt, money } from './buy-prompt'

describe('the buy-buttons instruction', () => {
  const p = buyButtonsPrompt({ tee: { name: 'T-shirt', amount: 49900, maxQuantity: 5 }, mug: { name: 'Mug', amount: 29950, maxQuantity: 10 } }, 'INR')
  it('lists each item with its key and price', () => {
    expect(p).toContain('- "tee": T-shirt, 499.00 INR')
    expect(p).toContain('- "mug": Mug, 299.50 INR')
    expect(money(100, 'USD')).toBe('1.00 USD')
  })
  it('tells the builder not to touch the price list or write secrets or server code', () => {
    expect(p).toMatch(/Do not edit that file or app-functions\.json/)
    expect(p).toMatch(/never put a key or a secret in the code/)
    expect(p).toMatch(/real price is set on the server/)
  })
})
