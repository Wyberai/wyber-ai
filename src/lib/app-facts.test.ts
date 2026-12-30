import { describe, expect, it } from 'vitest'
import { adSheet, headings, pricedItems, priceList } from './app-facts'

const files = {
  'src/App.tsx': { content: 'const menu = [{ name: "Hair cut", price: 300 }, { name: "Colour", price: "₹1,200" }, { name: "Gift", price: `${x}` }, { name: "Team", size: 4 }]\nexport default () => <main><h1 className={cx("a")}>Calm salon in Indiranagar</h1><h2>{menu[0].name}</h2><h2>Our services</h2><h2>Something went wrong</h2><h1>Page not found</h1></main>' },
  'src/index.css': '.a{}',
}

describe('what an app says about itself', () => {
  it('lists only items that have a written price', () => {
    expect(pricedItems(files)).toEqual([{ name: 'Hair cut', price: '300' }, { name: 'Colour', price: '₹1,200' }])
    expect(priceList('Salon', pricedItems(files))).toContain('- **Colour**: ₹1,200')
  })
  it('takes headings that are written out, not built by code', () => {
    expect(headings(files)).toEqual(['Calm salon in Indiranagar', 'Our services'])
  })
  it('keeps every ad line within its limit and safe to open in a spreadsheet', () => {
    const sheet = adSheet('=Salon', files)
    expect(sheet.headlines).toBe(5)
    expect(sheet.csv).toContain('"\'=Salon"')
    for (const line of sheet.csv.split('\r\n').slice(1)) expect(Number(line.split(',').pop()!.replace(/"/g, ''))).toBeLessThanOrEqual(line.startsWith('"Head') ? 30 : 90)
  })
})
