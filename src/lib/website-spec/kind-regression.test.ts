import { describe, expect, it } from 'vitest'
import { stripBuildInstructions } from '../build-spec/instructions'
import { normalizeCopy, validateCopy } from './copy'
import { DEMOS } from './demo-copy'
import { classifyIntent } from './intents'
import { planWebsite } from './plan'
import { renderWebsite } from './render'

// Live, 29 Nov 2026: this exact prompt was built as an event page ("Register for the kirana store event").
const LIVE = 'create a website for a kirana store with all demo data and great graphics and latest features of js and tailwind'

describe('build instructions never decide what the business is', () => {
  it('the live kirana prompt plans a shop, not an event', () => {
    const spec = planWebsite(LIVE, { seed: 'kirana' })
    expect(spec.brief.intent).toBe('shop')
    expect(spec.seo.schemaType).toBe('GroceryStore')
    expect(spec.sections.map(s => s.id)).not.toContain('agenda')
  })

  it.each([
    ['create a website for a kirana store', 'shop'],
    ['website for my grocery shop with demo products', 'shop'],
    ['Website for a general store in Surat that takes orders on WhatsApp', 'shop'],
    ['Kirana store website selling rice, dal and atta', 'shop'],
    ['A stationery shop near the school gate', 'shop'],
    ['website for my bakery with demo data', 'food'],
    ['Wholesale grocery distributor supplying retailers in bulk', 'catalogue'],
    ['Landing page for billing software for kirana stores', 'product'],
  ])('%s -> %s', (prompt, kind) => {
    expect(classifyIntent(prompt).intent).toBe(kind)
  })

  it.each([
    'a website with demo data',
    'dance studio with a free demo and weekend sessions, register now',
    'website for our company where visitors can register and watch talks',
    'a site for my services with sample content',
  ])('weak words alone never pick event: %s', prompt => {
    expect(classifyIntent(prompt).intent).not.toBe('event')
  })

  it.each([
    'Website for a two-day startup meetup in Pune with talks, demos and a hiring corner',
    'Event registration page for our annual sales kickoff',
    'Website for a developer conference with agenda and speakers',
  ])('real events are still events: %s', prompt => {
    expect(classifyIntent(prompt).intent).toBe('event')
  })

  it('the shop plan accepts valid copy and renders a whole page', () => {
    const spec = planWebsite(LIVE, { seed: 'kirana', facts: { email: 'hello@example.com' } })
    expect(spec.sections.map(s => s.id)).toEqual(['range', 'how', 'about', 'faq', 'visit', 'contact'])
    const dental = DEMOS.find(d => d.key === 'dental')!.copy
    const rice = DEMOS.find(d => d.key === 'rice')!.copy
    const copy = structuredClone({
      ...dental,
      sections: { range: rice.sections.range, how: dental.sections.how, about: dental.sections.about, faq: dental.sections.faq, visit: dental.sections.visit, contact: dental.sections.contact },
    })
    const clean = normalizeCopy(spec, copy)
    expect(validateCopy(spec, clean)).toEqual([])
    const app = renderWebsite(spec, clean).files['src/App.tsx']
    expect(app).toContain(rice.sections.range.title)
    expect(app).not.toMatch(/agenda|Register for/i)
  })

  it('strips instructions and keeps the business, including a real demo class', () => {
    expect(stripBuildInstructions(LIVE)).not.toMatch(/demo|graphics|tailwind/i)
    expect(stripBuildInstructions(LIVE)).toMatch(/kirana store/)
    expect(stripBuildInstructions('Coaching institute offering a free demo class')).toBe('Coaching institute offering a free demo class')
  })
})
