import { describe, expect, it, vi } from 'vitest'
import type { ModelCall } from '../build-spec/types'
import { runUnderstandShadow, understandShadowEnabled, type ShadowRow } from './shadow'

const reply = JSON.stringify({
  summary: 'A grocery shop website, call 98765 43210.', business: 'kirana store', industry: 'grocery', kind: 'shop', evidence: 'kirana store',
  audience: '', mainAction: '', buildInstructions: [], mustHave: [], cannotBuild: [], confidence: 0.9, question: null, suggestedProjectType: null,
})
const call: ModelCall = async () => ({ text: reply, inputTokens: 1, outputTokens: 1 })
const input = { prompt: 'website for a kirana store', routeProjectType: 'website', projectId: 'p', buildId: 'b', liveKind: 'event' }

describe('shadow mode', () => {
  it('is off unless switched on', () => {
    vi.stubEnv('UNDERSTAND_SHADOW', '')
    expect(understandShadowEnabled()).toBe(false)
    vi.stubEnv('UNDERSTAND_SHADOW', 'on')
    expect(understandShadowEnabled()).toBe(true)
    vi.unstubAllEnvs()
  })
  it('records the disagreement with the live build, without the prompt or phone numbers', async () => {
    const rows: ShadowRow[] = []
    await runUnderstandShadow(input, call, async r => { rows.push(r) })
    expect(rows[0]).toMatchObject({ live_kind: 'event', understood_kind: 'shop', agrees: false, source: 'model' })
    expect(rows[0].summary).toContain('[number]')
    expect(Object.keys(rows[0])).not.toContain('prompt')
  })
  it('never throws, whether the model or the database fails', async () => {
    await expect(runUnderstandShadow(input, async () => { throw new Error('down') }, async () => ({ error: { message: 'no table' } }))).resolves.toBeUndefined()
    await expect(runUnderstandShadow(input, call, async () => { throw new Error('db down') })).resolves.toBeUndefined()
  })
})
