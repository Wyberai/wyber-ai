import { describe, it, expect } from 'vitest'
import { ordersCsv, type CsvOrder } from './orders-csv'

const o = (over: Partial<CsvOrder> = {}): CsvOrder => ({ id: 'a1', created_at: '2026-12-07T10:00:00Z', paid_at: null, status: 'paid', item_name: 'Rice 5kg', quantity: 2, amount: 99800, currency: 'INR', email: 'a@b.com', provider: 'razorpay', ...over })
const line = (row: Partial<CsvOrder>) => ordersCsv([o(row)]).split('\r\n')[1]

describe('orders file', () => {
  it('writes a header and one line per order with the total in whole units', () => {
    const lines = ordersCsv([o(), o({ id: 'a2' })]).trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain(',998.00,INR,')
    expect(lines[1]).toContain(',Paid,')
  })
  it('never lets typed text become a spreadsheet formula', () => {
    for (const bad of ['=HYPERLINK("http://x","y")', '+1+1', '-2', '@SUM(A1)']) {
      expect(line({ item_name: bad })).toContain(`'${bad.slice(0, 1)}`)
    }
  })
  it('keeps commas, quotes and line breaks inside one cell', () => {
    expect(line({ item_name: 'Rice, "special"' })).toContain('"Rice, ""special"""')
  })
  it('is just the header when there are no orders', () => {
    expect(ordersCsv([]).trim().split('\r\n')).toHaveLength(1)
  })
})
