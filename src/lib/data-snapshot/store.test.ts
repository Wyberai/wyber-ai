import { describe, expect, it } from 'vitest'
import { KEEP, deleteSnapshot, listSnapshots, loadSnapshot, newId, saveSnapshot, validId, type StorageLike } from './store'
import type { Snapshot } from './engine'

function memoryStorage(): StorageLike & { files: Map<string, Buffer>; failOn?: string } {
  const files = new Map<string, Buffer>()
  const api: StorageLike & { files: Map<string, Buffer>; failOn?: string } = {
    files,
    createBucket: async () => ({}),
    from: () => ({
      upload: async (path, body) => { if (api.failOn && path.endsWith(api.failOn)) return { error: { message: 'disk full' } }; files.set(path, body); return { error: null } },
      download: async path => (files.has(path) ? { data: new Blob([new Uint8Array(files.get(path)!)]), error: null } : { data: null, error: { message: 'missing' } }),
      list: async prefix => ({ data: [...files.keys()].filter(k => k.startsWith(prefix + '/')).map(k => ({ name: k.slice(prefix.length + 1) })), error: null }),
      remove: async paths => { for (const p of paths) files.delete(p); return { error: null } },
    }),
  }
  return api
}
const snap = (n = 2, reason: Snapshot['reason'] = 'manual', createdAt = new Date().toISOString()): Snapshot => ({ version: 1, createdAt, label: 'x', reason, skipped: [], tables: [{ meta: { name: 't', columns: [], pk: [], refs: [] }, rows: Array.from({ length: n }, (_, i) => `{"id":${i}}`) }] })

describe('snapshot store', () => {
  it('saves, lists newest first, and loads back exactly what was saved', async () => {
    const st = memoryStorage()
    const a = await saveSnapshot(st, 'p1', snap(2), new Date('2026-12-11T10:00:00Z'))
    const b = await saveSnapshot(st, 'p1', snap(5), new Date('2026-12-11T11:00:00Z'))
    const list = await listSnapshots(st, 'p1')
    expect(list.map(s => s.id)).toEqual([b.id, a.id])
    expect(list[0]).toMatchObject({ tables: 1, rows: 5, reason: 'manual' })
    expect((await loadSnapshot(st, 'p1', a.id))?.tables[0].rows).toHaveLength(2)
  })
  it('keeps projects apart', async () => {
    const st = memoryStorage()
    const a = await saveSnapshot(st, 'p1', snap())
    expect(await listSnapshots(st, 'p2')).toEqual([])
    expect(await loadSnapshot(st, 'p2', a.id)).toBeNull()
  })
  it('refuses ids that are not ours, so a path can never be built from user input', async () => {
    const st = memoryStorage()
    expect(validId('../../etc/passwd')).toBe(false)
    expect(await loadSnapshot(st, 'p1', '../x')).toBeNull()
    expect(await deleteSnapshot(st, 'p1', 'a/b')).toBe(false)
    expect(validId(newId())).toBe(true)
  })
  it('leaves nothing half-saved when the description cannot be written', async () => {
    const st = memoryStorage(); st.failOn = '.meta.json'
    await expect(saveSnapshot(st, 'p1', snap())).rejects.toThrow(/Could not save/)
    expect(st.files.size).toBe(0)
  })
  it('deletes both files of a snapshot', async () => {
    const st = memoryStorage()
    const a = await saveSnapshot(st, 'p1', snap())
    expect(await deleteSnapshot(st, 'p1', a.id)).toBe(true)
    expect(st.files.size).toBe(0)
  })
  it('keeps the newest 20 but protects a recent before-restore snapshot from pruning', async () => {
    const st = memoryStorage()
    const protectedOne = await saveSnapshot(st, 'p1', snap(1, 'before-restore'), new Date(Date.now() - 3 * 3_600_000))
    for (let i = 0; i < KEEP + 3; i++) await saveSnapshot(st, 'p1', snap(1), new Date(Date.now() - (2 - i * 0.01) * 3_600_000 + i * 1000))
    const ids = (await listSnapshots(st, 'p1')).map(s => s.id)
    expect(ids).toContain(protectedOne.id)
    expect(ids.length).toBeLessThanOrEqual(KEEP + 1)
  })
})
