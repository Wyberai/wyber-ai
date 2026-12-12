// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { isPaidPlan, ownerIsPaid } from './plan'
import { readUsage, recordUsage, DAILY_TURNS, DEFAULT_SETTINGS } from './settings'
import { CHEAP_MODEL } from '@/lib/models'

const create = vi.fn()
vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({ messages: { create } }) }))
import { anthropicModel } from './model'

describe('who may have the assistant (pilot)', () => {
  it('is every paid plan and never the free one, nor anything unknown', () => {
    for (const p of ['spark', 'starter', 'builder', 'pro']) expect(isPaidPlan(p)).toBe(true)
    for (const p of ['free', '', 'enterprise', undefined, null, 5, 'toString']) expect(isPaidPlan(p)).toBe(false)
  })
  it('counts a failed lookup as not paid, so an error can only switch it off', async () => {
    const down = { from: () => { throw new Error('db down') } }
    expect(await ownerIsPaid(down, 'u-fail')).toBe(false)
    const row = (plan: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { plan } }) }) }) }) })
    expect(await ownerIsPaid(row('starter'), 'u-1')).toBe(true)
    expect(await ownerIsPaid(row('free'), 'u-2')).toBe(false)
    expect(await ownerIsPaid({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }) }) }, 'u-3')).toBe(false)
  })
  it('keeps a low default and a low ceiling while it is a pilot', () => {
    expect(DEFAULT_SETTINGS.dailyTurns).toBe(50)
    expect(DAILY_TURNS).toEqual({ min: 10, max: 200 })
  })
})

describe('the usage tally', () => {
  const memory = () => { const f = new Map<string, string>(); return { f, admin: { storage: { from: () => ({ upload: async (p: string, b: string) => { f.set(p, b); return { error: null } }, download: async (p: string) => ({ data: f.has(p) ? new Blob([f.get(p)!]) : null }) }) } } } }
  it('adds up within a month and a day, and starts again on a new day and a new month', async () => {
    const { admin } = memory()
    await recordUsage(admin, 'p', { replies: 1, inputTokens: 100, outputTokens: 10 }, new Date('2026-12-12T10:00:00Z'))
    await recordUsage(admin, 'p', { replies: 1, inputTokens: 50, requestsSent: 1 }, new Date('2026-12-12T11:00:00Z'))
    expect(await readUsage(admin, 'p', new Date('2026-12-12T12:00:00Z'))).toMatchObject({ month: '2026-12', replies: 2, inputTokens: 150, outputTokens: 10, requestsSent: 1, today: { day: '2026-12-12', replies: 2 } })
    expect(await readUsage(admin, 'p', new Date('2026-12-13T01:00:00Z'))).toMatchObject({ replies: 2, today: { day: '2026-12-13', replies: 0 } })
    expect(await readUsage(admin, 'p', new Date('2027-01-01T01:00:00Z'))).toMatchObject({ month: '2027-01', replies: 0, inputTokens: 0 })
  })
  it('never breaks a conversation: a broken file or a failing store is ignored', async () => {
    const { admin, f } = memory()
    f.set('p/concierge-usage.json', '{broken')
    expect((await readUsage(admin, 'p')).replies).toBe(0)
    await expect(recordUsage({ storage: { from: () => { throw new Error('down') } } } as never, 'p', { replies: 1 })).resolves.toBeUndefined()
    f.set('p/concierge-usage.json', JSON.stringify({ month: new Date().toISOString().slice(0, 7), replies: -5, inputTokens: 'x' }))
    expect((await readUsage(admin, 'p')).replies).toBe(0)
  })
})

describe('the model call', () => {
  it('uses the cheap approved model with thinking off, asks for the rules to be cached, sends no sampling settings, and reports usage', async () => {
    create.mockResolvedValue({ content: [{ type: 'text', text: 'hi' }, { type: 'tool_use', id: 't', name: 'prepare_request', input: { a: 1 } }], usage: { input_tokens: 2100, output_tokens: 40, cache_read_input_tokens: 1900 } })
    const call = anthropicModel({ ANTHROPIC_API_KEY: 'k' })!
    const out = await call({ system: 'RULES', messages: [{ role: 'user', content: 'x' }], tools: [] as never, maxTokens: 400 })
    const sent = create.mock.calls[0][0]
    expect(sent.model).toBe(CHEAP_MODEL)
    expect(sent.thinking).toEqual({ type: 'disabled' })
    expect(sent.system).toEqual([{ type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } }])
    for (const banned of ['temperature', 'top_p', 'top_k']) expect(sent).not.toHaveProperty(banned)
    expect(out.content).toEqual([{ type: 'text', text: 'hi' }, { type: 'tool_use', id: 't', name: 'prepare_request', input: { a: 1 } }])
    expect(out.usage).toEqual({ input: 2100, output: 40, cacheRead: 1900 })
  })
  it('does not exist without a key', () => { expect(anthropicModel({})).toBeNull() })
})
