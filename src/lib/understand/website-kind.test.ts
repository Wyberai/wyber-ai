import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { classifyIntent, BLUEPRINTS } from '../website-spec/intents'
import { planWebsite } from '../website-spec/plan'
import { understandBriefEnabled, websiteKindFor } from './website-kind'

const reply = (kind: string, evidence: string) => async () => ({
  text: JSON.stringify({ summary: 'A website.', business: 'x', industry: 'x', kind, evidence, audience: '', mainAction: '', buildInstructions: [], mustHave: [], cannotBuild: [], confidence: 0.9, question: null, suggestedProjectType: null }),
  inputTokens: 10, outputTokens: 5,
})

const before = process.env.UNDERSTAND_BRIEF
afterEach(() => { if (before === undefined) delete process.env.UNDERSTAND_BRIEF; else process.env.UNDERSTAND_BRIEF = before })

describe('the website kind from the Understand step', () => {
  it('is off unless switched on', () => {
    delete process.env.UNDERSTAND_BRIEF
    expect(understandBriefEnabled()).toBe(false)
    process.env.UNDERSTAND_BRIEF = 'on'
    expect(understandBriefEnabled()).toBe(true)
  })

  it('replaces the keyword score in the plan', () => {
    const prompt = 'A website for my dance school annual day, with registration and the venue'
    expect(planWebsite(prompt, { seed: 's' }).brief.intent).not.toBe('portfolio')
    const planned = planWebsite(prompt, { seed: 's', kind: 'portfolio' })
    expect(planned.brief.intent).toBe('portfolio')
    expect(planned.brief.confidence).toBe(1)
    expect(planned.brief.goalAction).toBe(BLUEPRINTS.portfolio.goalAction)
  })

  it('changes nothing when no kind is given or the kind is not one we have', () => {
    const prompt = 'A bakery in Pune that sells sourdough and cakes to order'
    const keyword = classifyIntent(prompt)
    expect(classifyIntent(prompt, {}, undefined)).toEqual(keyword)
    expect(classifyIntent(prompt, {}, 'toString' as never)).toEqual(keyword)
  })

  it('still refuses to promise a checkout', () => {
    const brief = classifyIntent('an online store with cart and checkout for handmade soap', {}, 'store')
    expect(brief.intent).toBe('store')
    expect(brief.modules).not.toContain('checkout')
    expect(brief.note).toMatch(/checkout is not built/i)
  })

  it('uses the model answer, and the neutral kind when the model fails, never a keyword guess', async () => {
    const prompt = 'website for our two-day textile expo with speakers and registration'
    expect((await websiteKindFor(prompt, reply('event', 'two-day textile expo'))).kind).toBe('event')
    const failed = await websiteKindFor(prompt, async () => { throw new Error('model down') })
    expect(failed).toMatchObject({ kind: 'local-service', source: 'fallback' })
  })

  it('is asked only by the website build, and is not added to what the build costs', () => {
    const route = readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route.match(/websiteKindFor\(prompt/g)).toHaveLength(1)
    expect(route).toContain('kind: understoodKind')
    expect(route).not.toMatch(/(totalInputTokens|totalOutputTokens) \+= read\./)
  })
})
