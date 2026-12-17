import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { jsonRequestBody, COMPRESSED_HEADER, COMPRESS_OVER_CHARS } from './compressed-body'
import { readJsonBody, MAX_UNPACKED_BYTES } from './compressed-body-server'

const request = (sent: { headers: Record<string, string>; body: BodyInit }) => new Request('https://x.test/a', { method: 'PATCH', headers: sent.headers, body: sent.body })

describe('large saves', () => {
  it('leaves a small request as plain JSON', async () => {
    const sent = await jsonRequestBody({ projectId: 'p', files: {} })
    expect(sent.headers[COMPRESSED_HEADER]).toBeUndefined()
    expect(await readJsonBody(request(sent))).toEqual({ projectId: 'p', files: {} })
  })
  it('sends a project too big for the hosting limit well under it, and gets it back exactly', async () => {
    const files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`src/f${i}.ts`, { content: `export const value${i} = 'ನಮಸ್ಕಾರ'\n`.repeat(4000) }]))
    const value = { projectId: 'p', files }
    expect(Buffer.byteLength(JSON.stringify(value))).toBeGreaterThan(4.5 * 1024 * 1024)
    const sent = await jsonRequestBody(value)
    expect(sent.headers[COMPRESSED_HEADER]).toBe('gzip')
    expect((sent.body as Blob).size).toBeLessThan(1024 * 1024)
    expect(await readJsonBody(request(sent))).toEqual(value)
    expect(JSON.stringify(value).length).toBeGreaterThan(COMPRESS_OVER_CHARS)
  })
  it('refuses a body that unpacks past the limit, or is damaged', async () => {
    const bomb = gzipSync(Buffer.alloc(MAX_UNPACKED_BYTES + 1024, 32))
    expect(await readJsonBody(request({ headers: { [COMPRESSED_HEADER]: 'gzip' }, body: bomb }))).toBeNull()
    expect(await readJsonBody(request({ headers: { [COMPRESSED_HEADER]: 'gzip' }, body: 'not gzip' }))).toBeNull()
    expect(await readJsonBody(request({ headers: {}, body: '{broken' }))).toBeNull()
  })
  it('is used by every save of project files, and by the server that receives them', () => {
    const read = (p: string) => fs.readFileSync(p, 'utf8')
    expect(read('src/lib/persist-project.ts')).toContain('await jsonRequestBody(')
    expect(read('src/components/editor/ChatPanel.tsx').match(/await jsonRequestBody\(/g)).toHaveLength(2)
    const route = read('src/app/api/projects/route.ts')
    expect(route).toContain('readJsonBody<')
    // Reading the body happens only after the sign-in check.
    expect(route.indexOf('readJsonBody<')).toBeGreaterThan(route.indexOf("if (!user) return NextResponse.json({ error: 'Unauthorized' }"))
  })
})
