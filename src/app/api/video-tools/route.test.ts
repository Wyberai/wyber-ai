import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FakeDb } from '@/test-utils/fake-db'

let user: { id: string } | null
let db: FakeDb
let mayEdit: boolean
let keyVerdict: 'yes' | 'no' | 'unchecked'
let started: { key: string; model: string; prompt: string }[]
let uploads: { path: string; type: string }[]
let creditCalls: number

vi.mock('@/lib/ai-allowance', () => ({ overAiAllowance: async () => null }))
vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({}) }))
vi.mock('@/lib/understand/model-call', () => ({ cheapModelCall: () => async () => ({ text: 'A slow shot of warm bread coming out of a stone oven at dawn, soft window light.', inputTokens: 1, outputTokens: 1 }) }))
vi.mock('@/lib/secrets-crypto', () => ({ encrypt: (s: string) => 'enc:' + s, decrypt: (s: string) => s.replace(/^enc:/, '') }))
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => mayEdit }))
vi.mock('@/lib/video-tools/providers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/video-tools/providers')>('@/lib/video-tools/providers')
  return {
    ...actual,
    checkKey: async () => keyVerdict,
    startVideo: async (_p: string, key: string, model: string, prompt: string) => { started.push({ key, model, prompt }); return { handle: 'job12345' } },
    checkVideo: async () => ({ state: 'done', url: 'https://replicate.delivery/out.mp4' }),
  }
})
vi.mock('@/lib/video-tools/download', () => ({ downloadVideo: async () => ({ bytes: Buffer.from('video'), type: 'video/mp4', ext: 'mp4' }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createServiceClient: () => db,
  createAdminClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { name: 'Pune Crumb Corner', first_prompt: 'A bakery site', files: {} } }) }) }) }),
    rpc: async () => { creditCalls++; return { data: null, error: null } },
    storage: { from: () => ({ upload: async (path: string, _b: Buffer, o: { contentType: string }) => { uploads.push({ path, type: o.contentType }); return { error: null } }, getPublicUrl: (p: string) => ({ data: { publicUrl: 'https://store.example.com/' + p } }) }) },
  }),
}))

import { GET, POST } from './route'

const post = (body: Record<string, unknown>) => POST(new NextRequest('http://t/api/video-tools', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => {
  user = { id: 'u1' }; mayEdit = true; keyVerdict = 'yes'; started = []; uploads = []; creditCalls = 0
  db = new FakeDb({ user_mcp_connections: [
    { id: 'c-rep', user_id: 'u1', name: 'Replicate', url: 'https://api.replicate.com/', token_encrypted: 'enc:r8_secretkey1' },
    { id: 'c-mcp', user_id: 'u1', name: 'My tool', url: 'https://mcp.example.com/mcp', token_encrypted: null },
    { id: 'c-other', user_id: 'u2', name: 'Replicate', url: 'https://api.replicate.com/', token_encrypted: 'enc:r8_theirs' },
  ] })
})

describe('/api/video-tools', () => {
  it('needs a signed-in person', async () => {
    user = null
    expect((await GET()).status).toBe(401)
    expect((await post({ action: 'suggest', projectId: 'p1' })).status).toBe(401)
  })

  it('lists only the caller\'s tools, saying which is a service and which an MCP server, never a key', async () => {
    const body = await (await GET()).json()
    expect(body.tools).toEqual([{ id: 'c-rep', name: 'Replicate', kind: 'api', provider: 'replicate' }, { id: 'c-mcp', name: 'My tool', kind: 'mcp', provider: null }])
    expect(JSON.stringify(body)).not.toContain('secretkey')
  })

  it('saves a key encrypted, checks it first, and keeps one key per service', async () => {
    keyVerdict = 'no'
    expect((await post({ action: 'add_api', provider: 'luma', key: 'luma-badbadbad' })).status).toBe(400)
    expect(db.writes()).toHaveLength(0)
    keyVerdict = 'yes'
    const ok = await post({ action: 'add_api', provider: 'luma', key: 'luma-goodgood1' })
    expect(ok.status).toBe(200)
    expect(JSON.stringify(await ok.json())).not.toContain('goodgood')
    expect(db.rows('user_mcp_connections').find(r => r.url === 'https://api.lumalabs.ai/')?.token_encrypted).toBe('enc:luma-goodgood1')
    await post({ action: 'add_api', provider: 'replicate', key: 'r8_replacement1' })
    expect(db.rows('user_mcp_connections').filter(r => r.user_id === 'u1' && r.url === 'https://api.replicate.com/')).toHaveLength(1)
    expect(db.rows('user_mcp_connections').find(r => r.id === 'c-other')?.token_encrypted).toBe('enc:r8_theirs')
  })
  it('refuses keys that cannot be real', async () => {
    expect((await post({ action: 'add_api', provider: 'replicate', key: 'short' })).status).toBe(400)
    expect((await post({ action: 'add_api', provider: 'replicate', key: 'has a space in it ok' })).status).toBe(400)
    expect((await post({ action: 'add_api', provider: 'nope', key: 'r8_whatever1' })).status).toBe(400)
  })

  it('writes a command for the project', async () => {
    const r = await post({ action: 'suggest', projectId: 'p1' })
    expect((await r.json()).command).toContain('bread')
    mayEdit = false
    expect((await post({ action: 'suggest', projectId: 'p1' })).status).toBe(404)
  })

  it('creates a video with the caller\'s own key, using the command they approved, and charges no credits', async () => {
    const r = await post({ action: 'create', projectId: 'p1', id: 'c-rep', command: 'Warm bread at dawn', model: 'minimax/video-01' })
    expect(await r.json()).toEqual({ state: 'running', handle: 'job12345' })
    expect(started).toEqual([{ key: 'r8_secretkey1', model: 'minimax/video-01', prompt: 'Warm bread at dawn' }])
    expect(creditCalls).toBe(0)
  })
  it('cannot use someone else\'s saved key, or a project the caller may not edit', async () => {
    expect((await post({ action: 'create', projectId: 'p1', id: 'c-other', command: 'Warm bread at dawn' })).status).toBe(404)
    expect(started).toHaveLength(0)
    mayEdit = false
    expect((await post({ action: 'create', projectId: 'p1', id: 'c-rep', command: 'Warm bread at dawn' })).status).toBe(404)
    expect(started).toHaveLength(0)
  })
  it('refuses an empty, huge or badly named command', async () => {
    expect((await post({ action: 'create', projectId: 'p1', id: 'c-rep', command: ' ' })).status).toBe(400)
    expect((await post({ action: 'create', projectId: 'p1', id: 'c-rep', command: 'x'.repeat(1600) })).status).toBe(400)
    expect((await post({ action: 'create', projectId: 'p1', id: 'c-rep', command: 'Warm bread', model: 'http://evil.example.com/x' })).status).toBe(400)
    expect(started).toHaveLength(0)
  })

  it('keeps the finished video with the project and gives back that address, not the service\'s', async () => {
    const r = await post({ action: 'status', projectId: 'p1', id: 'c-rep', handle: 'job12345' })
    const body = await r.json()
    expect(body.state).toBe('done')
    expect(body.url).toMatch(/^https:\/\/store\.example\.com\/project-videos\/p1\/\d+\.mp4$/)
    expect(uploads[0].type).toBe('video/mp4')
  })

  it('removes only the caller\'s own connection', async () => {
    expect((await post({ action: 'remove', id: 'c-other' })).status).toBe(404)
    expect(db.rows('user_mcp_connections')).toHaveLength(3)
    expect((await post({ action: 'remove', id: 'c-rep' })).status).toBe(200)
    expect(db.rows('user_mcp_connections')).toHaveLength(2)
  })
})
