// @vitest-environment node
// The first screen of real built websites, swapped for each motion design and compiled with the real libraries.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { planWebsite, renderWebsite } from './website-spec'
import { DEMOS } from './website-spec/demo-copy'
import { HERO_TARGETS, heroOnPage, readElement } from './hero-replace'
import { sectionsOnPage, swapSection, addBlock } from './design-blocks'
import { POST } from '@/app/api/web-bundle/route'

const build = async (files: Record<string, string>) => (await (await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'p' }) }))).json()) as { error?: string }
const sites = DEMOS.map(d => renderWebsite(planWebsite(d.prompt, { seed: d.seed, facts: d.facts }), d.copy).files)

describe('reading a tag', () => {
  it('keeps braces and quotes inside values together', () => {
    const el = readElement('<HeroCentered headline={c.h} onCta={() => go("#a > b")} media={<img src="x.jpg" />} reveal />', 'HeroCentered')
    expect(el?.attrs).toEqual({ headline: 'c.h', onCta: '() => go("#a > b")', media: '<img src="x.jpg" />', reveal: 'true' })
  })
})

describe('making a built website immersive', () => {
  it('finds the first screen on the built demo sites', () => {
    const found = sites.map(f => heroOnPage(f['src/App.tsx'])).filter(Boolean)
    expect(found.length).toBeGreaterThan(0)
  })
  it('swaps it for every motion design and the site still builds', async () => {
    let swapped = 0
    for (const files of sites) {
      const current = heroOnPage(files['src/App.tsx'])
      if (!current) continue
      const placed = sectionsOnPage(files).find(p => p.option.id === current)!
      for (const target of HERO_TARGETS) {
        const r = swapSection(files, placed.file, current, target)
        expect(r.ok, `${current} to ${target}`).toBe(true)
        if (!r.ok) continue
        const next = { ...files, ...r.written }
        expect((await build(next)).error, `${current} to ${target}`).toBeFalsy()
        swapped++
        // and from one motion design to another
        const again = swapSection(next, placed.file, target, target === 'VideoHero' ? 'CinematicHero' : 'VideoHero')
        expect(again.ok).toBe(true)
        if (again.ok) expect((await build({ ...next, ...again.written })).error).toBeFalsy()
      }
    }
    expect(swapped).toBeGreaterThanOrEqual(HERO_TARGETS.length)
  }, 180_000)
  it('adds motion sections to a built site and it still builds', async () => {
    let files = sites[0]
    for (const id of ['StackingCards', 'PricingSwitch', 'ReviewRiver', 'CountStats', 'OtpInput']) {
      const r = addBlock(files, id, { topic: 'Spoke & Chain "repairs"' })
      expect(r.ok, id + (r.ok ? '' : r.reason)).toBe(true)
      if (r.ok) files = { ...files, ...r.written }
    }
    expect((await build(files)).error).toBeFalsy()
  }, 60_000)
})
