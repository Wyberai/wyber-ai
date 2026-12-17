import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { browserRegion, factsExamples, regionFrom } from './visitor-region'
import { EMPTY_FACTS, factsSuffix, normalizeWhatsApp } from './website-facts'
import { extractFactsFromText, parseFactsSuffix, parseFactsFromPrompt } from './build-spec/facts'

describe('where the person is', () => {
  it('comes from the time zone and language, and unknown is unknown', () => {
    expect(regionFrom('Asia/Kolkata', 'en-IN')).toBe('IN')
    expect(regionFrom('Asia/Calcutta', 'en-US')).toBe('IN')
    expect(regionFrom('America/Chicago', 'en-US')).toBe('US')
    expect(regionFrom('America/New_York', 'en')).toBe('US')
    expect(regionFrom('Europe/London', 'en-GB')).toBe('GB')
    expect(regionFrom('Asia/Dubai', 'en-AE')).toBe('AE')
    expect(regionFrom('America/Sao_Paulo', 'pt-BR')).toBe('OTHER')
    expect(regionFrom('Europe/Berlin', 'de-DE')).toBe('OTHER')
    expect(regionFrom(undefined, undefined)).toBe('OTHER')
    expect(typeof browserRegion()).toBe('string')
  })
  it('examples fit the region: no Indian place for a US visitor, and an unknown visitor is shown no place at all', () => {
    expect(factsExamples('IN').area).toContain('Ahmedabad')
    for (const r of ['US', 'GB', 'AE', 'OTHER'] as const) {
      const e = factsExamples(r)
      expect(JSON.stringify(e), r).not.toMatch(/Ahmedabad|Navrangpura|98765|^WhatsApp number/)
    }
    expect(factsExamples('US').area).toContain('Austin')
    expect(factsExamples('GB').phone).toContain('020')
    expect(factsExamples('OTHER').area).not.toMatch(/Austin|London|Dubai|Ahmedabad/)
    expect(factsExamples('OTHER').phone).toContain('country code')
  })
})

describe('a bare number gets the right country code, or none', () => {
  it('keeps the old rule when there is no region, and always keeps a typed country code', () => {
    expect(normalizeWhatsApp('98765 43210')).toBe('919876543210')
    expect(normalizeWhatsApp('+1 512 555 0123')).toBe('15125550123')
    expect(normalizeWhatsApp('+44 20 7946 0123', 'IN')).toBe('442079460123')
  })
  it('a US number is never given 91', () => {
    expect(normalizeWhatsApp('(512) 555-0123', 'US')).toBe('15125550123')
    expect(normalizeWhatsApp('1 512 555 0123', 'US')).toBe('15125550123')
    expect(normalizeWhatsApp('512 555 0123')).toBe('915125550123') // old behaviour with no region: why the form now passes the region
    expect(normalizeWhatsApp('512 555 0123', 'US')).not.toMatch(/^91/)
  })
  it('UK and UAE local numbers get their own codes', () => {
    expect(normalizeWhatsApp('07911 123456', 'GB')).toBe('447911123456')
    expect(normalizeWhatsApp('050 123 4567', 'AE')).toBe('971501234567')
    expect(normalizeWhatsApp('50 123 4567', 'AE')).toBe('971501234567')
  })
  it('an unknown region never guesses: a bare local number is dropped, one with a country code is kept', () => {
    expect(normalizeWhatsApp('5125550123', 'OTHER')).toBe('')
    expect(normalizeWhatsApp('4915112345678', 'OTHER')).toBe('4915112345678')
    expect(normalizeWhatsApp('12345', 'US')).toBe('')
  })
})

describe('the facts added to the brief', () => {
  it('a US form entry becomes a correct WhatsApp number', () => {
    const s = factsSuffix({ ...EMPTY_FACTS, name: 'River Plumbing', whatsapp: '(512) 555-0123', region: 'US' })
    expect(s).toContain('WhatsApp: 15125550123')
    expect(parseFactsSuffix(s).whatsapp).toBe('15125550123')
  })
  it('a number that cannot be placed is kept as the phone, as typed, never lost and never given a guessed code', () => {
    const s = factsSuffix({ ...EMPTY_FACTS, whatsapp: '5125550123', region: 'OTHER' })
    expect(s).not.toContain('WhatsApp:')
    expect(s).toContain('phone: 5125550123')
    expect(parseFactsSuffix(s).phone).toBe('5125550123')
    expect(parseFactsSuffix(s).whatsapp).toBeUndefined()
  })
  it('without a region the suffix is exactly what it was', () => {
    expect(factsSuffix({ ...EMPTY_FACTS, whatsapp: '98765 43210' })).toContain('WhatsApp: 919876543210')
  })
})

describe('phone numbers typed into the brief, in the formats people really write', () => {
  const phone = (t: string) => extractFactsFromText(t).phone
  it('US, UK and UAE numbers are found as the business phone', () => {
    expect(phone('Plumbing in Austin. Call us on (512) 555-0123 any day.')).toContain('555-0123')
    expect(phone('Phone 512-555-0123')).toBe('512-555-0123')
    expect(phone('Call 020 7946 0958 for a quote')).toBe('020 7946 0958')
    expect(phone('Phone +44 20 7946 0958')).toContain('+44')
    expect(phone('Call +971 50 123 4567')).toContain('+971')
  })
  it('a WhatsApp number we cannot place becomes the phone, not a guessed WhatsApp number', () => {
    const f = extractFactsFromText('WhatsApp us on 512-555-0123')
    expect(f.whatsapp).toBeUndefined()
    expect(f.phone).toBe('512-555-0123')
    expect(extractFactsFromText('WhatsApp 98765 43210').whatsapp).toBe('919876543210')
    expect(extractFactsFromText('WhatsApp +1 512 555 0123').whatsapp).toBe('15125550123')
  })
  it('dates, years and ordinary numbers are not mistaken for a phone', () => {
    for (const t of ['Open since 1998, about 24 staff', 'Founded 2024-12-03 in Boston', 'Prices from 1500 to 2500 a month', 'Room 204, floor 3, 10am to 6pm']) expect(extractFactsFromText(t).phone, t).toBeUndefined()
  })
  it('the Indian formats still work', () => {
    expect(parseFactsFromPrompt('Call 98765 43210 for bookings').phone).toBe('98765 43210')
  })
})

describe('the form', () => {
  it('uses the region for its examples, label and the country code', () => {
    const m = readFileSync('src/components/dashboard/WebsiteFactsModal.tsx', 'utf8')
    expect(m).toContain('browserRegion()')
    expect(m).toContain('placeholder={ex.area}')
    expect(m).toContain('onBuild({ ...f, region })')
    expect(m).not.toMatch(/Navrangpura|98765/)
  })
})
