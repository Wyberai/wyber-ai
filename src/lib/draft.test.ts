import { afterEach, describe, expect, it, vi } from 'vitest'
import { discardDraft, startDraft } from './draft'

const answer = (ok: boolean, body: unknown) => ({ ok, json: async () => body }) as Response
const files = { 'a.ts': { content: 'now' } }
const draft = { snapshotId: 's1', startedAt: '' }

describe('trying a change', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('does not start without a saved starting point', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(false, {})))
    await expect(startDraft('p', files)).rejects.toThrow('nothing was changed')
    await expect(startDraft('p', {})).rejects.toThrow('nothing to try')
  })

  it('saves what is there before going back', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(init?.method === 'POST' ? 'save' : 'read')
      return init?.method === 'POST' ? answer(true, { snapshot: { id: 's2' } }) : answer(true, { snapshot: { files: { 'a.ts': 'then' } } })
    }))
    await discardDraft('p', draft, files, async () => { calls.push('restore'); return true })
    expect(calls).toEqual(['read', 'save', 'restore'])
  })

  it('changes nothing when the current version cannot be saved', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => init?.method === 'POST' ? answer(false, {}) : answer(true, { snapshot: { files: {} } })))
    const restore = vi.fn(async () => true)
    await expect(discardDraft('p', draft, files, restore)).rejects.toThrow('nothing was changed')
    expect(restore).not.toHaveBeenCalled()
  })
})
