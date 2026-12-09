// Server only: reads a JSON request body that may have been compressed by jsonRequestBody.

import { gunzipSync } from 'node:zlib'
import { COMPRESSED_HEADER } from './compressed-body'

/** The most a body may unpack to. A few kilobytes of gzip can otherwise expand without limit. */
export const MAX_UNPACKED_BYTES = 24 * 1024 * 1024

export async function readJsonBody<T>(req: { headers: Headers; json: () => Promise<unknown>; arrayBuffer: () => Promise<ArrayBuffer> }): Promise<T | null> {
  try {
    if (req.headers.get(COMPRESSED_HEADER) !== 'gzip') return (await req.json()) as T
    const unpacked = gunzipSync(Buffer.from(await req.arrayBuffer()), { maxOutputLength: MAX_UNPACKED_BYTES })
    return JSON.parse(unpacked.toString('utf8')) as T
  } catch { return null }
}
