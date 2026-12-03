import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { DEMOS } from '../website-spec/demo-copy'
import { planWebsite, renderWebsite } from '../website-spec'
import { buildLaunchPack } from './index'
import { scoreDoc, scoreProject } from './score'
import { plainHolding, readScoreDoc } from './read-score'

describe('reading the score back', () => {
  const d = DEMOS[0]
  const files = renderWebsite(planWebsite(d.prompt, { seed: d.seed, facts: d.facts }), d.copy).files as Record<string, string>
  const pack = buildLaunchPack({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files })
  const s = scoreProject({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files: { ...files, ...pack } })

  it('round trips what the build wrote: the number, the five groups and what is holding it back', () => {
    const r = readScoreDoc(scoreDoc(s, 'X'))!
    expect(r.total).toBe(s.total)
    expect(r.meets).toBe(s.meets)
    expect(r.groups.map(g => g.label)).toEqual(s.groups.map(g => g.label))
    expect(r.groups.map(g => g.outOf)).toEqual([30, 20, 10, 20, 20])
    expect(r.groups.map(g => g.points)).toEqual(s.groups.map(g => g.earned))
    expect(r.holdingBack.length).toBe(s.missing.length)
  })
  it('reads the file the pack really wrote', () => {
    expect(readScoreDoc(pack['BUILD_SCORE.md'])?.total).toBeGreaterThan(50)
    expect(readScoreDoc(undefined)).toBeNull()
    expect(readScoreDoc('# nothing here')).toBeNull()
  })
  it('puts the owner’s steps in plain words, and keeps wording it does not know', () => {
    expect(plainHolding('Yours to do: Forms tested')).toContain('Send a test message')
    expect(plainHolding('Yours to do: Email that you send is trusted')).toContain('SPF, DKIM')
    expect(plainHolding('Yours to do: Something new')).toBe('Something new')
    expect(plainHolding('Ready to launch: robots.txt: Missing. Add public/robots.txt.')).toContain('robots.txt')
  })
})

describe('the Launch kit card', () => {
  it('shows the same score two ways and is in every security screen', () => {
    const c = readFileSync('src/components/editor/LaunchKitCard.tsx', 'utf8')
    expect(c).toContain('useViewMode')
    expect(c).toContain("plainHolding(h)")
    expect(c).toContain('Open LAUNCH_CHECKLIST.md')
    expect(c).toContain('See the full checklist')
    expect(c).toContain("fetch('/api/launch-pack'")
    expect(readFileSync('src/components/editor/PlainSecurity.tsx', 'utf8')).toContain('<LaunchKitCard />')
    expect(readFileSync('src/components/editor/RightPanel.tsx', 'utf8')).toContain('<LaunchKitCard />')
    expect(readFileSync('src/components/editor/MobileRightPanel.tsx', 'utf8')).toContain('<LaunchKitCard />')
  })
})
