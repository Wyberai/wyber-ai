import { describe, it, expect } from 'vitest'
import * as C from './vibe-coding-handover-copy'
import { tellsIn } from '../pipeline/slop-gate'
import { PROJECT_FILE_NAMES } from '../project-files/build'
import { SIGNAL_POSTS } from './posts'

const sentences = [...C.INTRO, ...C.SNAPSHOT, ...C.WYBER, ...C.LIMITS, ...C.ITEMS.flatMap(i => [i.title, i.why, i.wyber]), ...C.FAQS.flatMap(f => [f.q, f.a])]
  .flatMap(s => s.split(/(?<=[.?])\s+/))

describe('the vibe coding handover guide', () => {
  it('passes the same slop check we run on built apps', () => {
    const bad = sentences.map(s => ({ s, t: tellsIn(s) })).filter(x => x.t.length)
    expect(bad).toEqual([])
  })

  it('only names files WyberAi really writes', () => {
    const real = new Set<string>([...PROJECT_FILE_NAMES.map(n => n.replace(/\.md$/, '')), 'LAUNCH_CHECKLIST', 'SECURITY', 'BUILD_SCORE'])
    for (const item of C.ITEMS) for (const f of item.files.split(',').map(x => x.trim())) expect(real.has(f), `${f} is not a project file`).toBe(true)
  })

  it('has ten items, as the title promises, and does not state a file count', () => {
    expect(C.ITEMS).toHaveLength(10)
    expect(JSON.stringify(C)).not.toMatch(/\b23\b/)
  })

  it('is registered as a post with a title and description that fit a search result', () => {
    const p = SIGNAL_POSTS.find(x => x.slug === 'vibe-coding-handover-checklist')!
    expect(p.title.length).toBeLessThanOrEqual(62)
    expect(p.excerpt.length).toBeLessThanOrEqual(155)
    expect(p.title.toLowerCase()).toContain('vibe coding')
  })
})
