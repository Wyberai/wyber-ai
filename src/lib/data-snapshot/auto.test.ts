import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { dueForDaily, readSettings, snapshotBeforeRisky, writeSettings } from './auto'
import { listSnapshots, saveSnapshot, type StorageLike } from './store'
import type { Run, Snapshot } from './engine'

let db: PGlite
const run: Run = async sql => (await db.query(sql)).rows as Record<string, unknown>[]
const files = new Map<string, Buffer>()
const storage: StorageLike = {
  createBucket: async () => ({}),
  from: () => ({
    upload: async (p, b, o) => { if (files.has(p) && !o.upsert) return { error: { message: 'exists' } }; files.set(p, b); return { error: null } },
    download: async p => (files.has(p) ? { data: new Blob([new Uint8Array(files.get(p)!)]), error: null } : { data: null, error: { message: 'missing' } }),
    list: async prefix => ({ data: [...files.keys()].filter(k => k.startsWith(prefix + '/')).map(k => ({ name: k.slice(prefix.length + 1) })), error: null }),
    remove: async ps => { for (const p of ps) files.delete(p); return { error: null } },
  }),
}
beforeEach(async () => { files.clear(); db = new PGlite(); await db.exec(`create table t (id int primary key); insert into t values (1),(2)`) })
afterEach(async () => { await db.close() })

describe('snapshot before risky SQL', () => {
  it('does nothing for ordinary SQL', async () => {
    expect(await snapshotBeforeRisky(run, storage, 'p', 'select * from t')).toBeNull()
    expect(await snapshotBeforeRisky(run, storage, 'p', 'alter table t add column x int')).toBeNull()
    expect(files.size).toBe(0)
  })
  it('copies the data first for SQL that destroys it, and names what it was for', async () => {
    const r = await snapshotBeforeRisky(run, storage, 'p', 'drop table t')
    expect(r).toMatchObject({ saved: true })
    const [s] = await listSnapshots(storage, 'p')
    expect(s).toMatchObject({ reason: 'before-change', rows: 2 })
    expect(s.label).toBe('Before: drop table t')
  })
  it('says so, rather than staying quiet, when the copy fails', async () => {
    const broken: Run = async () => { throw new Error('database paused') }
    expect(await snapshotBeforeRisky(broken, storage, 'p', 'truncate t')).toEqual({ saved: false, reason: 'database paused' })
  })
})

describe('the daily switch', () => {
  it('is off until turned on, and can be turned off again', async () => {
    expect(await readSettings(storage, 'p')).toEqual({ daily: false })
    expect(await writeSettings(storage, 'p', { daily: true })).toBe(true)
    expect(await readSettings(storage, 'p')).toEqual({ daily: true })
    expect(await writeSettings(storage, 'p', { daily: false })).toBe(true)
    expect(await readSettings(storage, 'p')).toEqual({ daily: false })
  })
  it('is due when there is no snapshot or the newest is old, and not when it is recent', async () => {
    const now = Date.parse('2026-12-11T12:00:00Z')
    expect(await dueForDaily(storage, 'p', now)).toBe(true)
    const snap = (iso: string): Snapshot => ({ version: 1, createdAt: iso, label: '', reason: 'daily', tables: [], skipped: [] })
    await saveSnapshot(storage, 'p', snap('2026-12-11T01:00:00Z'), new Date('2026-12-11T01:00:00Z'))
    expect(await dueForDaily(storage, 'p', now)).toBe(false)
    expect(await dueForDaily(storage, 'p', now + 20 * 3_600_000)).toBe(true)
  })
})

describe('changing the daily switch twice quickly', () => {
  it('ends with the last value, even when the earlier write is still in flight', async () => {
    await Promise.all([writeSettings(storage, 'q', { daily: true }), writeSettings(storage, 'q', { daily: false })])
    await writeSettings(storage, 'q', { daily: true })
    await writeSettings(storage, 'q', { daily: false })
    expect(await readSettings(storage, 'q')).toEqual({ daily: false })
  })
})
