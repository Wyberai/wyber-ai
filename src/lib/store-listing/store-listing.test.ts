import { describe, expect, it } from 'vitest'
import { LIMITS, fit, plainListing, problems, tidyKeywords, writeListing } from './index'

const model = (reply: string) => async () => ({ text: reply, inputTokens: 1, outputTokens: 1 })
const long = (n: number) => 'word '.repeat(n)

describe('store listings', () => {
  it('cuts at a word end, and tidies the keyword field the way the App Store wants it', () => {
    expect(fit(long(100), 80).length).toBeLessThanOrEqual(80)
    expect(fit('Short', 80)).toBe('Short')
    expect(tidyKeywords('Chai, tea ,CHAI,  tiffin\nbilling')).toBe('chai,tea,tiffin,billing')
    expect(tidyKeywords(Array.from({ length: 50 }, (_, i) => `keyword${i}`).join(',')).length).toBeLessThanOrEqual(100)
  })
  it('a plain listing always fits both stores', () => {
    const l = plainListing('N'.repeat(100), 'about '.repeat(200))
    expect(problems(l)).toEqual([])
    expect(l.apple.name.length).toBeLessThanOrEqual(30)
    expect(l.google.short.length).toBeLessThanOrEqual(80)
  })
  it('says which field is too long for which store, in plain words', () => {
    const l = plainListing('Chai Tab', 'a tea stall tab app')
    l.google.short = 'x'.repeat(90)
    l.apple.subtitle = ''
    l.apple.description = ''
    const p = problems(l)
    expect(p).toContainEqual({ store: 'google', field: 'short', text: '10 characters too long for Google Play (90 of 80).' })
    expect(p.some(x => x.store === 'apple' && /needs a description/.test(x.text))).toBe(true)
  })
  it('uses what the writer gives, held to the limits, and fills what it leaves out', async () => {
    const reply = JSON.stringify({
      apple: { name: 'Chai Tab: the very long name that will not fit', subtitle: 'Know who owes you tea', promo: 'Log every cup.', description: 'Log each cup and see who owes what.', keywords: 'chai, tea, tab, ledger', whatsNew: 'First release.' },
      google: { title: 'Chai Tab', short: long(40), full: 'Keep a tab for every regular customer.', whatsNew: long(300) },
    })
    const l = await writeListing('Name: Chai Tab', 'Chai Tab', 'a tea stall tab app', model(reply))
    expect(l.apple.name.length).toBeLessThanOrEqual(LIMITS.apple.name)
    expect(l.apple.keywords).toBe('chai,tea,tab,ledger')
    expect(l.google.short.length).toBeLessThanOrEqual(LIMITS.google.short)
    expect(l.google.whatsNew.length).toBeLessThanOrEqual(LIMITS.google.whatsNew)
    expect(problems(l)).toEqual([])
  })
  it('falls back to a plain listing when the writer fails or answers badly', async () => {
    const base = plainListing('Chai Tab', 'a tea stall tab app')
    expect(await writeListing('x', 'Chai Tab', 'a tea stall tab app', model('not json'))).toEqual(base)
    expect(await writeListing('x', 'Chai Tab', 'a tea stall tab app', (async () => { throw new Error('busy') }) as never)).toEqual(base)
    expect(await writeListing('x', 'Chai Tab', 'a tea stall tab app', null)).toEqual(base)
  })
})
