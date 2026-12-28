// Gathers what the concierge may know about one published site, from the files publish wrote. A few seconds of memory, so a busy
// conversation does not read storage three times per message.
import { createTtlMemo } from '@/lib/ttl-memo'
import { snapshotToMarkdown } from '@/lib/seo/static-snapshot'
import { readActionList, readFacts } from '../store'
import type { ActionManifest } from '../manifest'
import type { Facts } from '../facts'
import { buildKnowledge, type Knowledge } from './knowledge'

type Admin = Parameters<typeof readFacts>[0]
export interface Loaded { knowledge: Knowledge; manifest: ActionManifest | null; facts: Facts | null }

const memo = createTtlMemo<Loaded | null>({ ttlMs: 30_000, max: 50, keep: v => v !== null, enabled: process.env.NODE_ENV !== 'test' })

export function loadConcierge(admin: Admin, projectId: string): Promise<Loaded | null> {
  return memo.get(projectId, async () => {
    const [raw, facts, snap] = await Promise.all([
      readActionList(admin, projectId),
      readFacts(admin, projectId),
      (async () => { try { const { data } = await admin.storage.from('published-apps').download(`${projectId}/snapshot.html`); return data ? await data.text() : null } catch { return null } })(),
    ])
    let manifest: ActionManifest | null = null
    try { manifest = raw ? (JSON.parse(raw) as ActionManifest) : null } catch { manifest = null }
    if (!manifest && !facts) return null
    return { manifest, facts, knowledge: buildKnowledge({ name: manifest?.site.name ?? '', url: manifest?.site.url ?? '', facts, manifest, pageMarkdown: snap ? snapshotToMarkdown(snap) : '' }) }
  })
}
