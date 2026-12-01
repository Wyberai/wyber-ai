import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { keepPreviousVersion, hasPreviousVersion, restorePreviousVersion } from './publish-history'

function bucket(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial))
  return {
    files,
    download: async (p: string) => (files.has(p) ? { data: { text: async () => files.get(p)! } } : { data: null, error: 'not found' }),
    upload: async (p: string, body: string) => { files.set(p, body); return { error: null } },
    remove: async (paths: string[]) => { paths.forEach(p => files.delete(p)) },
  }
}

describe('keeping the previous published version', () => {
  it('has none after a first publish', async () => {
    const b = bucket()
    await keepPreviousVersion(b, 'p', 'v1')
    expect(await hasPreviousVersion(b, 'p')).toBe(false)
  })
  it('keeps what was live, and publishing the same page again does not lose it', async () => {
    const b = bucket({ 'p/index.html': 'v1' })
    await keepPreviousVersion(b, 'p', 'v2')
    b.files.set('p/index.html', 'v2')
    await keepPreviousVersion(b, 'p', 'v2')
    expect(b.files.get('p/previous.html')).toBe('v1')
  })
  it('never stops a publish when storage fails', async () => {
    const broken = { ...bucket(), download: async () => { throw new Error('storage down') } }
    await expect(keepPreviousVersion(broken, 'p', 'v')).resolves.toBeUndefined()
  })
})

describe('going back', () => {
  it('swaps the two, so it can be undone, and drops the outdated search copy', async () => {
    const b = bucket({ 'p/index.html': 'bad', 'p/previous.html': 'good', 'p/snapshot.html': 'bad copy' })
    expect(await restorePreviousVersion(b, 'p')).toBe(true)
    expect([b.files.get('p/index.html'), b.files.get('p/previous.html'), b.files.has('p/snapshot.html')]).toEqual(['good', 'bad', false])
    await restorePreviousVersion(b, 'p')
    expect(b.files.get('p/index.html')).toBe('bad')
  })
  it('changes nothing when there is no earlier version', async () => {
    const b = bucket({ 'p/index.html': 'v1' })
    expect(await restorePreviousVersion(b, 'p')).toBe(false)
    expect(b.files.get('p/index.html')).toBe('v1')
  })
  it('publishing keeps a copy first, and unpublishing deletes it', () => {
    const route = fs.readFileSync('src/app/api/publish/route.ts', 'utf8')
    expect(route.indexOf('await keepPreviousVersion(')).toBeGreaterThan(-1)
    expect(route.indexOf('await keepPreviousVersion(')).toBeLessThan(route.indexOf('.upload(`${projectId}/index.html`'))
    expect(route).toContain('`${projectId}/previous.html`')
  })
})
