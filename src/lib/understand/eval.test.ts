import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classifyAppIntent } from '../app-spec/intents'
import { classifyIntent } from '../website-spec/intents'
import { EVAL_CASES } from './eval-cases'
import { KINDS } from './kinds'
import { scoreCases, type Answer } from './score'

// Always: the test set is well formed, and the keyword rules are scored for comparison (free, no model).
// Paid, only on request: UNDERSTAND_EVAL_LIVE=1 with ANTHROPIC_API_KEY set runs the real model over every case and applies the pass bar.
const LIVE = process.env.UNDERSTAND_EVAL_LIVE === '1'

describe('understand test set', () => {
  it('has at least 120 distinct cases, 30 per project type, with allowed kinds only', () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(120)
    expect(new Set(EVAL_CASES.map(c => c[0] + c[1])).size).toBe(EVAL_CASES.length)
    for (const type of Object.keys(KINDS)) expect(EVAL_CASES.filter(c => c[0] === type).length, type).toBeGreaterThanOrEqual(30)
    for (const [type, prompt, kinds] of EVAL_CASES) for (const k of kinds.split('|')) expect(Object.keys(KINDS[type]), prompt).toContain(k)
  })

  it('scores the keyword rules for comparison', () => {
    const answers: Answer[] = EVAL_CASES.map(([type, prompt]) => ({ kind: type === 'website' ? classifyIntent(prompt).intent : classifyAppIntent(prompt).intent }))
    const report = scoreCases(EVAL_CASES, answers)
    console.log('keyword rules (no model):\n' + report.table)
    expect(report.total).toBe(EVAL_CASES.length)
  })

  it.skipIf(!LIVE)('the real model meets the pass bar: 95% right per project type and nothing unrelated', async () => {
    const [{ default: Anthropic }, { cheapModelCall }, { understand }] = await Promise.all([import('@anthropic-ai/sdk'), import('./model-call'), import('./understand')])
    const call = cheapModelCall(new Anthropic())
    const answers: Answer[] = new Array(EVAL_CASES.length)
    let next = 0
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (next < EVAL_CASES.length) {
        const i = next++
        const t0 = Date.now()
        const r = await understand(EVAL_CASES[i][1], EVAL_CASES[i][0], call)
        answers[i] = { kind: r.brief.kind, fallback: r.source === 'fallback' ? r.reason : undefined, ms: Date.now() - t0, inputTokens: r.inputTokens, outputTokens: r.outputTokens }
      }
    }))
    const report = scoreCases(EVAL_CASES, answers)
    console.log('understand step (real model):\n' + report.table)
    if (process.env.UNDERSTAND_EVAL_OUT) fs.writeFileSync(process.env.UNDERSTAND_EVAL_OUT, report.table + '\n')
    for (const t of report.perType) expect(t.rate, t.type).toBeGreaterThanOrEqual(0.95)
    expect(report.unrelated).toEqual([])
  }, 600000)
})
