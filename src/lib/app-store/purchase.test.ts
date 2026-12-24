import { describe, expect, it } from 'vitest'
import { APP_STORE_PRICE, unlock, type Action, type Ledger, type Purchase } from './purchase'

function fake(credits: number) {
  const rows = new Map<string, Purchase>()
  const state = { credits, rows }
  const k = (u: string, s: string, a: Action) => `${u}/${s}/${a}`
  const ledger: Ledger = {
    find: async (u, s, a) => rows.get(k(u, s, a)) ?? null,
    claim: async (u, s, a) => { if (rows.has(k(u, s, a))) return false; rows.set(k(u, s, a), { status: 'pending', project_id: null, created_at: new Date().toISOString() }); return true },
    set: async (u, s, a, p) => { rows.set(k(u, s, a), { ...rows.get(k(u, s, a))!, ...p }) },
    drop: async (u, s, a) => { rows.delete(k(u, s, a)) },
    charge: async (_u, n) => (state.credits >= n ? (state.credits -= n) : null),
    refund: async (_u, n) => { state.credits += n },
  }
  return { state, ledger }
}
const make = async () => 'p1'

describe('app store unlock', () => {
  it('charges once, then reopens the same project for free', async () => {
    const { state, ledger } = fake(250)
    expect(await unlock(ledger, 'u', 'a', 'build', make)).toEqual({ ok: true, projectId: 'p1', charged: APP_STORE_PRICE })
    expect(await unlock(ledger, 'u', 'a', 'build', async () => 'p2')).toEqual({ ok: true, projectId: 'p1', charged: 0 })
    expect(state.credits).toBe(150)
  })

  it('refuses when credits are short and records nothing', async () => {
    const { state, ledger } = fake(99)
    expect(await unlock(ledger, 'u', 'a', 'use', make)).toMatchObject({ ok: false, status: 402 })
    expect(state.credits).toBe(99)
    expect(state.rows.size).toBe(0)
  })

  it('returns the credits when delivery fails', async () => {
    const { state, ledger } = fake(100)
    const out = await unlock(ledger, 'u', 'a', 'build', async () => { throw new Error('db down') })
    expect(out).toMatchObject({ ok: false, status: 500 })
    expect(state.credits).toBe(100)
    expect(state.rows.size).toBe(0)
  })

  it('does not charge twice for two clicks at once', async () => {
    const { state, ledger } = fake(500)
    const both = await Promise.all([unlock(ledger, 'u', 'a', 'use', make), unlock(ledger, 'u', 'a', 'use', make)])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(state.credits).toBe(400)
  })

  it('charges the two buttons separately', async () => {
    const { state, ledger } = fake(200)
    await unlock(ledger, 'u', 'a', 'use', async () => null)
    await unlock(ledger, 'u', 'a', 'build', make)
    expect(state.credits).toBe(0)
  })

  it('rebuilds a deleted project without charging again', async () => {
    const { state, ledger } = fake(100)
    await unlock(ledger, 'u', 'a', 'build', make)
    expect(await unlock(ledger, 'u', 'a', 'build', async () => 'p2', async () => false)).toEqual({ ok: true, projectId: 'p2', charged: 0 })
    expect(state.credits).toBe(0)
  })

  it('delivers a paid but unfinished purchase without charging', async () => {
    const { state, ledger } = fake(0)
    state.rows.set('u/a/build', { status: 'charged', project_id: null, created_at: new Date().toISOString() })
    expect(await unlock(ledger, 'u', 'a', 'build', make)).toEqual({ ok: true, projectId: 'p1', charged: 0 })
  })
})
