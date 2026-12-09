import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const world = { user: { id: 'u1' } as { id: string } | null, token: 'gh-token' as string | null }
const asked: string[] = []
let blobs = 0
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: world.user } }) } }),
  createServiceClient: () => ({ from: () => { const q = { select: () => q, eq: (_c: string, id: string) => { asked.push('connection of ' + id); return q }, maybeSingle: async () => ({ data: world.token ? { access_token: world.token } : null }) }; return q } }),
}))
vi.mock('@/lib/github/client', () => ({
  listUserRepos: async () => [{ full_name: 'me/shop', default_branch: 'main' }],
  getOctokit: () => ({ git: {
    getTree: async ({ owner, repo }: { owner: string; repo: string }) => { asked.push(`tree ${owner}/${repo}`); return { data: { tree: [
      { type: 'blob', path: 'package.json', sha: 'p', size: 100 }, { type: 'blob', path: '.env', sha: 'secret', size: 20 }, { type: 'blob', path: 'src/App.tsx', sha: 's', size: 20 },
      { type: 'blob', path: 'src/components/OrderList.tsx', sha: 'a' }, { type: 'blob', path: 'src/components/NewOrder.tsx', sha: 'b' }, { type: 'blob', path: 'src/components/Totals.tsx', sha: 'c' },
    ] } } },
    getBlob: async ({ file_sha }: { file_sha: string }) => { blobs++; asked.push('blob ' + file_sha); return { data: { content: Buffer.from(JSON.stringify({ dependencies: { zod: '1' } })).toString('base64') } } },
  } }),
}))

import { GET, POST } from './route'

const post = async (repos: unknown) => { const r = await POST(new NextRequest('https://x.test/api', { method: 'POST', body: JSON.stringify({ repos }) })); return { status: r.status, body: await r.json() } }
let n = 0
beforeEach(() => { world.user = { id: 'u' + ++n }; world.token = 'gh-token'; asked.length = 0; blobs = 0 })

describe('learning from GitHub', () => {
  it('reads file names and package.json, and no other file', async () => {
    const r = await post(['me/shop'])
    expect(r.status).toBe(200)
    expect(asked.filter(a => a.startsWith('blob'))).toEqual(['blob p'])
    expect(r.body.notes.map((x: { rule: string }) => x.rule)).toEqual(expect.arrayContaining(['Check data shapes with Zod', 'Write TypeScript', 'Name component files like OrderList']))
    expect(JSON.stringify(r.body)).not.toContain('gh-token')
  })
  it('reads only repositories in the person’s own list', async () => {
    const r = await post(['someone-else/private'])
    expect(r.status).toBe(502)
    expect(asked.some(a => a.startsWith('tree'))).toBe(false)
    expect(blobs).toBe(0)
  })
  it('uses only the caller’s connection, and refuses strangers', async () => {
    await GET()
    expect(asked).toContain('connection of u' + n)
    world.user = null
    expect((await GET()).status).toBe(401)
    expect((await post(['me/shop'])).status).toBe(401)
  })
  it('says when GitHub is not connected', async () => {
    world.token = null
    expect(await (await GET()).json()).toEqual({ connected: false, repos: [] })
    expect((await post(['me/shop'])).status).toBe(400)
  })
  it('asks for a choice', async () => {
    expect((await post([])).status).toBe(400)
  })
})
