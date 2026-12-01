import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'node:fs'

let store: Record<string, string>
let blocked: boolean
beforeEach(() => {
  vi.resetModules()
  store = {}; blocked = false
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => { if (blocked) throw new Error('blocked'); return store[k] ?? null },
      setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); store[k] = v },
    },
    addEventListener: () => {}, removeEventListener: () => {},
  })
})
const load = () => import('./view-mode')

describe('the chosen view', () => {
  it('is unset until the person picks, then remembered', async () => {
    const { chosenView, setView, VIEW_KEY } = await load()
    expect(chosenView()).toBeNull()
    setView('developer')
    expect(chosenView()).toBe('developer')
    expect(store[VIEW_KEY]).toBe('developer')
  })
  it('ignores anything else in storage', async () => {
    const { chosenView, VIEW_KEY } = await load()
    store[VIEW_KEY] = 'admin'
    expect(chosenView()).toBeNull()
  })
  it('still works for the page when the browser blocks storage', async () => {
    const { chosenView, setView } = await load()
    blocked = true
    setView('simple')
    expect(chosenView()).toBe('simple')
  })
})

describe('the account’s saved view', () => {
  const answer = (mode: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ mode }), { status: ok ? 200 : 401 })))

  it('is brought to this browser, asking only once per page', async () => {
    answer('developer')
    const { syncViewFromAccount, chosenView } = await load()
    await Promise.all([syncViewFromAccount(), syncViewFromAccount()])
    expect(chosenView()).toBe('developer')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('never undoes a choice made while it was being fetched', async () => {
    let release: (r: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(done => { release = done })))
    const { syncViewFromAccount, setView, chosenView } = await load()
    const asking = syncViewFromAccount()
    setView('simple')
    release(new Response(JSON.stringify({ mode: 'developer' })))
    await asking
    expect(chosenView()).toBe('simple')
  })
  it('leaves the browser’s copy alone when signed out or unsure', async () => {
    for (const [mode, ok] of [['developer', false], [null, true], ['admin', true]] as const) {
      vi.resetModules()
      answer(mode, ok)
      const { syncViewFromAccount, chosenView } = await load()
      await syncViewFromAccount()
      expect(chosenView()).toBeNull()
    }
  })
  it('says when a new choice could not be saved, and still applies it here', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    const { chooseViewForAccount, chosenView } = await load()
    expect(await chooseViewForAccount('developer')).toBe(false)
    expect(chosenView()).toBe('developer')
  })
})
