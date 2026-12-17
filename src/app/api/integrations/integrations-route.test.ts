import { customService } from '@/lib/integrations/catalog'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { decrypt } from '@/lib/secrets-crypto'

vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY ||= 'ab'.repeat(32) })

let tables: Tables = {}
let signedIn: string | null = 'u1'
const fakeDb = () => {
  const db = makeFakeDb(tables)
  const from = db.from.bind(db)
  // The fake database has no upsert, so one is added that replaces the row for the same user and name.
  return { ...db, from: (t: string) => { const q = from(t); q.upsert = async (row: Record<string, unknown>) => { tables[t] = [...(tables[t] ?? []).filter(r => !(r.user_id === row.user_id && r.name === row.name)), row]; return { error: null } }; return q } }
}
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
  createAdminClient: async () => fakeDb(),
}))
vi.mock('@/lib/project-access', () => ({ canEditProject: async (_db: unknown, uid: string, pid: string) => tables.projects?.some(p => p.id === pid && p.user_id === uid) ?? false }))

const KEY = 'test-key-' + 'k'.repeat(24)
const before = process.env.INTEGRATIONS
beforeEach(() => { process.env.INTEGRATIONS = 'on'; signedIn = 'u1'; tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Shop', project_type: 'website', files: { 'src/App.tsx': { content: 'x' } } }], user_secrets: [] } })
afterEach(() => { if (before === undefined) delete process.env.INTEGRATIONS; else process.env.INTEGRATIONS = before; vi.unstubAllGlobals() })

const post = (body: object) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/integrations', { method: 'POST', body: JSON.stringify(body) })))
const answer = (status: number, json: unknown = {}) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(json), { status })))

describe('connecting a service', () => {
  it('is not found while the switch is off, and refuses a signed-out visitor', async () => {
    delete process.env.INTEGRATIONS
    expect((await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })).status).toBe(404)
    process.env.INTEGRATIONS = 'on'; signedIn = null
    expect((await post({ projectId: 'p1', service: 'resend' })).status).toBe(401)
  })
  it('lists what can be connected, with the fields each needs and no secrets', async () => {
    const { GET } = await import('./route')
    const j = await (await GET()).json()
    expect(j.services.length).toBeGreaterThanOrEqual(18)
    const twilio = j.services.find((s: { id: string }) => s.id === 'twilio')
    expect(twilio.secrets.map((x: { name: string }) => x.name)).toEqual(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'])
    expect(JSON.stringify(j)).not.toMatch(/api\.twilio\.com/)
  })
  it('a key the service refuses is never saved and nothing is written', async () => {
    answer(401)
    const r = await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })
    expect(r.status).toBe(400)
    expect((await r.json()).error).toContain('did not accept')
    expect(tables.user_secrets).toEqual([])
    expect(Object.keys(tables.projects[0].files as object)).toEqual(['src/App.tsx'])
  })
  it('a service that cannot be reached is a retry, not a save', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect((await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })).status).toBe(502)
    expect(tables.user_secrets).toEqual([])
  })
  it('a good key is saved encrypted, and the server function, client and guide are written into the project', async () => {
    answer(200)
    const r = await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.connected).toBe(true)
    expect(j.written).toEqual(['api/integrations/resend.ts', 'src/lib/integrations/resend.ts', 'docs/integrations/resend.md'])
    expect(JSON.stringify(j)).not.toContain(KEY)
    const row = tables.user_secrets[0]
    expect(row).toMatchObject({ user_id: 'u1', name: 'RESEND_API_KEY' })
    expect(row.value_encrypted).not.toContain(KEY)
    expect(decrypt(row.value_encrypted as string)).toBe(KEY)
    const stored = tables.projects[0].files as Record<string, { content: string }>
    expect(Object.keys(stored)).toEqual(expect.arrayContaining(['src/App.tsx', 'api/integrations/resend.ts']))
    for (const f of Object.values(stored)) expect(f.content).not.toContain(KEY)
    expect(j.note).toContain('deployed')
  })
  it('an AI needs a model from the key’s own list, and the model is saved beside the key', async () => {
    answer(200, { data: [{ id: 'gpt-a' }, { id: 'gpt-b' }, { id: 'whisper-1' }] })
    const miss = await post({ projectId: 'p1', service: 'openai', secrets: { OPENAI_API_KEY: KEY } })
    expect(miss.status).toBe(400)
    expect((await miss.json()).error).toBe('Choose a model.')
    expect((await post({ projectId: 'p1', service: 'openai', secrets: { OPENAI_API_KEY: KEY }, model: 'not-listed' })).status).toBe(400)
    const check = await (await post({ projectId: 'p1', service: 'openai', secrets: { OPENAI_API_KEY: KEY }, check: true })).json()
    expect(check.models).toEqual(['gpt-a', 'gpt-b'])
    const ok = await post({ projectId: 'p1', service: 'openai', secrets: { OPENAI_API_KEY: KEY }, model: 'gpt-b' })
    expect(ok.status).toBe(200)
    expect(tables.user_secrets.map(r => r.name).sort()).toEqual(['OPENAI_API_KEY', 'OPENAI_MODEL'])
    expect(decrypt(tables.user_secrets.find(r => r.name === 'OPENAI_MODEL')!.value_encrypted as string)).toBe('gpt-b')
  })
  it('any API: a public https address works; a private or insecure one is refused before anything is called', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 })); vi.stubGlobal('fetch', f)
    const custom = { name: 'Weather', baseUrl: 'https://api.weather.example.com/v2', auth: { kind: 'bearer' }, allowPrefix: '/forecast', methods: ['GET'], kind: 'rest', testPath: '/forecast/ping' }
    const bad = await post({ projectId: 'p1', service: 'custom', custom: { ...custom, baseUrl: 'https://169.254.169.254/latest' }, secrets: { [customService(custom as never).secrets[0].name]: KEY } })
    expect(bad.status).toBe(400)
    expect(f).not.toHaveBeenCalled()
    const ok = await post({ projectId: 'p1', service: 'custom', custom, secrets: { [customService(custom as never).secrets[0].name]: KEY } })
    expect(ok.status).toBe(200)
    expect((await ok.json()).written).toContain('api/integrations/weather.ts')
    expect(String(tables.user_secrets[0].name).startsWith('CUSTOM_WEATHER_')).toBe(true)
  })
  it('refuses a mobile app, someone else’s project, a missing key, an unknown service, and a key with spaces', async () => {
    answer(200)
    tables.projects[0].project_type = 'mobile'
    expect((await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })).status).toBe(400)
    tables.projects[0].project_type = 'website'; tables.projects[0].user_id = 'other'
    expect((await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })).status).toBe(404)
    tables.projects[0].user_id = 'u1'
    expect((await post({ projectId: 'p1', service: 'resend', secrets: {} })).status).toBe(400)
    expect((await post({ projectId: 'p1', service: 'nope', secrets: {} })).status).toBe(400)
    expect((await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: 'two words' } })).status).toBe(400)
  })
  it('connecting again keeps files the person has changed, unless a refresh is asked for', async () => {
    answer(200)
    await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })
    ;(tables.projects[0].files as Record<string, { content: string }>)['src/lib/integrations/resend.ts'].content = 'MY EDIT'
    const again = await (await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY } })).json()
    expect(again.skipped).toContain('src/lib/integrations/resend.ts')
    expect((tables.projects[0].files as Record<string, { content: string }>)['src/lib/integrations/resend.ts'].content).toBe('MY EDIT')
    const refreshed = await (await post({ projectId: 'p1', service: 'resend', secrets: { RESEND_API_KEY: KEY }, refresh: true })).json()
    expect(refreshed.written).toContain('src/lib/integrations/resend.ts')
  })
  it('the editor reaches it', () => {
    expect(readFileSync('src/components/editor/OneTouchConnect.tsx', 'utf8')).toContain("fetch('/api/integrations', { method: 'POST'")
  })
})
