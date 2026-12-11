import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { HostingError, checkNetlify, deployToNetlify, encodeCredential, hostEnabled, netlifyEnabled } from './own-hosting'

vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY ||= 'ab'.repeat(32) })

let tables: Tables = {}
let signedIn: string | null = 'u1'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
  // The fake database has no upsert, so one is added that replaces the row with the same user and host.
  createServiceClient: () => {
    const db = makeFakeDb(tables)
    const from = db.from.bind(db)
    return { ...db, from: (t: string) => { const q = from(t); q.upsert = async (row: Record<string, unknown>) => { tables[t] = [...(tables[t] ?? []).filter(r => !(r.user_id === row.user_id && r.provider === row.provider)), row]; return { error: null } }; return q } }
  },
}))

const TOKEN = 'nfp_' + 'b'.repeat(30)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const saved = { byo: process.env.BYO_KEY, net: process.env.NETLIFY_HOSTING }
beforeEach(() => { process.env.BYO_KEY = 'on'; process.env.NETLIFY_HOSTING = 'on'; signedIn = 'u1'; tables = {} })
afterEach(() => {
  for (const [k, v] of [['BYO_KEY', saved.byo], ['NETLIFY_HOSTING', saved.net]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  vi.unstubAllGlobals()
})

describe('the Netlify switch', () => {
  it('is off unless exactly "on", and only Netlify depends on it', () => {
    delete process.env.NETLIFY_HOSTING
    expect(netlifyEnabled()).toBe(false)
    expect(hostEnabled('netlify')).toBe(false)
    expect(hostEnabled('vercel')).toBe(true)
    process.env.NETLIFY_HOSTING = 'true'
    expect(netlifyEnabled()).toBe(false)
    process.env.NETLIFY_HOSTING = 'on'
    expect(hostEnabled('netlify')).toBe(true)
  })
})

describe('talking to Netlify', () => {
  it('checks who a token belongs to', async () => {
    const ok = await checkNetlify(TOKEN, async () => json({ full_name: 'Asha K' }))
    expect(ok).toEqual({ status: 'yes', name: 'Asha K' })
    expect((await checkNetlify(TOKEN, async () => json({}, 401))).status).toBe('no')
    expect((await checkNetlify(TOKEN, async () => json({}, 500))).status).toBe('unknown')
    expect((await checkNetlify(TOKEN, async () => { throw new Error('offline') })).status).toBe('unknown')
  })
  it('creates the site then uploads the zip with the token', async () => {
    const calls: Array<{ url: string; method: string; type: string; auth: string }> = []
    const f = async (u: RequestInfo | URL, init?: RequestInit) => {
      const h = (init?.headers ?? {}) as Record<string, string>
      calls.push({ url: String(u), method: String(init?.method), type: h['Content-Type'], auth: h.Authorization })
      return String(u).endsWith('/sites') ? json({ id: 'site_1', ssl_url: 'https://gym-hub-p1.netlify.app' }) : json({ id: 'dep_1' })
    }
    const r = await deployToNetlify({ token: TOKEN, siteName: 'gym-hub-p1', zip: new Uint8Array([80, 75]) }, f as typeof fetch)
    expect(r).toEqual({ id: 'dep_1', url: 'https://gym-hub-p1.netlify.app' })
    expect(calls.map(c => c.url)).toEqual(['https://api.netlify.com/api/v1/sites', 'https://api.netlify.com/api/v1/sites/site_1/deploys'])
    expect(calls[1].type).toBe('application/zip')
    expect(calls.every(c => c.auth === `Bearer ${TOKEN}`)).toBe(true)
  })
  it('reuses the person’s own site when the name is taken, and says so when it belongs to someone else', async () => {
    const reuse = async (u: RequestInfo | URL, init?: RequestInit) => String(u).endsWith('/sites') ? json({}, 422) : init?.method === 'POST' ? json({ id: 'dep_2' }) : json({ id: 'site_9', ssl_url: 'https://x.netlify.app' })
    expect((await deployToNetlify({ token: TOKEN, siteName: 'x', zip: new Uint8Array() }, reuse as typeof fetch)).id).toBe('dep_2')
    const other = async (u: RequestInfo | URL) => String(u).endsWith('/sites') ? json({}, 422) : json({}, 404)
    await expect(deployToNetlify({ token: TOKEN, siteName: 'x', zip: new Uint8Array() }, other as typeof fetch)).rejects.toMatchObject({ status: 409 })
  })
  it('a rejected token asks for a new one', async () => {
    await expect(deployToNetlify({ token: TOKEN, siteName: 'x', zip: new Uint8Array() }, (async () => json({}, 401)) as typeof fetch)).rejects.toBeInstanceOf(HostingError)
  })
})

describe('the routes', () => {
  const files = { 'src/App.tsx': { content: 'export default function App(){return <div>Hello netlify</div>}' } }
  const deploy = async (body: object = { projectId: 'p1' }) => (await import('@/app/api/hosting/netlify/deploy/route')).POST(new NextRequest('https://x.test/api/hosting/netlify/deploy', { method: 'POST', body: JSON.stringify(body) }))
  const put = (body: object) => new NextRequest('https://x.test/api/hosting', { method: 'PUT', body: JSON.stringify(body) })

  it('answer "not found" and contact nobody while the switch is off', async () => {
    delete process.env.NETLIFY_HOSTING
    const calls: string[] = []; vi.stubGlobal('fetch', async (u: string) => { calls.push(u); return json({}) })
    expect((await deploy()).status).toBe(404)
    const hosting = await import('@/app/api/hosting/route')
    expect((await hosting.PUT(put({ host: 'netlify', token: TOKEN }))).status).toBe(400)
    const listed = await (await hosting.GET()).json()
    expect(listed.hosts.map((h: { id: string }) => h.id)).toEqual(['vercel'])
    expect(calls).toEqual([])
  })
  it('saving checks the token first and saves only what Netlify accepted', async () => {
    const hosting = await import('@/app/api/hosting/route')
    vi.stubGlobal('fetch', async () => json({}, 401))
    expect((await hosting.PUT(put({ host: 'netlify', token: TOKEN }))).status).toBe(400)
    expect(tables.user_hosting ?? []).toEqual([])
    vi.stubGlobal('fetch', async () => json({ email: 'a@b.test' }))
    const ok = await hosting.PUT(put({ host: 'netlify', token: TOKEN }))
    expect(ok.status).toBe(200)
    expect(tables.user_hosting).toHaveLength(1)
    expect((await (await hosting.GET()).json()).hosts.find((h: { id: string }) => h.id === 'netlify').saved).toBe(true)
  })
  it('sends the owner’s page as a zip to their Netlify and records it', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Gym Hub', files, project_type: 'app' }], user_hosting: [{ user_id: 'u1', provider: 'netlify', token_encrypted: encodeCredential({ token: TOKEN, teamId: '' }) }], deployments: [] }
    const sent: string[] = []
    vi.stubGlobal('fetch', async (u: string) => { sent.push(String(u)); return String(u).endsWith('/sites') ? json({ id: 's1', ssl_url: 'https://gym-hub-p1.netlify.app' }) : json({ id: 'd1' }) })
    const res = await deploy()
    expect(res.status).toBe(200)
    expect((await res.json()).url).toBe('https://gym-hub-p1.netlify.app')
    expect(sent.some(u => u.endsWith('/sites/s1/deploys'))).toBe(true)
    expect(tables.deployments?.[0]?.triggered_by).toBe('own-netlify')
  })
  it('refuses with no token saved, a mobile app, somebody else’s project, a signed-out visitor and a secret key in the code', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'G', files, project_type: 'app' }] }
    expect((await deploy()).status).toBe(400)
    const withToken = [{ user_id: 'u1', provider: 'netlify', token_encrypted: encodeCredential({ token: TOKEN, teamId: '' }) }]
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'G', files, project_type: 'mobile' }], user_hosting: withToken }
    expect((await deploy()).status).toBe(400)
    tables = { projects: [{ id: 'p1', user_id: 'other', name: 'G', files, project_type: 'app' }], user_hosting: withToken }
    expect((await deploy()).status).toBe(404)
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'G', project_type: 'app', files: { 'src/App.tsx': { content: "const K = 'sk_live_" + 'a'.repeat(30) + "'\nexport default function App(){return <div>{K}</div>}" } } }], user_hosting: withToken }
    const calls: string[] = []; vi.stubGlobal('fetch', async (u: string) => { calls.push(u); return json({}) })
    expect((await deploy()).status).toBe(409)
    expect(calls).toEqual([])
    signedIn = null
    expect((await deploy()).status).toBe(401)
  })
  it('the migration allows both hosts, and the panels are mounted', () => {
    expect(readFileSync('supabase/migrations/20261206000000_user_hosting_netlify.sql', 'utf8')).toContain("provider in ('vercel', 'netlify')")
    expect(readFileSync('src/app/settings/settings-client.tsx', 'utf8')).toContain('<OwnNetlifyPanel />')
    expect(readFileSync('src/components/github/HostConnect.tsx', 'utf8')).toContain('<HostConnect host="netlify" projectId={projectId} />')
  })
})
