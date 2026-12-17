import { describe, it, expect, vi, beforeEach } from 'vitest'
import vm from 'node:vm'
import { transform } from 'esbuild'
import { NextRequest } from 'next/server'
import { crashKey, detachCrashReports, hasCrashReports, installCrashReports, reporterSource, validCrashKey } from './crash-reports'
import { scanForExposedSecrets } from './security-scan'
import { bundleRnApp } from '@/app/api/rn-web-bundle/route'

const PID = '11111111-1111-4111-8111-111111111111'
const inserted: Record<string, unknown>[] = []
let project: Record<string, unknown> = {}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({}),
  createServiceClient: () => ({}),
  createAdminClient: async () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      const chain = () => q
      Object.assign(q, { select: chain, eq: chain, gte: chain, filter: chain, order: chain, limit: chain, update: chain, single: async () => ({ data: table === 'projects' ? project : null }), maybeSingle: async () => ({ data: null }), insert: (row: Record<string, unknown>) => { inserted.push({ table, ...row }); return chain() }, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [] }).then(ok) })
      return q
    },
  }),
}))
vi.mock('@/lib/email', () => ({ sendAppErrorEmail: vi.fn(async () => {}) }))

beforeEach(() => {
  process.env.MCP_INTERNAL_SECRET = 'test-secret'
  inserted.length = 0
  project = { id: PID, name: 'Milk Route', user_id: 'owner', is_public: false, project_type: 'mobile' }
})

/** Runs the generated file the way a phone would, and returns what it sends. */
async function onPhone(projectId = PID) {
  const { code } = await transform(reporterSource(projectId, crashKey(projectId)!, 'https://wyberai.com'), { loader: 'ts', format: 'cjs' })
  const sent: { url: string; body: string }[] = []
  let handler: (e: unknown, fatal?: boolean) => void = () => {}
  let passedOn = 0
  const sandbox = { module: { exports: {} as Record<string, (e: unknown) => void> }, exports: {}, JSON, String, Set, fetch: async (url: string, init: { body: string }) => { sent.push({ url, body: init.body }) }, ErrorUtils: { getGlobalHandler: () => () => { passedOn++ }, setGlobalHandler: (h: typeof handler) => { handler = h } } } as Record<string, unknown>
  sandbox.globalThis = sandbox
  vm.runInNewContext(code, sandbox)
  return {
    get sent() { return sent.filter(x => x.url.endsWith('/api/app-errors')) },
    usage: () => sent.filter(x => x.url.endsWith('/api/analytics/track')).map(x => JSON.parse(x.body) as Record<string, string>),
    screen: (n: string) => (sandbox.module as { exports: { trackScreen: (s: string) => void } }).exports.trackScreen(n),
    crash: (m: string) => handler(new Error(m), true),
    passedOn: () => passedOn,
  }
}

describe('the file on the phone', () => {
  it('sends a crash once, and still lets the app\'s own handler run', async () => {
    const p = await onPhone()
    p.crash('route is undefined'); p.crash('route is undefined')
    expect(p.sent).toHaveLength(1)
    expect(p.sent[0].url).toBe('https://wyberai.com/api/app-errors')
    expect(JSON.parse(p.sent[0].body)).toMatchObject({ projectId: PID, message: 'route is undefined', path: 'phone app: crash' })
    expect(p.passedOn()).toBe(2)
  })
  it('sends at most ten different errors per run', async () => {
    const p = await onPhone()
    for (let i = 0; i < 25; i++) p.crash(`error ${String.fromCharCode(97 + i)}`)
    expect(p.sent).toHaveLength(10)
  })
})

describe('usage', () => {
  it('counts one opening and each screen reported, identifying nobody', async () => {
    const p = await onPhone()
    p.screen('Orders')
    const usage = p.usage()
    expect(usage.map(u => u.path)).toEqual(['/opened', '/Orders'])
    expect(usage[0].sessionId).toBe(usage[1].sessionId)
    expect(Object.keys(usage[0]).sort()).toEqual(['path', 'projectId', 'sessionId'])
  })
})

describe('receiving it', () => {
  const post = async (body: string) => {
    const { POST } = await import('@/app/api/app-errors/route')
    return POST(new NextRequest('https://wyberai.com/api/app-errors', { method: 'POST', body, headers: { 'x-forwarded-for': String(Math.random()) } }))
  }
  it('an unpublished phone app with its own key raises an alert', async () => {
    const p = await onPhone(); p.crash('Cannot read property of undefined')
    await post(p.sent[0].body)
    expect(inserted.some(r => r.table === 'notifications' && r.type === 'app_error')).toBe(true)
  })
  it('without the right key nothing is recorded', async () => {
    await post(JSON.stringify({ projectId: PID, key: 'guess', message: 'fake' }))
    await post(JSON.stringify({ projectId: PID, message: 'fake' }))
    expect(inserted).toEqual([])
  })
  it('a phone key does not open an unpublished web app', async () => {
    project = { ...project, project_type: 'app' }
    const p = await onPhone(); p.crash('x is not a function')
    await post(p.sent[0].body)
    expect(inserted).toEqual([])
  })
})

describe('adding it to a project', () => {
  const app = { 'App.tsx': "import { Text, View } from 'react-native'\nexport default function App() { return <View><Text>Milk rounds today</Text></View> }\n" }
  it('adds the file and one import, and copies of the project stop reporting to you', () => {
    const r = installCrashReports(app, PID, crashKey(PID)!, 'https://wyberai.com')
    if (!r.ok) throw new Error(r.reason)
    expect(r.written['App.tsx'].startsWith("import './src/crash-reports';\n")).toBe(true)
    expect(hasCrashReports(r.written)).toBe(true)
    const copy = detachCrashReports(r.written)
    expect(copy['src/crash-reports.ts']).not.toContain(PID)
    expect(copy['src/crash-reports.ts']).not.toContain(crashKey(PID)!)
  })
  it('is not mistaken for a leaked secret, which would block phone builds', () => {
    const r = installCrashReports(app, PID, crashKey(PID)!, 'https://wyberai.com')
    if (!r.ok) throw new Error(r.reason)
    expect(scanForExposedSecrets(r.written).findings).toEqual([])
  })
  it('the key is for one project only', () => {
    expect(validCrashKey(PID, crashKey(PID)!)).toBe(true)
    expect(validCrashKey('22222222-2222-4222-8222-222222222222', crashKey(PID)!)).toBe(false)
  })
  it('says so when there is no app file', () => {
    expect(installCrashReports({ 'src/x.ts': '' }, PID, 'k', 'https://wyberai.com').ok).toBe(false)
  })
  it('the app still builds with it, using the preview\'s own bundler', async () => {
    const r = installCrashReports(app, PID, crashKey(PID)!, 'https://wyberai.com')
    if (!r.ok) throw new Error(r.reason)
    const built = await bundleRnApp({ ...app, ...r.written }) as { error?: string; code?: string; js?: string }
    expect(built.error).toBeFalsy()
    expect(JSON.stringify(built)).toContain('/api/app-errors')
  }, 90_000)
})
