// Snapshots taken for the owner without being asked: before SQL that destroys data, and once a day for projects that opted in.

import { sqlRisks } from '@/lib/sql-safety'
import { takeSnapshot, type Run } from './engine'
import { listSnapshots, saveSnapshot, type StorageLike } from './store'

export type Before = { saved: true; id: string; leftOut: string[] } | { saved: false; reason: string } | null

/** For SQL that would destroy data: copy the data first. Returns null when the SQL is not that kind (nothing is done). */
export async function snapshotBeforeRisky(run: Run, storage: StorageLike, projectId: string, sql: string): Promise<Before> {
  if (!sqlRisks(sql).some(r => r.kind === 'destroys-data')) return null
  try {
    const snap = await takeSnapshot(run, { label: 'Before: ' + sql.replace(/\s+/g, ' ').trim().slice(0, 60), reason: 'before-change' })
    const info = await saveSnapshot(storage, projectId, snap)
    return { saved: true, id: info.id, leftOut: snap.skipped.map(s => s.name) }
  } catch (e) {
    return { saved: false, reason: String(e instanceof Error ? e.message : e).slice(0, 160) }
  }
}

// ---- the daily switch, kept beside the snapshots (no database table) ----
const SETTINGS = 'settings.json'
export interface Settings { daily: boolean }

export async function readSettings(storage: StorageLike, projectId: string): Promise<Settings> {
  const f = await storage.from('data-snapshots').download(`${projectId}/${SETTINGS}`)
  if (!f.data) return { daily: false }
  try { return { daily: JSON.parse(await f.data.text()).daily === true } } catch { return { daily: false } }
}

export async function writeSettings(storage: StorageLike, projectId: string, s: Settings): Promise<boolean> {
  try { await storage.createBucket('data-snapshots', { public: false }) } catch { /* already there */ }
  const b = storage.from('data-snapshots')
  // One overwrite, not remove-then-write: two quick changes can never leave the old value behind.
  const r = await b.upload(`${projectId}/${SETTINGS}`, Buffer.from(JSON.stringify(s)), { contentType: 'application/json', upsert: true })
  return !r.error
}

/** True when the newest daily or manual snapshot is older than `hours` (or there is none). */
export async function dueForDaily(storage: StorageLike, projectId: string, now = Date.now(), hours = 22): Promise<boolean> {
  const list = await listSnapshots(storage, projectId)
  const newest = list[0]
  return !newest || now - new Date(newest.createdAt).getTime() >= hours * 3_600_000
}
