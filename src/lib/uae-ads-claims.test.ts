import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aedApprox } from './uae-consult'

// The UAE ad creatives (scripts/uae-ads.mjs) may only say what the live /consult page says.
// This keeps the two from drifting apart, and keeps the claims we decided never to make out of the ads.
const ads = fs.readFileSync('scripts/uae-ads.mjs', 'utf8')
const page = fs.readFileSync('src/app/consult/ConsultView.tsx', 'utf8')

describe('UAE ad creatives stay inside what /consult promises', () => {
  it('uses the real Medium build price, with the dirham reference the page computes, and promises no delivery time', () => {
    expect(page).toMatch(/name: 'Medium build', price: '\$399'/)
    expect(ads).toContain('$399')
    expect(ads).toContain(aedApprox(399))
    expect(ads).not.toMatch(/working days|in a week|in 24 hours? (?:you|we) (?:build|deliver)/i)
  })

  it('repeats only promises the page makes', () => {
    for (const phrase of ['No card', 'No obligation', 'Google Meet', 'Free', '24 hours']) {
      expect(page, phrase).toContain(phrase)
      expect(ads, phrase).toContain(phrase)
    }
    expect(page).toContain('The smallest version worth building first')
    expect(ads).toContain('The smallest version worth building first')
  })

  it('labels the plan card as an example', () => {
    expect(ads).toContain('Example plan')
    expect(ads).toContain('Example for illustration')
  })

  it('never makes the claims we ruled out: income, guarantees, where the company is based, local currency, a language we cannot build, a competitor', () => {
    expect(ads).not.toMatch(/guarantee|\bearn\b|income|revenue|registered in|based in|headquarter|arabic|emergent|lovable|replit|bolt\b/i)
  })

  it('uses the brand files and refuses to fall back to other fonts', () => {
    expect(ads).toContain('wyberai-lockup-on-dark.png')
    expect(ads).toContain("throw new Error('brand fonts did not load')")
  })
})
