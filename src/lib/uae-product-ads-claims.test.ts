import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PLAN_FACTS } from './plans'
import { buildCosts } from './pricing-facts'
import { UAE_BUILD_DESCRIPTION, UAE_BUILD_EYEBROW, UAE_BUILD_LEDE, UAE_BUILD_PLACEHOLDER, UAE_BUILD_TITLE } from './uae-build'

// The UAE product ads (scripts/uae-product-ads.mjs) may state only what the product and the pricing page state today.
// Every number in the copy is checked against the tables the app itself reads, so a price change fails here before an ad goes stale.
const script = fs.readFileSync('scripts/uae-product-ads.mjs', 'utf8')
const copy = script.slice(script.indexOf('var CON={'), script.indexOf('</script>'))

describe('the UAE product ads say only what the product says', () => {
  it('uses the real Starter price and credits, the real small-build cost and the real free credits', () => {
    expect(copy).toContain(`$${PLAN_FACTS.starter.monthlyPrice} a month`)
    expect(copy).toContain(`${PLAN_FACTS.starter.credits} credits`)
    expect(copy).toContain(`${buildCosts().small} credits`)
    expect(copy).toContain(`${PLAN_FACTS.free.credits} free credits`)
  })

  it('never promises a free build, because the free credits do not cover one', () => {
    expect(PLAN_FACTS.free.credits).toBeLessThan(buildCosts().small)
    expect(copy).not.toMatch(/free (build|app|website|site)|build (it |your \w+ )?(for )?free|try a build/i)
  })

  it('makes no income, speed, guarantee, availability, location or competitor claim, and names no other currency or language', () => {
    expect(copy).not.toMatch(/guarantee|24\/7|minutes|seconds|in an hour|same day|hundreds|thousands of|\bearn\b|income|revenue|registered in|based in|headquarter|emergent|lovable|replit|bolt\b|\bAED\b|dirham|Arabic|₹|INR/i)
  })

  it('the /uae-build landing page says the same things, is not indexed, and is open to visitors', () => {
    const words = [UAE_BUILD_TITLE, UAE_BUILD_DESCRIPTION, UAE_BUILD_EYEBROW, UAE_BUILD_LEDE, UAE_BUILD_PLACEHOLDER].join(' ')
    expect(words).toContain(`$${PLAN_FACTS.starter.monthlyPrice} a month`)
    expect(words).toContain('credit cost before every build')
    expect(words).not.toMatch(/free (build|app|website|site)|guarantee|24\/7|minutes|seconds|\bearn\b|income|revenue|registered in|based in|headquarter|emergent|lovable|replit|bolt\b|\bAED\b|dirham|Arabic|₹|INR/i)
    expect(fs.readFileSync('src/app/uae-build/page.tsx', 'utf8')).toMatch(/robots: \{ index: false/)
    expect(fs.readFileSync('src/proxy.ts', 'utf8')).toContain("path.startsWith('/uae-build')")
  })

  it('labels the sample app and its estimate as an example', () => {
    expect(copy).toContain('Example for illustration')
  })
})
