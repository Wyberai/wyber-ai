import { describe, it, expect } from 'vitest'
import { BRIEFS, BRIEF_COUNTS } from './briefs'
import { reportMarkdown, runBrief, summarise, type BriefResult } from './nightly'
import { SCORE_TARGET } from '../launch-pack/score'

describe('the fixed set of briefs', () => {
  it('has five of each of the four types, with unique ids', () => {
    expect(BRIEFS).toHaveLength(20)
    expect(BRIEF_COUNTS).toEqual({ website: 5, webapp: 5, saas: 5, mobile: 5 })
    expect(new Set(BRIEFS.map(b => b.id)).size).toBe(20)
  })
  it('holds the cases that went wrong before', () => {
    const all = BRIEFS.map(b => b.prompt.toLowerCase()).join('\n')
    expect(all).toContain('demo data')
    expect(BRIEFS.filter(b => b.prompt.trim().split(/\s+/).length <= 3).length).toBeGreaterThanOrEqual(4)
    expect(all).toMatch(/mera|mari dukan|khata/)
    expect(BRIEFS.some(b => /diagnoses|automatically/.test(b.prompt))).toBe(true)
    expect(BRIEFS.some(b => b.prompt.length > 250)).toBe(true)
  })
  it('contains no real contact details: only reserved test addresses', () => {
    for (const b of BRIEFS) for (const e of b.prompt.match(/[\w.+-]+@[\w.-]+/g) ?? []) expect(e.replace(/\.$/, ''), b.id).toMatch(/\.test$/)
  })
})

describe('running and reporting', () => {
  it('a build that cannot finish is reported with its reason, never as a pass', async () => {
    const r = await runBrief(BRIEFS[0], async () => ({ text: 'not json', inputTokens: 0, outputTokens: 0 }), (() => { let t = 1000; return () => (t += 500) })())
    expect(r.ok).toBe(false)
    expect(r.failure?.length).toBeGreaterThan(0)
    expect(r.ms).toBe(500)
    const rep = summarise([r])
    expect(rep.allFinished).toBe(false)
    expect(rep.allAtTarget).toBe(false)
    expect(rep.byKind.website).toEqual({ builds: 1, finished: 0, avg: null, atTarget: 0 })
  })
  it('the summary counts what finished, averages the scores and only calls it a pass when the result is relevant too', () => {
    const score = (total: number) => ({ total, target: SCORE_TARGET, meets: total >= SCORE_TARGET, groups: [], missing: [] })
    const mk = (id: string, kind: BriefResult['kind'], total: number, relevance: string[] = []): BriefResult => ({ id, kind, ok: true, ms: 1000, score: score(total), fileCount: 40, relevance, notes: [] })
    const rep = summarise([mk('a', 'website', 94), mk('b', 'website', 88), mk('c', 'mobile', 92, ['never mentions what the brief is about']), mk('d', 'saas', 91)])
    expect(rep.byKind.website).toEqual({ builds: 2, finished: 2, avg: 91, atTarget: 1 })
    expect(rep.byKind.mobile.atTarget).toBe(0)
    expect(rep.byKind.saas.atTarget).toBe(1)
    expect(rep.allAtTarget).toBe(false)
    const md = reportMarkdown(rep)
    expect(md).toContain('| website | 2 | 2 | 91 | 1 |')
    expect(md).toContain('never mentions what the brief is about')
    expect(md).toContain('Some did not.')
  })
})
