import { describe, it, expect } from 'vitest'
import { createTtlMemo } from './ttl-memo'

const make = (over: Partial<Parameters<typeof createTtlMemo<string>>[0]> = {}) => {
  let t = 0
  const memo = createTtlMemo<string>({ ttlMs: 10_000, max: 3, keep: v => !v.startsWith('x:'), now: () => t, ...over })
  return { memo, tick: (ms: number) => { t += ms } }
}

describe('ttl memo', () => {
  it('shares one load across a burst of simultaneous visits', async () => {
    const { memo } = make()
    let loads = 0
    const load = async () => { loads++; await new Promise(r => setTimeout(r, 5)); return 'page' }
    const all = await Promise.all(Array.from({ length: 500 }, () => memo.get('a', load)))
    expect(loads).toBe(1)
    expect(new Set(all)).toEqual(new Set(['page']))
  })
  it('serves from memory until the entry expires, then loads again', async () => {
    const { memo, tick } = make()
    let loads = 0
    const load = async () => `v${++loads}`
    expect(await memo.get('a', load)).toBe('v1')
    tick(9_999); expect(await memo.get('a', load)).toBe('v1')
    tick(2); expect(await memo.get('a', load)).toBe('v2')
  })
  it('never keeps a missing or failed answer', async () => {
    const { memo } = make()
    let n = 0
    const load = async () => (++n === 1 ? 'x:missing' : 'page')
    expect(await memo.get('a', load)).toBe('x:missing')
    expect(await memo.get('a', load)).toBe('page')
    expect(memo.size()).toBe(1)
  })
  it('does not remember a load that throws, and the next visit retries', async () => {
    const { memo } = make()
    let n = 0
    await expect(memo.get('a', async () => { if (++n === 1) throw new Error('down'); return 'ok' })).rejects.toThrow('down')
    expect(await memo.get('a', async () => 'ok')).toBe('ok')
  })
  it('holds a bounded number of entries and drops the oldest', async () => {
    const { memo } = make()
    for (const k of ['a', 'b', 'c', 'd']) await memo.get(k, async () => k)
    expect(memo.size()).toBe(3)
    let reloaded = false
    await memo.get('a', async () => { reloaded = true; return 'a' })
    expect(reloaded).toBe(true)
  })
  it('does nothing when switched off', async () => {
    const { memo } = make({ enabled: false })
    let loads = 0
    await memo.get('a', async () => `${++loads}`); await memo.get('a', async () => `${++loads}`)
    expect(loads).toBe(2)
  })
})
