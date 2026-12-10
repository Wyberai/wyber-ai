import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const used: Record<string, number> = {}
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async (key: string, max: number) => ({ allowed: (used[key] = (used[key] ?? 0) + 1) <= max }) }))

const FREE = ['analytics/insights', 'assist', 'auto-fix', 'browser-test', 'canvas-chat', 'clone', 'credits/next-feature-suggestions', 'customize',
  'design-guidance', 'figma-import', 'generate-agent', 'generate-canvas', 'generate-flow', 'gtm/enrich', 'gtm/intent', 'gtm/personalize', 'gtm/profile',
  'gtm/score', 'gtm/sequence', 'gtm/ab-tests', 'projects/auto-name', 'reports/analyze', 'safety', 'seo-audit', 'social/draft', 'store-listing', 'store-listing/for-project', 'suggestions', 'video-tools']

describe('free AI helpers have a ceiling', () => {
  it('lets ordinary use through and stops a loop', async () => {
    const { overAiAllowance, AI_PER_HOUR } = await import('./ai-allowance')
    for (let i = 0; i < AI_PER_HOUR; i++) expect(await overAiAllowance('u1')).toBeNull()
    expect((await overAiAllowance('u1'))?.status).toBe(429)
    expect(await overAiAllowance('u2')).toBeNull()
  })
  it.each(FREE)('%s uses it', route => {
    expect(readFileSync(`src/app/api/${route}/route.ts`, 'utf8')).toContain('overAiAllowance(')
  })
})
