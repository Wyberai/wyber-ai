// Where snapshots are kept: a private storage bucket, one gzip file per snapshot and a small description file beside it.
// No database table is needed. Server only.

import { gunzipSync, gzipSync } from 'node:zlib'
import type { Snapshot } from './engine'

export const BUCKET = 'data-snapshots'
export const KEEP = 20

export interface SnapshotInfo { id: string; createdAt: string; label: string; reason: Snapshot['reason']; tables: number; rows: number; skipped: number; bytes: number }

// The slice of the storage API used here, so it can be tested without a real bucket.
export interface Bucket {
  upload(path: string, body: Buffer, opts: { contentType: string; upsert: boolean }): Promise<{ error: { message: string } | null }>
  download(path: string): Promise<{ data: Blob | null; error: { message: string } | null }>
  list(prefix: string, opts?: { limit?: number }): Promise<{ data: { name: string }[] | null; error: { message: string } | null }>
  remove(paths: string[]): Promise<{ error: { message: string } | null }>
}
export interface StorageLike { createBucket(name: string, opts: { public: boolean }): Promise<unknown>; from(name: string): Bucket }

const ID = /^[0-9]{8}T[0-9]{6}Z-[a-z0-9]{6}$/
export const validId = (id: string): boolean => ID.test(id)
const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
export const newId = (now = new Date(), rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0')): string => `${stamp(now)}-${rand}`
const dir = (projectId: string): string => `${projectId}`

export function describe(id: string, snap: Snapshot, bytes: number): SnapshotInfo {
  return { id, createdAt: snap.createdAt, label: snap.label, reason: snap.reason, tables: snap.tables.length, rows: snap.tables.reduce((n, t) => n + t.rows.length, 0), skipped: snap.skipped.length, bytes }
}

export async function saveSnapshot(storage: StorageLike, projectId: string, snap: Snapshot, now = new Date()): Promise<SnapshotInfo> {
  try { await storage.createBucket(BUCKET, { public: false }) } catch { /* already there */ }
  const b = storage.from(BUCKET)
  const id = newId(now)
  const body = gzipSync(Buffer.from(JSON.stringify(snap)))
  const info = describe(id, snap, body.length)
  const up = await b.upload(`${dir(projectId)}/${id}.json.gz`, body, { contentType: 'application/gzip', upsert: false })
  if (up.error) throw new Error('Could not save the snapshot: ' + up.error.message)
  const meta = await b.upload(`${dir(projectId)}/${id}.meta.json`, Buffer.from(JSON.stringify(info)), { contentType: 'application/json', upsert: false })
  if (meta.error) { await b.remove([`${dir(projectId)}/${id}.json.gz`]); throw new Error('Could not save the snapshot: ' + meta.error.message) }
  await prune(b, projectId)
  return info
}

/** Newest first. A snapshot whose description is unreadable is left out rather than guessed at. */
export async function listSnapshots(storage: StorageLike, projectId: string): Promise<SnapshotInfo[]> {
  const b = storage.from(BUCKET)
  const { data } = await b.list(dir(projectId), { limit: 200 })
  const ids = (data ?? []).map(f => f.name.match(/^(.+)\.meta\.json$/)?.[1]).filter((x): x is string => !!x && validId(x))
  const out: SnapshotInfo[] = []
  for (const id of ids) {
    const f = await b.download(`${dir(projectId)}/${id}.meta.json`)
    if (!f.data) continue
    try { out.push(JSON.parse(await f.data.text()) as SnapshotInfo) } catch { /* skip */ }
  }
  return out.sort((a, b) => b.id.localeCompare(a.id))
}

export async function loadSnapshot(storage: StorageLike, projectId: string, id: string): Promise<Snapshot | null> {
  if (!validId(id)) return null
  const f = await storage.from(BUCKET).download(`${dir(projectId)}/${id}.json.gz`)
  if (!f.data) return null
  try {
    const snap = JSON.parse(gunzipSync(Buffer.from(await f.data.arrayBuffer())).toString('utf8')) as Snapshot
    return snap && snap.version === 1 && Array.isArray(snap.tables) ? snap : null
  } catch { return null }
}

export async function deleteSnapshot(storage: StorageLike, projectId: string, id: string): Promise<boolean> {
  if (!validId(id)) return false
  const r = await storage.from(BUCKET).remove([`${dir(projectId)}/${id}.json.gz`, `${dir(projectId)}/${id}.meta.json`])
  return !r.error
}

/** Keeps the newest KEEP, but never removes a "before restore" snapshot younger than 7 days: that is the way back from a restore. */
async function prune(b: Bucket, projectId: string): Promise<void> {
  const { data } = await b.list(dir(projectId), { limit: 400 })
  const ids = (data ?? []).map(f => f.name.match(/^(.+)\.meta\.json$/)?.[1]).filter((x): x is string => !!x && validId(x)).sort().reverse()
  const old = ids.slice(KEEP)
  const doomed: string[] = []
  for (const id of old) {
    const m = await b.download(`${dir(projectId)}/${id}.meta.json`)
    let info: SnapshotInfo | null = null
    try { info = m.data ? JSON.parse(await m.data.text()) as SnapshotInfo : null } catch { info = null }
    const young = info && info.reason === 'before-restore' && Date.now() - new Date(info.createdAt).getTime() < 7 * 86_400_000
    if (!young) doomed.push(`${dir(projectId)}/${id}.json.gz`, `${dir(projectId)}/${id}.meta.json`)
  }
  if (doomed.length) await b.remove(doomed)
}
