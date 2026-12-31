import { describe, expect, it } from 'vitest'
import { followUp, MAX_ROUNDS, runGoal, type GoalHands } from './goal-loop'

const hands = (checks: (string[] | Error)[], opts: { changes?: boolean[]; stopAfter?: number } = {}) => {
  const sent: string[] = []
  const h: GoalHands = {
    change: async m => { sent.push(m); return opts.changes?.[sent.length - 1] ?? true },
    check: async () => { const c = checks.shift() ?? []; if (c instanceof Error) throw c; return c },
    stopped: () => opts.stopAfter !== undefined && sent.length >= opts.stopAfter,
  }
  return { h, sent }
}
const run = (h: GoalHands) => runGoal('a booking page', h, () => {})

describe('work until it is done', () => {
  it('stops as soon as nothing is missing', async () => {
    const { h, sent } = hands([[]])
    const end = await run(h)
    expect(end).toMatchObject({ running: false, round: 1, ended: 'Done: the check found nothing missing.' })
    expect(sent).toEqual(['a booking page'])
  })

  it('asks again for what is missing, with the whole request', async () => {
    const { h, sent } = hands([['a date picker'], []])
    await run(h)
    expect(sent[1]).toBe(followUp('a booking page', ['a date picker']))
    expect(sent[1]).toContain('a booking page')
  })

  it('never makes more changes than the limit', async () => {
    const { h, sent } = hands([['a'], ['b'], ['c'], ['d']])
    const end = await run(h)
    expect(sent).toHaveLength(MAX_ROUNDS)
    expect(end.ended).toContain('Stopped after')
  })

  it('stops when another try made no difference', async () => {
    const { h, sent } = hands([['a', 'b'], ['b', 'a']])
    await run(h)
    expect(sent).toHaveLength(2)
  })

  it('stops when a request changes nothing, when told to, and when the check fails', async () => {
    expect((await run(hands([], { changes: [false] }).h)).ended).toContain('changed nothing')
    expect((await run(hands([['a']], { stopAfter: 1 }).h)).ended).toBe('Stopped.')
    expect((await run(hands([new Error('Too many checks.')]).h)).ended).toBe('Too many checks.')
  })
})
