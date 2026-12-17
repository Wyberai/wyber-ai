// The browser side of "build the companion app": ask once (the build that follows uses credits), create it, and open it with the first request ready.
import { KIND_WORDS, type CompanionKind } from './companion'

export async function makeCompanion(sourceProjectId: string, sourceName: string, kind: CompanionKind, typed?: string): Promise<string | null> {
  const res = await fetch('/api/projects/companion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceProjectId, kind }) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) return data.error || `Could not create the ${KIND_WORDS[kind]} for ${sourceName}.`
  sessionStorage.setItem(`wyber_prompt_${data.projectId}`, typed ? `${typed}\n\n${data.prompt}` : data.prompt)
  window.location.assign(`/project/${data.projectId}?type=${kind}`)
  return null
}

export const companionConfirm = (name: string, kind: CompanionKind) =>
  `Build the ${KIND_WORDS[kind]} for "${name}"?\n\nIt will start with what we know about "${name}" (its records, screens, colours and your notes) and the same database if one is connected. The build uses credits like any new build.`
