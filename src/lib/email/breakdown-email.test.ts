import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildBreakdownEmail } from './index'

const base = { complexity: 'Standard', tools: ['Stripe', 'Resend'], credits_low: 600, credits_high: 1500, note: 'Booking and reminders.\nNo mobile app in v1.' }
const quoted = { ...base, price_usd: 399, delivery_date: '2026-12-14' }

describe('buildBreakdownEmail without a quote', () => {
  const { subject, html } = buildBreakdownEmail('Asha', base)
  it('is the credits-only email it always was', () => {
    expect(subject).toBe('Your app breakdown — 600–1500 WyberAi credits')
    expect(html).toContain('WyberAi credits needed')
    expect(html).toContain('600–1500')
    expect(html).toContain('Scope notes')
    expect(html).toContain('or we can handle the whole build for you')
    expect(html).not.toContain('Fixed price and delivery')
    expect(html).toContain('Start building on WyberAi')
  })
  it('still lists the tools and keeps the note line breaks', () => {
    expect(html).toContain('<li>Stripe</li>')
    expect(html).toContain('Booking and reminders.<br/>No mobile app in v1.')
  })
})

describe('buildBreakdownEmail with the fixed quote /consult promises', () => {
  const { subject, html } = buildBreakdownEmail('Asha', quoted)
  it('puts one price and one spelled-out date at the top, and in the subject', () => {
    expect(subject).toBe('Your app breakdown — $399 fixed, delivered by 14 Dec')
    expect(html).toContain('Fixed price and delivery')
    expect(html).toContain('$399')
    expect(html).toContain('Monday 14 December 2026')
    expect(html.indexOf('Fixed price and delivery')).toBeLessThan(html.indexOf('If you build it yourself'))
  })
  it('keeps the credits as the build-it-yourself route and names the scope section as what is in and out', () => {
    expect(html).toContain('If you build it yourself: WyberAi credits')
    expect(html).toContain('600–1500')
    expect(html).toContain('What is in and out of scope')
    expect(html).not.toContain('or we can handle the whole build for you')
    expect(html).toMatch(/reply to this email/i)
    expect(html).toContain('Or build it yourself on WyberAi')
    expect(html).not.toContain('Start building on WyberAi')
  })
  it('writes thousands with a comma', () => {
    expect(buildBreakdownEmail(null, { ...quoted, price_usd: 1200 }).subject).toContain('$1,200 fixed')
  })
  it('promises nothing the page does not: no payment timing, no guarantee', () => {
    expect(html).not.toMatch(/guarantee|refund|charged|money back/i)
  })
})

describe('half a quote never reaches the email', () => {
  it.each([{ price_usd: 399 }, { delivery_date: '2026-12-14' }])('%j sends the credits-only email', half => {
    const { subject, html } = buildBreakdownEmail(null, { ...base, ...half })
    expect(html).not.toContain('Fixed price and delivery')
    expect(subject).toContain('WyberAi credits')
  })
})

describe('the send route', () => {
  const route = fs.readFileSync('src/app/api/admin/consultations/[id]/send-breakdown/route.ts', 'utf8')
  it('checks the quote before sending anything, and stores it with the breakdown', () => {
    expect(route.indexOf('validateQuote(body)')).toBeGreaterThan(-1)
    expect(route.indexOf('validateQuote(body)')).toBeLessThan(route.indexOf('sendBreakdownEmail('))
    expect(route).toMatch(/const payload = \{[^}]*\.\.\.quote/)
  })
})
