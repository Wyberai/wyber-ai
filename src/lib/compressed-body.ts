// Saving sends the whole project in one request. The hosting service refuses a request over 4.5 MB, while a project
// may hold 5 MB of text, so a large project could be imported and then never saved. Code compresses very well, so a
// large save is sent compressed. This file is used in the browser; reading it back is in compressed-body-server.ts.

export const COMPRESSED_HEADER = 'x-wyber-encoding'
/** Below this there is nothing to gain. */
export const COMPRESS_OVER_CHARS = 1_000_000

/** The headers and body for a JSON request, compressed when it is large and the browser can do it. */
export async function jsonRequestBody(value: unknown): Promise<{ headers: Record<string, string>; body: BodyInit }> {
  const json = JSON.stringify(value)
  const plain = { headers: { 'Content-Type': 'application/json' }, body: json }
  if (json.length <= COMPRESS_OVER_CHARS || typeof CompressionStream === 'undefined') return plain
  try {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
    const body = await new Response(stream).blob()
    return { headers: { 'Content-Type': 'application/octet-stream', [COMPRESSED_HEADER]: 'gzip' }, body }
  } catch { return plain }
}
