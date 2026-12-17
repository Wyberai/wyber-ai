import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { HostingError, checkVercel, decodeCredential, deployToVercel, encodeCredential, loadHosting, saveHosting, teamIdLooksRight, tokenLooksRight, vercelProjectName } from './own-hosting'
import { getBuildScaffold } from './deploy-scaffold'

vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY ||= 'ab'.repeat(32) })

let tables: Tables = {}
let signedIn: string | null = 'u1'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
  createServiceClient: () => makeFakeDb(tables),
}))
vi.mock('@/lib/deploy-env', () => ({ getDeployEnvVars: async () => ({ RESEND_API_KEY: 'saved-by-the-owner' }) }))

const TOKEN = 'vcp_' + 'a'.repeat(30)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const before = process.env.BYO_KEY
beforeEach(() => { process.env.BYO_KEY = 'on'; signedIn = 'u1'; tables = {} })
afterEach(() => { if (before === undefined) delete process.env.BYO_KEY; else process.env.BYO_KEY = before; vi.unstubAllGlobals() })

describe('what a token and a project name look like', () => {
  it('tokens and team ids', () => {
    expect(tokenLooksRight(TOKEN)).toBe(true)
    for (const bad of ['', 'short', 'has space ' + 'a'.repeat(30), 'a'.repeat(300)]) expect(tokenLooksRight(bad)).toBe(false)
    expect(teamIdLooksRight('')).toBe(true)
    expect(teamIdLooksRight('team_AbC123xyz90')).toBe(true)
    for (const bad of ['team_', 'abc', 'team_x y', 'prj_1234567890']) expect(teamIdLooksRight(bad)).toBe(false)
  })
  it('a Vercel project name is lowercase, hyphenated, short and never empty', () => {
    expect(vercelProjectName('Gym Member Hub!', 'AB12-cd34-ef56')).toBe('gym-member-hub-ab12cd')
    expect(vercelProjectName('', 'zz')).toBe('wyber-app-zz')
    expect(vercelProjectName('   ', '')).toBe('wyber-app-app')
    expect(vercelProjectName('x'.repeat(200), 'abcdef123').length).toBeLessThanOrEqual(52)
    expect(vercelProjectName('Ünïcode ✨ name', 'q1')).toMatch(/^[a-z0-9-]+$/)
  })
})

describe('keeping the token', () => {
  it('is stored encrypted and read back', () => {
    const stored = encodeCredential({ token: TOKEN, teamId: 'team_AbC123xyz90' })
    expect(stored).not.toContain(TOKEN)
    expect(decodeCredential(stored)).toEqual({ token: TOKEN, teamId: 'team_AbC123xyz90' })
    expect(decodeCredential('garbage')).toBeNull()
  })
  it('saving keeps one row per person and host, with only the last four characters as a hint', async () => {
    const rows: Record<string, unknown>[] = []
    const stub = { from: () => ({ upsert: async (r: Record<string, unknown>, o: { onConflict: string }) => { rows.push({ ...r, conflict: o.onConflict }); return { error: null } } }) }
    expect(await saveHosting(stub, 'u1', 'vercel', { token: TOKEN, teamId: '' })).toBe(true)
    expect(rows[0]).toMatchObject({ user_id: 'u1', provider: 'vercel', hint: '…aaaa', conflict: 'user_id,provider' })
    expect(JSON.stringify(rows[0])).not.toContain(TOKEN)
  })
  it('only the signed-in person’s own row is ever returned', async () => {
    tables = { user_hosting: [{ user_id: 'u1', provider: 'vercel', token_encrypted: encodeCredential({ token: TOKEN, teamId: '' }) }] }
    const db = makeFakeDb(tables)
    expect(await loadHosting(db, 'u1', 'vercel')).toEqual({ token: TOKEN, teamId: '' })
    expect(await loadHosting(db, 'someone-else', 'vercel')).toBeNull()
    expect(await loadHosting(db, '', 'vercel')).toBeNull()
  })
})

describe('asking Vercel who a token belongs to', () => {
  const vercel = (routes: Record<string, () => Response>) => (async (u: string) => { const k = Object.keys(routes).find(x => String(u).includes(x)); return k ? routes[k]() : json({}, 404) }) as unknown as typeof fetch
  it('a good token returns the account and its teams', async () => {
    const r = await checkVercel(TOKEN, '', vercel({ '/v2/user': () => json({ user: { username: 'sumeet' } }), '/v2/teams': () => json({ teams: [{ id: 'team_AbC123xyz90', name: 'Studio' }] }) }))
    expect(r).toEqual({ status: 'yes', username: 'sumeet', teams: [{ id: 'team_AbC123xyz90', name: 'Studio' }] })
  })
  it('a rejected token is "no", a Vercel outage is "unknown", and a team the token cannot reach is "no"', async () => {
    expect((await checkVercel(TOKEN, '', vercel({ '/v2/user': () => json({}, 401) }))).status).toBe('no')
    expect((await checkVercel(TOKEN, '', vercel({ '/v2/user': () => json({}, 500) }))).status).toBe('unknown')
    expect((await checkVercel(TOKEN, '', (async () => { throw new Error('offline') }) as unknown as typeof fetch)).status).toBe('unknown')
    expect((await checkVercel(TOKEN, 'team_Other1234567', vercel({ '/v2/user': () => json({ user: { username: 'a' } }), '/v2/teams': () => json({ teams: [] }) }))).status).toBe('no')
  })
})

describe('deploying into the person’s own account', () => {
  const input = { token: TOKEN, teamId: 'team_AbC123xyz90', name: 'gym-abc123', files: [{ file: 'index.html', data: 'eA==', encoding: 'base64' as const }], projectSettings: { framework: 'vite' }, env: { A: '1' } }
  it('sends the person’s token and team to Vercel as a production deployment, then makes the app public', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    const f = (async (url: string, init: RequestInit) => { calls.push({ url: String(url), init }); return String(url).includes('/v13/') ? json({ id: 'dpl_1', url: 'gym-abc123.vercel.app' }) : json({}) }) as unknown as typeof fetch
    const r = await deployToVercel(input, f)
    expect(r).toEqual({ id: 'dpl_1', url: 'https://gym-abc123.vercel.app' })
    expect(calls[0].url).toBe('https://api.vercel.com/v13/deployments?teamId=team_AbC123xyz90')
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ name: 'gym-abc123', target: 'production', env: { A: '1' } })
    expect(calls[1].url).toBe('https://api.vercel.com/v9/projects/gym-abc123?teamId=team_AbC123xyz90')
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ ssoProtection: null })
  })
  it('a personal account sends no team, and no env when there are none', async () => {
    const urls: string[] = []; const bodies: string[] = []
    const f = (async (url: string, init: RequestInit) => { urls.push(String(url)); bodies.push(String(init.body)); return json({ id: 'd', url: 'x.vercel.app' }) }) as unknown as typeof fetch
    await deployToVercel({ ...input, teamId: '', env: {} }, f)
    expect(urls[0]).toBe('https://api.vercel.com/v13/deployments')
    expect(bodies[0]).not.toContain('"env"')
  })
  it('an expired token says so; other failures show what Vercel said', async () => {
    await expect(deployToVercel(input, (async () => json({ error: { message: 'bad' } }, 403)) as unknown as typeof fetch)).rejects.toMatchObject({ status: 401, message: expect.stringContaining('did not accept your token') })
    await expect(deployToVercel(input, (async () => json({ error: { message: 'Project limit reached' } }, 402)) as unknown as typeof fetch)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('Project limit reached') })
    expect(new HostingError('x', 1)).toBeInstanceOf(Error)
  })
  it('a login wall that cannot be switched off does not undo the deploy', async () => {
    const f = (async (url: string) => { if (String(url).includes('/v9/')) throw new Error('boom'); return json({ id: 'd', url: 'x.vercel.app' }) }) as unknown as typeof fetch
    await expect(deployToVercel(input, f)).resolves.toMatchObject({ url: 'https://x.vercel.app' })
  })
})

describe('the scaffold is the same one the platform deploy uses', () => {
  it('copied unchanged from src/app/api/deploy/route.ts', () => {
    const norm = (s: string) => s.replace(/export /g, '').replace(/\s+/g, ' ').trim()
    const route = readFileSync('src/app/api/deploy/route.ts', 'utf8')
    const body = route.slice(route.indexOf('// Build scaffold files needed for Vercel to build the app'), route.indexOf('export async function POST'))
    expect(norm(readFileSync('src/lib/deploy-scaffold.ts', 'utf8'))).toContain(norm(body))
    expect(getBuildScaffold('react-vite', 'My App')['package.json']).toContain('"vite"')
  })
})

describe('the routes', () => {
  const put = (body: object) => new NextRequest('https://x.test/api/hosting', { method: 'PUT', body: JSON.stringify(body) })
  it('answer "not found" while the own-keys switch is off, and contact nobody', async () => {
    delete process.env.BYO_KEY
    const calls: string[] = []; vi.stubGlobal('fetch', async (u: string) => { calls.push(u); return json({}) })
    const hosting = await import('@/app/api/hosting/route'); const deploy = await import('@/app/api/hosting/deploy/route')
    expect([(await hosting.GET()).status, (await hosting.PUT(put({ token: TOKEN }))).status, (await hosting.DELETE(new NextRequest('https://x.test/api/hosting'))).status,
      (await deploy.POST(new NextRequest('https://x.test/api/hosting/deploy', { method: 'POST', body: '{}' }))).status]).toEqual([404, 404, 404, 404])
    expect(calls).toEqual([])
  })
  it('saving refuses bad shapes and a rejected token, and never saves what Vercel did not accept', async () => {
    const hosting = await import('@/app/api/hosting/route')
    expect((await hosting.PUT(put({ token: 'short' }))).status).toBe(400)
    expect((await hosting.PUT(put({ token: TOKEN, teamId: 'nope' }))).status).toBe(400)
    expect((await hosting.PUT(put({ host: 'aws', token: TOKEN }))).status).toBe(400)
    vi.stubGlobal('fetch', async () => json({}, 401))
    expect((await hosting.PUT(put({ token: TOKEN }))).status).toBe(400)
    expect(tables.user_hosting ?? []).toEqual([])
  })
  it('a signed-out visitor is refused', async () => {
    signedIn = null
    const hosting = await import('@/app/api/hosting/route')
    expect((await hosting.GET()).status).toBe(401)
  })
})

describe('the deploy route, end to end against a fake Vercel and a fake database', () => {
  const files = { 'src/App.tsx': { content: 'export default function App(){return <div>Hello</div>}' } }
  const call = async (body: object = { projectId: 'p1' }) => (await import('@/app/api/hosting/deploy/route')).POST(new NextRequest('https://x.test/api/hosting/deploy', { method: 'POST', body: JSON.stringify(body) }))
  const withToken = () => ({ user_id: 'u1', provider: 'vercel', token_encrypted: encodeCredential({ token: TOKEN, teamId: '' }) })
  it('deploys the owner’s project with the owner’s token and settings, and records it', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Gym Hub', files, project_type: 'app' }], user_hosting: [withToken()], deployments: [] }
    const sent: Array<{ url: string; auth: string; body: string }> = []
    vi.stubGlobal('fetch', async (u: string, init: RequestInit) => { sent.push({ url: String(u), auth: String((init.headers as Record<string, string>)?.Authorization), body: String(init.body) }); return String(u).includes('/v13/') ? json({ id: 'dpl_9', url: 'gym-hub-p1.vercel.app' }) : json({}) })
    const res = await call()
    const j = await res.json()
    expect(res.status).toBe(200)
    expect(j.url).toBe('https://gym-hub-p1.vercel.app')
    expect(sent[0].auth).toBe(`Bearer ${TOKEN}`)
    const deployed = JSON.parse(sent[0].body)
    expect(deployed.env).toEqual({ RESEND_API_KEY: 'saved-by-the-owner' })
    expect(deployed.files.map((f: { file: string }) => f.file)).toEqual(expect.arrayContaining(['package.json', 'index.html', 'src/App.tsx', 'src/main.tsx']))
    expect(tables.projects[0].deployed_url).toBe('https://gym-hub-p1.vercel.app')
    expect(tables.deployments).toHaveLength(1)
    expect(tables.deployments[0]).toMatchObject({ user_id: 'u1', triggered_by: 'own-vercel' })
  })
  it('refuses somebody else’s project, a mobile app, a missing token and a missing id, without calling Vercel', async () => {
    const calls: string[] = []; vi.stubGlobal('fetch', async (u: string) => { calls.push(u); return json({}) })
    tables = { projects: [{ id: 'p1', user_id: 'other', name: 'x', files, project_type: 'app' }], user_hosting: [withToken()] }
    expect((await call()).status).toBe(404)
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'x', files, project_type: 'mobile' }], user_hosting: [withToken()] }
    expect((await call()).status).toBe(400)
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'x', files, project_type: 'app' }], user_hosting: [] }
    const noToken = await call()
    expect(noToken.status).toBe(400); expect((await noToken.json()).needsToken).toBe(true)
    expect((await call({})).status).toBe(400)
    expect(calls).toEqual([])
  })
  it('a secret key in the shipped code blocks the deploy, in anyone’s account', async () => {
    const leaky = { 'src/App.tsx': { content: "const KEY = 'sk_live_" + 'a'.repeat(30) + "'\nexport default function App(){return <div>{KEY.length}</div>}" } }
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'x', files: leaky, project_type: 'app' }], user_hosting: [withToken()] }
    const calls: string[] = []; vi.stubGlobal('fetch', async (u: string) => { calls.push(u); return json({}) })
    const res = await call()
    expect(res.status).toBe(409)
    expect(calls).toEqual([])
  })
  it('an expired token comes back as a clear message, not a crash', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'x', files, project_type: 'app' }], user_hosting: [withToken()] }
    vi.stubGlobal('fetch', async () => json({ error: { message: 'x' } }, 403))
    const res = await call()
    expect(res.status).toBe(401)
    expect((await res.json()).error).toContain('did not accept your token')
  })
})

describe('the screens', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  it('the settings panel and the deploy button exist, and are on the API Keys tab and in the GitHub panel', () => {
    expect(read('src/app/settings/settings-client.tsx')).toContain('<OwnHostingPanel />')
    const gh = read('src/components/github/GitHubPanel.tsx')
    expect(gh.match(/<HostingSection projectId=\{projectId\} \/>/g)?.length).toBe(2)
    expect(read('src/components/github/HostConnect.tsx')).toContain('<HostConnect host="vercel" projectId={projectId} />')
  })
  it('say plainly what it does: your account, nothing hosted or charged by us, encrypted, last four characters', () => {
    const p = read('src/components/settings/OwnHostingPanel.tsx')
    for (const s of ['straight into your own Vercel account', 'Nothing is hosted by us and nothing is charged', 'stored encrypted', 'last four characters', 'Remove token']) expect(p).toContain(s)
    expect(p).toContain('type="password"')
  })
  it('the migration keeps the table out of the browser’s reach', () => {
    const sql = read('supabase/migrations/20261205000000_user_hosting.sql')
    expect(sql).toContain('enable row level security')
    expect(sql).toContain('revoke all on public.user_hosting from anon, authenticated')
    expect(sql).toContain('token_encrypted')
  })
})
