import { describe, expect, it } from 'vitest'
import type { ModelCall } from '../build-spec/types'
import { KINDS, NEUTRAL_KIND, toProjectType } from './kinds'
import { APP_BLUEPRINTS } from '../app-spec/intents'
import { BLUEPRINTS } from '../website-spec/intents'
import { buildUnderstandPrompt, understand, validateBrief } from './understand'
import type { BuildBrief } from './types'

const LIVE = 'create a website for a kirana store with all demo data and great graphics and latest features of js and tailwind'
const good: BuildBrief = {
  summary: 'A website for a neighbourhood grocery shop.', business: 'kirana store', industry: 'grocery retail', kind: 'shop', evidence: 'website for a kirana store',
  audience: 'local families', mainAction: 'order or visit', buildInstructions: ['with all demo data', 'great graphics'], mustHave: [], cannotBuild: [],
  confidence: 0.95, question: null, suggestedProjectType: null,
}
const replies = (...texts: string[]): ModelCall & { calls: number } => {
  const f = (async () => ({ text: texts[Math.min(f.calls++, texts.length - 1)], inputTokens: 10, outputTokens: 5 })) as unknown as ModelCall & { calls: number }
  f.calls = 0
  return f
}

describe('allowed kinds', () => {
  it('match the blueprints the planners can build, so a brief is never unplannable', () => {
    expect(Object.keys(KINDS.website).sort()).toEqual(Object.keys(BLUEPRINTS).sort())
    expect(Object.keys(KINDS.webapp).sort()).toEqual([...Object.keys(APP_BLUEPRINTS), 'other'].sort())
  })
  it('the neutral kind is allowed for every type and is never a specialised website kind', () => {
    for (const [type, kind] of Object.entries(NEUTRAL_KIND)) expect(Object.keys(KINDS[type as keyof typeof KINDS])).toContain(kind)
    expect(NEUTRAL_KIND.website).toBe('local-service')
  })
  it('maps route project types', () => {
    expect(['website', 'saas', 'mobile', 'app', 'webapp', undefined].map(t => toProjectType(t))).toEqual(['website', 'saas', 'mobile', 'webapp', 'webapp', 'webapp'])
  })
})

describe('evidence guard', () => {
  it('accepts a quote about the business', () => {
    expect(validateBrief(good, LIVE, 'website')).toEqual([])
  })
  it('rejects the live mistake: event, proved by "demo data"', () => {
    const bad = { ...good, kind: 'event', evidence: 'all demo data' }
    expect(validateBrief(bad, LIVE, 'website').join()).toMatch(/build instruction/)
  })
  it('rejects a quote from an instruction only the model listed', () => {
    const prompt = 'a salon site, make it feel like a festival'
    const bad = { ...good, kind: 'event', evidence: 'like a festival', buildInstructions: ['make it feel like a festival'] }
    expect(validateBrief(bad, prompt, 'website').join()).toMatch(/build instruction/)
  })
  it('rejects a made-up quote and a specialised kind with none', () => {
    expect(validateBrief({ ...good, evidence: 'register for our event' }, LIVE, 'website').join()).toMatch(/copied exactly/)
    expect(validateBrief({ ...good, evidence: '' }, LIVE, 'website').join()).toMatch(/required/)
  })
  it('ignores case and punctuation, and works for non-English quotes', () => {
    expect(validateBrief({ ...good, evidence: 'Website for a Kirana store!' }, LIVE, 'website')).toEqual([])
    expect(validateBrief({ ...good, evidence: 'किराना दुकान', buildInstructions: [] }, 'मेरी किराना दुकान के लिए वेबसाइट', 'website')).toEqual([])
  })
  it('rejects a kind that does not belong to the project type', () => {
    expect(validateBrief(good, LIVE, 'mobile').join()).toMatch(/kind must be one of/)
  })
})

describe('understand', () => {
  it('returns the model brief', async () => {
    const r = await understand(LIVE, 'website', replies(JSON.stringify(good)))
    expect(r.source).toBe('model')
    expect(r.brief.kind).toBe('shop')
  })
  it('asks once more with the problem, then accepts the corrected reply', async () => {
    const call = replies(JSON.stringify({ ...good, kind: 'event', evidence: 'demo data' }), JSON.stringify(good))
    const r = await understand(LIVE, 'website', call)
    expect(call.calls).toBe(2)
    expect(r.brief.kind).toBe('shop')
    expect(r.inputTokens).toBe(20)
  })
  it('falls back to the neutral kind, never a keyword guess', async () => {
    const r = await understand(LIVE, 'website', replies('not json'))
    expect(r.source).toBe('fallback')
    expect(r.brief.kind).toBe('local-service')
  })
  it('never throws when the model call fails or hangs', async () => {
    const boom: ModelCall = async () => { throw new Error('529 overloaded') }
    expect((await understand(LIVE, 'mobile', boom)).brief.kind).toBe('register')
    const hang: ModelCall = () => new Promise(() => {})
    expect((await understand(LIVE, 'saas', hang, 20)).source).toBe('fallback')
  })
  it('keeps the facts suffix out of the prompt', () => {
    const p = buildUnderstandPrompt(LIVE + '\n\nBusiness facts to use exactly as given: WhatsApp: 919800000000.', 'website')
    expect(p.user).not.toMatch(/919800000000/)
  })
})
