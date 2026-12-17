import { describe, it, expect } from 'vitest'
import { clientSource, detachPayments, CLIENT_PATH, DETACHED } from './client-file'

const ID = '11111111-1111-4111-8111-111111111111'

describe('the client file written into a project', () => {
  it('holds the project id and the platform address, and no key', () => {
    for (const p of ['stripe', 'razorpay'] as const) {
      const src = clientSource(ID, 'https://wyberai.com/', p)
      expect(src).toContain(`const PROJECT_ID: string = "${ID}"`)
      expect(src).toContain('"https://wyberai.com/api/app-fn"')
      expect(src).not.toMatch(/sk_(live|test)|key_secret|PAY_/)
      expect(src).toContain('export async function buy(')
      expect(src).toContain('export async function orderStatus(')
    }
  })
  it('stripe opens the checkout page in a new tab; razorpay opens its window and confirms the receipt', () => {
    // The tab is opened at the press (phones block one opened after waiting), then pointed at the payment page.
    const stripe = clientSource(ID, 'https://x', 'stripe')
    expect(stripe.indexOf('const tab = openTab()')).toBeLessThan(stripe.indexOf("call('checkout.create'"))
    expect(stripe).toContain('tab.location.href = url')
    const r = clientSource(ID, 'https://x', 'razorpay')
    expect(r).toContain('checkout.razorpay.com/v1/checkout.js')
    expect(r).toContain("call('checkout.confirm'")
  })
  it('a copy is pointed at nothing until payments are connected for it', () => {
    const files = { [CLIENT_PATH]: { path: CLIENT_PATH, content: clientSource(ID, 'https://x', 'stripe'), language: 'typescript' }, 'src/App.tsx': 'x' }
    const copy = detachPayments(files) as typeof files
    expect(copy[CLIENT_PATH].content).toContain(`const PROJECT_ID: string = "${DETACHED}"`)
    expect(copy[CLIENT_PATH].content).not.toContain(ID)
    expect(copy['src/App.tsx']).toBe('x')
    expect(files[CLIENT_PATH].content).toContain(ID) // the original is not changed
  })
  it('leaves a project without payments alone', () => {
    const f = { 'src/App.tsx': 'x' }
    expect(detachPayments(f)).toBe(f)
    expect(detachPayments({} as Record<string, unknown>)).toEqual({})
  })
})
