// Pictures for the editor preview, fetched after the app is already on screen.
//
// The preview used to wait for every picture before showing anything, which was minutes when the picture service was slow. Now it builds
// at once with whatever pictures exist and these are fetched behind it, in up to four parallel groups; each group that lands is
// announced so the preview can rebuild with it. Kept outside the component so a second mount or a rebuild never asks twice for a
// picture that is already being made (each one made can be charged).

import type { PictureReason } from '@/lib/picture-status'

export interface Directive { token: string; prompt: string; ratio: string }

const GROUPS = 4
const ROUNDS = 4

interface ProjectPictures {
  urls: Record<string, string>
  pending: Set<string>
  failed: Set<string>
  reason: PictureReason | null
  listeners: Set<(arrived: boolean) => void>
}

const projects = new Map<string, ProjectPictures>()

function of(projectId: string): ProjectPictures {
  let p = projects.get(projectId)
  if (!p) projects.set(projectId, (p = { urls: {}, pending: new Set(), failed: new Set(), reason: null, listeners: new Set() }))
  return p
}

async function ask(projectId: string, directives: Directive[], cachedOnly: boolean) {
  const res = await fetch('/api/images/resolve-directives', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, directives, ...(cachedOnly ? { cachedOnly: true } : {}) }),
  })
  const data = await res.json()
  const urls: Record<string, string> = {}
  for (const [token, url] of Object.entries(data?.urls ?? {})) if (typeof url === 'string' && url) urls[token] = url
  return { ok: res.ok, urls, reason: data?.reason as string | undefined }
}

/** Every picture already made, by token. Looks up unknown ones without making or charging anything. */
export async function picturesNow(projectId: string, directives: Directive[]): Promise<Record<string, string>> {
  const p = of(projectId)
  const unknown = directives.filter(d => !p.urls[d.token] && !p.pending.has(d.token))
  if (unknown.length) {
    try { Object.assign(p.urls, (await ask(projectId, unknown, true)).urls) } catch { /* build without them */ }
  }
  return { ...p.urls }
}

async function makeGroup(projectId: string, group: Directive[]) {
  const p = of(projectId)
  let wanted = group
  let reason: PictureReason = 'failed'
  try {
    // The server answers before its time limit with what is ready; ask again for the rest, as long as more keeps arriving.
    for (let round = 0; round < ROUNDS && wanted.length; round++) {
      const got = await ask(projectId, wanted, false)
      const left = wanted.filter(d => !got.urls[d.token])
      const arrived = left.length < wanted.length
      Object.assign(p.urls, got.urls)
      for (const d of wanted) if (got.urls[d.token]) p.pending.delete(d.token)
      if (got.reason === 'not-configured' || got.reason === 'busy') reason = got.reason
      wanted = left
      if (arrived) p.listeners.forEach(fn => fn(true))
      if (got.reason !== 'unfinished' || !arrived) break
    }
  } catch { /* counted as failed below */ }
  if (!wanted.length) return
  p.reason = reason
  for (const d of wanted) { p.pending.delete(d.token); p.failed.add(d.token) }
  p.listeners.forEach(fn => fn(false))
}

/** Start making the pictures that do not exist yet. Ones that failed are left alone until retryPictures. */
export function makePictures(projectId: string, directives: Directive[]): void {
  const p = of(projectId)
  const todo = directives.filter(d => !p.urls[d.token] && !p.pending.has(d.token) && !p.failed.has(d.token))
  if (!todo.length) return
  todo.forEach(d => p.pending.add(d.token))
  const size = Math.ceil(todo.length / GROUPS)
  for (let i = 0; i < todo.length; i += size) void makeGroup(projectId, todo.slice(i, i + size))
}

/** The person pressed Rebuild: try the failed ones again. */
export function retryPictures(projectId: string): void {
  const p = of(projectId)
  p.failed.clear()
  p.reason = null
}

export function pictureProgress(projectId: string, tokens: string[]) {
  const p = of(projectId)
  return {
    making: tokens.filter(t => p.pending.has(t)).length,
    missing: tokens.filter(t => !p.urls[t]).length,
    reason: p.reason,
  }
}

export function onPictures(projectId: string, fn: (arrived: boolean) => void): () => void {
  const p = of(projectId)
  p.listeners.add(fn)
  return () => { p.listeners.delete(fn) }
}
