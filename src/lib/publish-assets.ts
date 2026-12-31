// A published page used to load its code and styles from the build server, which does not keep old builds: apps published
// weeks earlier opened blank (31 Dec 2026). The files are now copied into our own storage at publish time.

export interface AssetStore {
  upload(path: string, body: ArrayBuffer, options: { contentType: string; upsert: boolean }): Promise<{ error: { message: string } | null }>
  getPublicUrl(path: string): { data: { publicUrl: string } }
}

const TYPES: Record<string, string> = {
  js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', mp4: 'video/mp4', json: 'application/json',
}
const MAX_FILES = 200

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** File names a built file points at: its own chunks, styles, pictures and fonts, all beside it in assets/. */
function refsIn(text: string): string[] {
  return [...text.matchAll(/["'(](?:\.\/|\/?assets\/)([\w.-]+\.\w+)(?=["')])/g)].map(m => m[1]).filter(n => TYPES[n.split('.').pop()!.toLowerCase()])
}

/**
 * The page with its build files moved into our storage, or the page unchanged when any file named by the page could not be
 * copied: a half-moved page is worse than the old one, and publishing must not fail for this.
 */
export async function keepAssets(store: AssetStore, projectId: string, html: string, baseUrl: string, get: typeof fetch = fetch): Promise<string> {
  const prefix = `${baseUrl}/assets/`
  const named = [...new Set([...html.matchAll(new RegExp(`${escape(prefix)}([\\w.-]+)`, 'g'))].map(m => m[1]))]
  if (!named.length) return html
  const queue = [...named]
  const seen = new Set(queue)
  try {
    for (let i = 0; i < queue.length; i++) {
      if (i >= MAX_FILES) return html
      const name = queue[i]
      const res = await get(prefix + name)
      if (!res.ok) {
        // A name found inside a file may be only a word in a string; a name the page itself asks for must exist.
        if (named.includes(name)) return html
        continue
      }
      const body = await res.arrayBuffer()
      const ext = name.split('.').pop()!.toLowerCase()
      const { error } = await store.upload(`${projectId}/assets/${name}`, body, { contentType: TYPES[ext] ?? 'application/octet-stream', upsert: true })
      if (error) { console.error('[publish] asset not kept:', name, error.message); return html }
      if (ext === 'js' || ext === 'mjs' || ext === 'css') {
        for (const ref of refsIn(new TextDecoder().decode(body))) if (!seen.has(ref)) { seen.add(ref); queue.push(ref) }
      }
    }
    const ours = store.getPublicUrl(`${projectId}/assets/x`).data.publicUrl.replace(/x$/, '')
    return html.split(prefix).join(ours)
  } catch (e) {
    console.error('[publish] assets not kept:', e)
    return html
  }
}
