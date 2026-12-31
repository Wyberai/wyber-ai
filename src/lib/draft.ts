// Try a change, then keep it or go back. The starting point is an ordinary saved version, so it is also in History.
import { restoreVersion } from '@/lib/restore-version'

export interface Draft { snapshotId: string; startedAt: string }
export const draftKey = (projectId: string) => `wyber-draft:${projectId}`

type Files = Record<string, { content?: string }>
const contents = (files: Files) => Object.fromEntries(Object.entries(files).map(([p, v]) => [p, v.content ?? '']))

async function save(projectId: string, label: string, files: Files): Promise<string> {
  const res = await fetch('/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, label, files: contents(files) }) })
  const data = await res.json().catch(() => null) as { snapshot?: { id?: string } } | null
  if (!res.ok || !data?.snapshot?.id) throw new Error('The current version could not be saved, so nothing was changed.')
  return data.snapshot.id
}

export async function startDraft(projectId: string, files: Files): Promise<Draft> {
  if (!Object.keys(files).length) throw new Error('There is nothing to try changes on yet.')
  return { snapshotId: await save(projectId, 'Before trying something', files), startedAt: new Date().toISOString() }
}

/** Saves what is there now, then puts the starting point back. Nothing is changed unless both can be read and saved. */
export async function discardDraft(projectId: string, draft: Draft, files: Files, restore: typeof restoreVersion = restoreVersion): Promise<void> {
  const res = await fetch(`/api/snapshots/${draft.snapshotId}?project_id=${projectId}`)
  const base = await res.json().catch(() => null) as { snapshot?: { files?: Record<string, string> } } | null
  if (!res.ok || !base?.snapshot?.files) throw new Error('The starting point could not be found. Older versions are in History.')
  await save(projectId, 'Thrown-away try', files)
  if (!(await restore(projectId, base.snapshot.files))) throw new Error('The earlier version is on screen but could not be saved. Please try again.')
}
