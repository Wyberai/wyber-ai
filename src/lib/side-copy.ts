// A side copy: a second project made from this one, to change freely, then bring back. The copy remembers where it came
// from and how it started as an ordinary saved version, so no database change is needed. Code only, not the app's data.
import type { Files } from '@/lib/merge-files'
import { jsonRequestBody } from '@/lib/compressed-body'

export const BASE_LABEL = 'side-base:'
type Stored = Record<string, string | { content?: string }>

export const contentsOf = (files: Stored): Files => Object.fromEntries(Object.entries(files).map(([p, v]) => [p, typeof v === 'string' ? v : v?.content ?? '']))

export interface SideInfo { originalId: string; snapshotId: string }

async function json(res: Response, failure: string) {
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw new Error((data as { error?: string } | null)?.error || failure)
  return data
}

/** Null when this project is not a side copy. */
export async function sideInfo(projectId: string, get: typeof fetch = fetch): Promise<SideInfo | null> {
  const res = await get(`/api/snapshots?project_id=${encodeURIComponent(projectId)}&side=1`)
  const data = await res.json().catch(() => null) as { snapshots?: { id: string; label: string }[] } | null
  const found = data?.snapshots?.find(s => s.label?.startsWith(BASE_LABEL))
  return found ? { originalId: found.label.slice(BASE_LABEL.length), snapshotId: found.id } : null
}

/** What the copy is compared against next time: itself as it was when made, or when last brought back. The newest one counts. */
export async function saveBase(copyId: string, originalId: string, files: Files, failure: string, get: typeof fetch = fetch): Promise<void> {
  await json(await get('/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: copyId, label: BASE_LABEL + originalId, files }) }), failure)
}

export async function makeSideCopy(projectId: string, readFiles: (id: string) => Promise<Stored>, get: typeof fetch = fetch): Promise<string> {
  const made = await json(await get('/api/projects/duplicate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) }), 'The copy could not be made.')
  const copyId = (made as { project: { id: string } }).project.id
  await saveBase(copyId, projectId, contentsOf(await readFiles(copyId)), 'The copy was made, but cannot be brought back later.', get)
  return copyId
}

export async function baseFiles(copyId: string, info: SideInfo, get: typeof fetch = fetch): Promise<Files> {
  const data = await json(await get(`/api/snapshots/${info.snapshotId}?project_id=${copyId}`), 'The starting point could not be read.') as { snapshot: { files: Stored } }
  return contentsOf(data.snapshot.files)
}

/** Saves the original as it is to its History, then writes the merged files. Refused if it changed since it was read. */
export async function writeOriginal(originalId: string, before: Files, after: Files, updatedAt: string | undefined, get: typeof fetch = fetch): Promise<void> {
  await json(await get('/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: originalId, label: 'Before bringing in a side copy', files: before }) }), 'The original could not be saved first, so nothing was changed.')
  const language = (p: string) => /\.tsx?$/.test(p) ? 'typescript' : /\.jsx?$/.test(p) ? 'javascript' : /\.css$/.test(p) ? 'css' : /\.json$/.test(p) ? 'json' : /\.html$/.test(p) ? 'html' : 'plaintext'
  const files = Object.fromEntries(Object.entries(after).map(([path, content]) => [path, { path, content, language: language(path) }]))
  const res = await get('/api/projects', { method: 'PATCH', ...(await jsonRequestBody({ projectId: originalId, files, userId: 'auto', expectedUpdatedAt: updatedAt })) })
  if (res.status === 409) throw new Error('The original changed while you were looking. Nothing was changed. Try again.')
  if (!res.ok) throw new Error('The original could not be saved. Nothing was changed.')
}
