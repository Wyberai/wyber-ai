import fs from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CAL_LINK, ConsultView } from '@/app/consult/ConsultView'
import { UaeView } from '@/components/consult/UaeView'
import { aedApprox, UAE_BUILDS, UAE_DESCRIPTION, UAE_FAQ_AFTER, UAE_HOURS, UAE_LEDE, UAE_TITLE, uaeFacts, uaeFaqBefore, uaeHoursLive } from './uae-consult'

// The frame, the animated build and the booking embed need the app around them; here they are stand-ins that show what they were given.
vi.mock('@/components/signal/SignalFrame', async () => { const { createElement: h } = await import('react'); return { SignalFrame: ({ children }: { children: never }) => h('main', null, children) } })
vi.mock('@/components/refresh/InkField', () => ({ InkField: () => null }))
vi.mock('@/components/refresh/RfFx', () => ({ RfFx: () => null }))
vi.mock('@/components/refresh/RfNav', () => ({ RfNav: () => null }))
vi.mock('@/components/refresh/RfFooter', () => ({ RfFooter: () => null }))
vi.mock('@/components/signal/Theatre', () => ({ Theatre: () => null }))
vi.mock('@/components/consult/CalEmbed', async () => { const { createElement: h } = await import('react'); return { CalEmbed: ({ base }: { base: string }) => h('iframe', { 'data-base': base }) } })

const html = (props: Parameters<typeof ConsultView>[0]) => renderToStaticMarkup(createElement(ConsultView, props))
const uae = (props: Parameters<typeof UaeView>[0]) => renderToStaticMarkup(createElement(UaeView, props))
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

describe('the UAE page', () => {
  const ae = uae({ hoursLive: true, calLink: 'https://cal.com/example/uae-call' })
  const t = text(ae)

  it('speaks to a UAE visitor in the hero, with the same promises as the shared page', () => {
    expect(t).toContain('Free · 30 minutes · Google Meet · UAE')
    expect(t).toContain('Starting or growing a business in the UAE?')
    for (const promise of ['in writing', '24 hours', 'a fixed price and a delivery date', 'No card. No sales script. No obligation.']) expect(t, promise).toContain(promise)
    expect(UAE_LEDE).toMatch(/fixed price and a delivery date/)
  })

  it('says when calls run, that prices are in US dollars, and that what we build is in English', () => {
    expect(t).toContain('Good to know before you book')
    expect(t).toContain(`Calls run ${UAE_HOURS}`)
    expect(t).toContain('Prices in US dollars, dirham for reference')
    expect(t).toContain('What we build today is in English')
    expect(t).toContain('quote in US dollars')
  })

  it('answers the three UAE questions plainly, including that Arabic is not built yet', () => {
    expect(t).toContain('When can I book?')
    expect(t).toContain('What currency are prices in?')
    expect(t).toContain('Can the app or site be in Arabic?')
    expect(t).toMatch(/Not yet\. What we build today is in English/)
  })

  it('shows UAE examples of what people bring, still one for each kind of project', () => {
    expect(UAE_BUILDS.map(b => b.kind)).toEqual(['SaaS', 'Web app', 'Mobile app', 'Website'])
    for (const b of UAE_BUILDS) expect(t, b.title).toContain(b.title)
    expect(t).not.toContain('A scheduling platform for teams') // the shared page's example is replaced, not repeated
  })

  it('books on the UAE calendar when one is linked, and on the shared one otherwise', () => {
    expect(ae).toContain('data-base="https://cal.com/example/uae-call"')
    expect(uae({ hoursLive: true })).toContain(`data-base="${CAL_LINK}"`)
  })

  it('states the opening hours on the booking section only while they are allowed', () => {
    expect(t).toContain(`Open ${UAE_HOURS}. Times show in your own time zone.`)
    const off = text(uae({ hoursLive: false }))
    expect(off).not.toContain('Gulf time')
    expect(off).not.toContain('When can I book?')
    expect(off).toContain('Times show in your own time zone.')
  })
})

describe('the shared page is unchanged for everyone else', () => {
  const t = text(html({ usd: true }))
  it('says nothing about the UAE, Gulf time, Arabic or opening hours', () => {
    expect(t).not.toMatch(/UAE|Gulf|Arabic|Emirates|Monday to Sunday/i)
    expect(t).not.toContain('Good to know before you book')
  })
  it('keeps its own hero, examples and calendar', () => {
    expect(t).toContain('Tell me your idea in plain English')
    expect(t).toContain('A scheduling platform for teams')
    expect(html({})).toContain(`data-base="${CAL_LINK}"`)
    expect(t).toContain('Free · 30 minutes · Google Meet')
    expect(t).not.toContain('Google Meet · UAE')
  })
})

describe('UAE hours are never promised without a UAE calendar in production', () => {
  it.each([
    [{ VERCEL_ENV: 'production' }, false],
    [{ VERCEL_ENV: 'production', CAL_UAE_LINK: '  ' }, false],
    [{ VERCEL_ENV: 'production', CAL_UAE_LINK: 'https://cal.com/example/uae' }, true],
    [{ VERCEL_ENV: 'preview' }, true],
    [{}, true],
  ])('%j -> %s', (env, expected) => {
    expect(uaeHoursLive(env)).toBe(expected)
  })
  it('lists the hours fact only when allowed, and always shows four cards', () => {
    expect(uaeFacts(true).map(f => f[0])).toContain('Open every day')
    expect(uaeFacts(false).map(f => f[0])).not.toContain('Open every day')
    expect(uaeFacts(true)).toHaveLength(4)
    expect(uaeFacts(false)).toHaveLength(4)
    expect(uaeFaqBefore(false)).toEqual([])
  })
})

describe('the UAE words stay inside what we can say', () => {
  const all = [UAE_TITLE, UAE_DESCRIPTION, UAE_LEDE, UAE_HOURS, JSON.stringify(UAE_BUILDS), JSON.stringify(uaeFacts(true)), JSON.stringify(uaeFaqBefore(true)), JSON.stringify(UAE_FAQ_AFTER)].join(' ')
  it('makes no income, guarantee, availability or location claim', () => {
    expect(all).not.toMatch(/guarantee|24\/7|same day|hundreds|thousands of|\bearn\b|income|revenue|registered in|based in|headquarter|emergent|lovable|replit|bolt\b/i)
  })
  it('charges in US dollars: the dirham appears only as an approximate reference, never another currency', () => {
    expect(all).not.toMatch(/₹|INR|GBP|EUR/)
    expect(all).toContain('charged in US dollars')
  })
  it('converts at the pegged rate and rounds to the nearest 5, so it reads as an estimate', () => {
    expect(aedApprox(199)).toBe('about AED 730')
    expect(aedApprox(399)).toBe('about AED 1,465')
    expect(aedApprox(799)).toBe('about AED 2,935')
  })
  it('the UAE page is not indexed and has its own address and tracking path', () => {
    const page = fs.readFileSync('src/app/uae-consult/page.tsx', 'utf8')
    expect(page).toMatch(/robots: \{ index: false/)
    expect(page).toContain("from '@/components/consult/UaeView'")
    expect(page).toContain("export const dynamic = 'force-dynamic'")
  })
})
