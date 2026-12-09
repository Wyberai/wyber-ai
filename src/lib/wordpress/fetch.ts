// Reads a live WordPress site through its public REST address, and copies its pictures so the new site does not depend
// on the old one staying up. Every request goes through the guard that refuses private addresses.
import { fetchPublic } from '@/lib/websites/safe-fetch'
import { fromRest, type WpRestItem, type WpSite } from './read'

const MAX_JSON = 4_000_000
const MAX_PICTURE = 2_000_000
export const MAX_PICTURES = 30
const KINDS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }

async function json<T>(address: string): Promise<T> {
  const got = await fetchPublic(address, /json/i, 'application/json', MAX_JSON)
  if (!got.whole) throw new Error('That site is too large to read this way. Use its export file instead.')
  return JSON.parse(got.bytes.toString('utf8')) as T
}

export async function readLiveSite(address: string): Promise<WpSite> {
  const base = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`)
  const root = `${base.origin}${base.pathname.replace(/\/+$/, '')}`
  // "?rest_route=" works even where the pretty /wp-json address is switched off.
  const api = (route: string, query = '') => `${root}/?rest_route=${route}${query}`
  let info: { name?: string; description?: string; namespaces?: string[] }
  try { info = await json(api('/')) } catch (e) {
    if (e instanceof Error && /not public|http\(s\)|port|password/i.test(e.message)) throw e
    throw new Error('This does not look like a WordPress site we can read. In WordPress, use Tools, then Export, and upload that file.')
  }
  if (!info.namespaces?.includes('wp/v2')) throw new Error('This does not look like a WordPress site we can read. Upload its export file instead.')
  const list = async (kind: 'pages' | 'posts') => {
    const got = await json<WpRestItem[]>(api(`/wp/v2/${kind}`, '&per_page=40&_fields=slug,date,title,content,menu_order'))
    return Array.isArray(got) ? got : []
  }
  return fromRest(info, await list('pages'), await list('posts'))
}

export interface Picture { from: string; name: string; type: string; bytes: Buffer }

/** The pictures that could be copied. One that is missing, too large or not a picture is left where it is. */
export async function copyPictures(addresses: string[]): Promise<Picture[]> {
  const out: Picture[] = []
  for (const [i, from] of addresses.slice(0, MAX_PICTURES).entries()) {
    try {
      const got = await fetchPublic(from, /^image\//i, 'image/*', MAX_PICTURE)
      const type = got.type.split(';')[0].trim().toLowerCase()
      if (got.whole && KINDS[type]) out.push({ from, name: `wp-${i + 1}.${KINDS[type]}`, type, bytes: got.bytes })
    } catch { /* keep the old address */ }
  }
  return out
}
