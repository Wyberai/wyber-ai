import { describe, it, expect, vi, afterEach } from 'vitest'
import { sendPool } from './send-pool'

describe('send pool', () => {
  afterEach(() => { vi.useRealTimers() })

  it('runs no more than the limit at once and finishes them all', async () => {
    vi.useFakeTimers()
    let now = 0, most = 0, finished = 0
    const pool = sendPool({ concurrency: 3, deadline: Date.now() + 60_000 })
    const all = (async () => {
      for (let i = 0; i < 10; i++) await pool.add(async () => { most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 1000)); now--; finished++ })
      await pool.done()
    })()
    await vi.advanceTimersByTimeAsync(10_000)
    await all
    expect(most).toBe(3)
    expect(finished).toBe(10)
  })

  it('says when the time is up', () => {
    vi.useFakeTimers()
    const pool = sendPool({ concurrency: 1, deadline: Date.now() + 1000 })
    expect(pool.late()).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(pool.late()).toBe(true)
  })
})
