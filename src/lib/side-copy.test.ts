import { describe, expect, it } from 'vitest'
import { BASE_LABEL, makeSideCopy, sideInfo, writeOriginal } from './side-copy'

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('side copy', () => {
  it('notes where it came from as a saved version of the copy', async () => {
    const sent: string[] = []
    const get = (async (url: string, init?: RequestInit) => {
      sent.push(`${url} ${init?.body ?? ''}`)
      return url.includes('duplicate') ? reply({ project: { id: 'copy1' } }) : reply({ snapshot: { id: 's1' } })
    }) as typeof fetch
    expect(await makeSideCopy('orig1', async () => ({ 'a.ts': { content: 'x' } }), get)).toBe('copy1')
    expect(sent[1]).toContain(`${BASE_LABEL}orig1`)
    expect(await sideInfo('copy1', (async () => reply({ snapshots: [{ id: 's1', label: `${BASE_LABEL}orig1` }] })) as typeof fetch)).toEqual({ originalId: 'orig1', snapshotId: 's1' })
    expect(await sideInfo('plain', (async () => reply({ snapshots: [{ id: 's2', label: 'mine' }] })) as typeof fetch)).toBeNull()
  })

  it('saves the original first, and changes nothing when that fails or someone else got there', async () => {
    const calls: string[] = []
    const failing = (async (url: string) => { calls.push(url); return reply({ error: 'no' }, 500) }) as typeof fetch
    await expect(writeOriginal('o', { a: '1' }, { a: '2' }, 't', failing)).rejects.toThrow()
    expect(calls).toEqual(['/api/snapshots'])
    const stale = (async (url: string) => url === '/api/projects' ? reply({}, 409) : reply({ snapshot: { id: 's' } })) as typeof fetch
    await expect(writeOriginal('o', { a: '1' }, { a: '2' }, 't', stale)).rejects.toThrow('changed while')
  })
})
