import { describe, it, expect } from 'vitest'
import { findItems } from './find-items'

describe('finding what an app sells', () => {
  it('reads products from the usual shapes: name or title, numeric or text prices', () => {
    const files = { 'src/data.ts': { content: "export const products = [\n { id: 1, name: 'T-shirt', price: 499 },\n { id: 2, title: \"Coffee mug\", price: '299.50' },\n { id: 3, name: `Hoodie`, price: ₹1,299 },\n { price: 10, id: 4, name: 'Sticker' },\n]" } }
    expect(findItems(files)).toEqual([{ name: 'T-shirt', price: 499 }, { name: 'Coffee mug', price: 299.5 }, { name: 'Hoodie', price: 1299 }, { name: 'Sticker', price: 10 }])
  })
  it('lists a product once, skips things without a price or with a silly one, and ignores tests and the payment file', () => {
    const files = {
      'src/App.tsx': "const a = { name: 'Tea', price: 120 }; const b = { name: 'Tea', price: 999 }; const c = { name: 'Free sample' }; const d = { name: 'Odd', price: 0 }; const e = { name: 'Huge', price: 99999999 }",
      'src/App.test.tsx': "const t = { name: 'Test item', price: 5 }",
      'src/lib/app-functions.ts': "const x = { name: 'Gateway', price: 1 }",
    }
    expect(findItems(files)).toEqual([{ name: 'Tea', price: 120 }])
  })
  it('stops at 30 and returns nothing for an app with no products', () => {
    const many = Array.from({ length: 50 }, (_, i) => `{ name: 'Item ${i}', price: ${i + 1} }`).join(',')
    expect(findItems({ 'src/a.ts': `const x = [${many}]` })).toHaveLength(30)
    expect(findItems({ 'src/App.tsx': 'export default () => <h1>Hello</h1>' })).toEqual([])
    expect(findItems({})).toEqual([])
  })
})
