// Fetching a finished video so it can be kept with the project (the services' own links stop working after a while).
// The address comes from a service's answer, so it is treated like one typed in: https only, public internet only,
// each redirect checked again, a size limit, and it has to be a video. Server only.

import https from 'node:https'
import { checkServerUrl, publicOnlyLookup } from '@/lib/mcp-client/guarded-fetch'

export const MAX_VIDEO_BYTES = 80 * 1024 * 1024
const TIMEOUT_MS = 45_000

const KINDS: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }

export type Downloaded = { bytes: Buffer; type: string; ext: string }

export async function downloadVideo(raw: string, redirects = 3): Promise<Downloaded> {
  const url = checkServerUrl(raw)
  if (typeof url === 'string') throw new Error(url)
  return new Promise<Downloaded>((resolve, reject) => {
    const request = https.get(url, { lookup: publicOnlyLookup, timeout: TIMEOUT_MS }, incoming => {
      const status = incoming.statusCode ?? 502
      if (status >= 300 && status < 400 && incoming.headers.location) {
        incoming.resume()
        if (redirects <= 0) return reject(new Error('The video link sent us around too many times.'))
        let next: string
        try { next = new URL(incoming.headers.location, url).toString() } catch { return reject(new Error('The video link was not valid.')) }
        return downloadVideo(next, redirects - 1).then(resolve, reject)
      }
      if (status !== 200) { incoming.resume(); return reject(new Error(`The video could not be fetched (${status}).`)) }
      const type = String(incoming.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      const ext = KINDS[type] ?? (type === 'application/octet-stream' || type === 'binary/octet-stream' ? /\.(mp4|webm|mov)(?:\?|$)/i.exec(url.pathname + url.search)?.[1]?.toLowerCase() : undefined)
      if (!ext) { incoming.resume(); return reject(new Error('That link is not a video.')) }
      const declared = Number(incoming.headers['content-length'])
      if (Number.isFinite(declared) && declared > MAX_VIDEO_BYTES) { incoming.resume(); return reject(new Error('That video is too large to keep (over 80 MB).')) }
      const chunks: Buffer[] = []
      let size = 0
      incoming.on('data', (c: Buffer) => { size += c.length; if (size > MAX_VIDEO_BYTES) incoming.destroy(new Error('That video is too large to keep (over 80 MB).')); else chunks.push(c) })
      incoming.on('end', () => resolve({ bytes: Buffer.concat(chunks), type: KINDS[type] ? type : ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4', ext }))
      incoming.on('error', reject)
    })
    request.on('timeout', () => request.destroy(new Error('The video took too long to fetch.')))
    request.on('error', reject)
  })
}
