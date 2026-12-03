// The real nightly run. SKIPPED unless SCORE_BRIEFS=1 and ANTHROPIC_API_KEY are set, so the normal test run never calls a model or spends anything.
//   npm run score:briefs                 builds all 20 briefs with the real builders and writes verify-out/nightly-<date>.md
//   SCORE_ONLY=website npm run score:briefs   one type only
// It builds the way production does (the same builders, the same switches below), uses the code model from src/lib/credits.ts, and prints the
// report. It never touches the database or a real project.
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import Anthropic from '@anthropic-ai/sdk'
import { MODEL_IDS } from '../credits'
import { runAll, reportMarkdown } from './nightly'

const live = process.env.SCORE_BRIEFS === '1' && !!process.env.ANTHROPIC_API_KEY

describe.skipIf(!live)('nightly build score (live, spends model credits)', () => {
  it('builds the fixed briefs and writes the report', async () => {
    // The switches the production pipeline runs with.
    for (const k of ['LAUNCH_PACK', 'SLOP_GATE', 'REFERENCE_PLAYBOOK', 'PIPELINE_V2']) process.env[k] = 'on'
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
    const write = async (system: string, user: string) => {
      const m = await client.messages.create({ model: MODEL_IDS.default, max_tokens: 10000, system, messages: [{ role: 'user', content: user }] })
      return { text: m.content.map(b => (b.type === 'text' ? b.text : '')).join(''), inputTokens: m.usage.input_tokens ?? 0, outputTokens: m.usage.output_tokens ?? 0 }
    }
    const only = process.env.SCORE_ONLY
    const rep = await runAll(write, { only: b => !only || b.kind === only, onResult: r => console.log(`${r.id}: ${r.ok ? r.score?.total : 'did not finish: ' + r.failure}`) })
    mkdirSync('verify-out', { recursive: true })
    const md = reportMarkdown(rep)
    writeFileSync(`verify-out/nightly-${rep.startedAt.slice(0, 10)}.md`, md)
    console.log('\n' + md)
    expect(rep.results.length).toBeGreaterThan(0)
  }, 3_600_000)
})
