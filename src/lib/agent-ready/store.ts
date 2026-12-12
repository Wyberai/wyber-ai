// Writing and reading the action list of a published site. It sits in the same storage folder as the page, so it is replaced on every
// publish and removed on unpublish. Writing it is best effort: a problem here must never stop a site from going live.
import { extractActions } from './extract'
import { toolsOf, type Tool } from './tools'
import { ACTIONS_FILE, buildActionManifest, serializeManifest } from './manifest'

type Storage = { from: (bucket: string) => { upload: (path: string, body: string, opts: Record<string, unknown>) => Promise<{ error: unknown }>; download: (path: string) => Promise<{ data: Blob | null }> } }
type Admin = { storage: Storage }

/** The tools this site would offer an assistant: the actions that would really reach the owner. */
export function siteTools(projectId: string, files: Record<string, { content?: string } | string | null | undefined>, connected: boolean): Tool[] {
  try { return toolsOf(buildActionManifest({ projectId, name: '', url: '', actions: extractActions(files), connected })) } catch { return [] }
}

export const actionsPath = (projectId: string) => `${projectId}/${ACTIONS_FILE}`

export async function storeActionList(admin: Admin, p: {
  projectId: string
  name: string
  url: string
  html?: string
  files: Record<string, { content?: string } | string | null | undefined>
  connected: boolean
}): Promise<{ stored: boolean; actions: number }> {
  try {
    const description = p.html?.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,300})["']/i)?.[1]
    const manifest = buildActionManifest({ projectId: p.projectId, name: p.name, url: p.url, description, actions: extractActions(p.files), connected: p.connected })
    const { error } = await admin.storage.from('published-apps').upload(actionsPath(p.projectId), serializeManifest(manifest), { contentType: 'application/json', upsert: true })
    if (error) { console.error('[publish] action list not stored', error); return { stored: false, actions: manifest.actions.length } }
    return { stored: true, actions: manifest.actions.length }
  } catch (e) {
    console.error('[publish] action list failed', e)
    return { stored: false, actions: 0 }
  }
}

export async function readActionList(admin: Admin, projectId: string): Promise<string | null> {
  try {
    const { data } = await admin.storage.from('published-apps').download(actionsPath(projectId))
    return data ? await data.text() : null
  } catch { return null }
}

export const ACTIONS_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' } as const
