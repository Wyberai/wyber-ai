import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { plural, word } from './plural'
import { analyzeReport } from './reports/analyze'
import { describeNotice } from './notifications/catalog'
import { problemsWith } from './social/networks'
import { plainListing, problems } from './store-listing'

describe('one is not many', () => {
  it('writes the word for the count', () => {
    expect(plural(1, 'search', 'searches')).toBe('1 search')
    expect(plural(2, 'search', 'searches')).toBe('2 searches')
    expect(plural(0, 'click')).toBe('0 clicks')
    expect(word(1, 'time')).toBe('time')
    expect(word(5, 'time')).toBe('times')
  })
  it('a report with exactly one search that never got a click says "1 search showed", not "1 searches"', () => {
    const a = analyzeReport('Top queries,Clicks,Impressions,CTR,Position\nonly one,0,40,0%,30\nother,5,100,5%,3\nthird,6,100,6%,2\n')
    const f = a.findings.find(x => x.title === 'Searches that never lead to a click')!
    expect(f.detail).toBe('1 search showed your site 30 or more times and got no clicks.')
    expect(JSON.stringify(a)).not.toMatch(/\b1 (searches|clicks|views|times|seconds)\b/)
  })
  it('a single view, click or time in a finding is singular', () => {
    const a = analyzeReport('Top queries,Clicks,Impressions,CTR,Position\nclose one,1,1,100%,9\n')
    expect(JSON.stringify(a)).not.toMatch(/\b1 (clicks|views|times)\b/)
  })
  it('credits, characters and the like read right at one', () => {
    expect(describeNotice('credits_low', { balance: 1 })!.body).toBe('You have 1 credit left. Top up to keep building.')
    expect(describeNotice('referral', { credits: 1 })!.body).toBe('You earned 1 credit from a referral.')
    expect(describeNotice('scheduled_agent_skipped', { credits_balance: 1 })!.body).toContain('only 1 credit left')
    expect(problemsWith('x', { text: 'a'.repeat(281) })[0]).toMatch(/^1 character too long for X/)
    const l = plainListing('Chai Tab', 'a tea stall tab app'); l.google.short = 'x'.repeat(81)
    expect(problems(l)[0].text).toMatch(/^1 character too long for Google Play/)
  })
  it('the other screens that count things use the same helper', () => {
    for (const [p, needle] of [['src/components/shared/ReferralCard.tsx', "plural(count, 'referral')"], ['src/components/domains/DomainsManager.tsx', "plural(w.seats, 'seat')"], ['src/lib/email/index.ts', "plural(remaining, 'credit')"], ['src/components/editor/InsightsPanel.tsx', "plural(n, 'visit')"]] as const) {
      expect(fs.readFileSync(p, 'utf8'), p).toContain(needle)
    }
  })
})
