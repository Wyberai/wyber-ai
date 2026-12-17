import { describe, it, expect } from 'vitest'
import { remindUrl, remindPage, reminderEmail, signRemind, verifyRemind } from './remind'
import { buyerReceipt, sendReceipts } from './receipts'
import type { OrderRow } from './store'

const KEY = 'ab'.repeat(32)
const ORDER = '0b1c2d3e-0000-4000-8000-000000000001'
const order: OrderRow = { id: ORDER, project_id: 'p', provider: 'stripe', provider_ref: null, item_key: 'rice', item_name: 'Rice 5kg', quantity: 1, amount: 50000, currency: 'INR', email: 'a@b.com', status: 'paid', created_at: '', paid_at: '' }

describe('reminder link', () => {
  it('verifies for the order and address it was made for', () => {
    const t = signRemind(ORDER, 'A@B.com', KEY)!
    expect(verifyRemind(ORDER, 'a@b.com', t, KEY)).toBe(true)
  })
  it('refuses another address, another order, a bad token, or another key', () => {
    const t = signRemind(ORDER, 'a@b.com', KEY)!
    expect(verifyRemind(ORDER, 'x@y.com', t, KEY)).toBe(false)
    expect(verifyRemind('0b1c2d3e-0000-4000-8000-000000000002', 'a@b.com', t, KEY)).toBe(false)
    expect(verifyRemind(ORDER, 'a@b.com', 'nope', KEY)).toBe(false)
    expect(verifyRemind(ORDER, 'a@b.com', '', KEY)).toBe(false)
    expect(verifyRemind(ORDER, 'a@b.com', t, 'cd'.repeat(32))).toBe(false)
  })
  it('makes no link, and verifies nothing, without a platform secret', () => {
    expect(signRemind(ORDER, 'a@b.com', undefined)).toBeNull()
    expect(remindUrl('https://wyberai.com', ORDER, 'a@b.com', '')).toBeNull()
    expect(verifyRemind(ORDER, 'a@b.com', 'x', undefined)).toBe(false)
  })
  it('puts the signed link in the receipt only when there is one', () => {
    const link = remindUrl('https://wyberai.com', ORDER, 'a@b.com', KEY)!
    expect(link).toContain('/api/app-fn/remind?')
    expect(buyerReceipt(order, 'Shop', link).html).toContain('Remind me once in 30 days')
    expect(buyerReceipt(order, 'Shop', link).text).toContain(link)
    expect(buyerReceipt(order, 'Shop').html).not.toContain('Remind me')
  })
  it('the receipt carries a link bound to the address it is sent to', async () => {
    const sent: { to: string; html: string }[] = []
    await sendReceipts(order, 'a@b.com', { ownerEmail: null, shop: 'Shop', projectId: 'p', appUrl: 'https://wyberai.com', send: async m => { sent.push(m) }, remindLink: (id, email) => remindUrl('https://wyberai.com', id, email, KEY) })
    const url = new URL(sent[0].html.match(/href="([^"]*remind[^"]*)"/)![1].replace(/&amp;/g, '&'))
    expect(url.searchParams.get('e')).toBe('a@b.com')
    expect(verifyRemind(url.searchParams.get('o')!, url.searchParams.get('e')!, url.searchParams.get('t')!, KEY)).toBe(true)
  })
})

describe('reminder page and email', () => {
  it('the first page asks; nothing is scheduled by opening it', () => {
    const h = remindPage('ask', 'Shop', '/api/app-fn/remind', { o: ORDER, e: 'a@b.com', t: 'tok' })
    expect(h).toContain('method="post"')
    expect(h).toContain('Yes, remind me once')
  })
  it('does not turn a typed address or shop name into markup', () => {
    const h = remindPage('ask', '<b>S</b>', '/x', { o: ORDER, e: '"><script>x</script>', t: 't' })
    expect(h).not.toContain('<script>')
    expect(h).not.toContain('<b>S</b>')
    expect(reminderEmail('<b>S</b>', '<i>x</i>', 'https://s', ).html).not.toContain('<b>S</b>')
  })
  it('the reminder says it is the only one', () => {
    const m = reminderEmail('Shop', 'Rice 5kg', 'https://wyberai.com/app/shop')
    expect(m.html).toContain('We will not email you about it again')
    expect(m.html).toContain('Order again')
    expect(m.subject).toContain('Shop')
  })
})
