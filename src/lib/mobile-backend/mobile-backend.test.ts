import { describe, it, expect, vi, afterEach } from 'vitest'
import ts from 'typescript'
import { build } from 'esbuild'
import { hashPassword, signToken, verifyPassword, verifyToken } from './auth'
import { handleMobileBackend, sendPush, LIMITS, type Deps } from './handler'
import { callConnected, cleanPath, connectedServices, addConnected } from './gateway'
import { mobileClientFile } from './client-file'
import type { BackendStore, RecordRow } from './store'
import { serviceById, customService } from '../integrations/catalog'
import { planMobile, renderMobileApp } from '../mobile-spec'
import { MOBILE_DEMOS } from '../mobile-spec/demo'
import { mobileBackendEnabled } from './flag'

afterEach(() => { vi.unstubAllGlobals(); delete process.env.MOBILE_BACKEND })

const P1 = '11111111-1111-4111-8111-111111111111'
const P2 = '22222222-2222-4222-8222-222222222222'
const SECRET = 'unit-test-secret'

function memoryStore(files: Record<string, unknown> = {}): BackendStore & { users: { id: string; project: string; email: string; hash: string }[]; recs: Map<string, RecordRow & { project: string; user: string }>; vault: Record<string, string>; tokens: string[] } {
  const users: { id: string; project: string; email: string; hash: string }[] = []
  const recs = new Map<string, RecordRow & { project: string; user: string }>()
  const vault: Record<string, string> = {}
  const tokens: string[] = []
  let clock = 1_800_000_000_000
  return {
    users, recs, vault, tokens,
    async project(id) { return id === P1 || id === P2 ? { id, user_id: 'owner-1', project_type: 'mobile', files } : null },
    async findUser(p, email) { const u = users.find(x => x.project === p && x.email === email); return u ? { id: u.id, email: u.email, password_hash: u.hash } : null },
    async getUser(p, id) { const u = users.find(x => x.project === p && x.id === id); return u ? { id: u.id, email: u.email, password_hash: u.hash } : null },
    async createUser(p, email, hash) { const u = { id: 'u' + (users.length + 1), project: p, email, hash }; users.push(u); return { id: u.id, email, password_hash: hash } },
    async countUsers(p) { return users.filter(u => u.project === p).length },
    async deleteUser(p, id) { const i = users.findIndex(u => u.project === p && u.id === id); if (i >= 0) users.splice(i, 1); for (const [k, r] of recs) if (r.project === p && r.user === id) recs.delete(k) },
    async pull(p, user, since, limit) { return [...recs.values()].filter(r => r.project === p && r.user === user && (!since || r.updated_at > since)).sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, limit) },
    async countRecords(p, user) { return [...recs.values()].filter(r => r.project === p && r.user === user && !r.deleted).length },
    async upsert(p, user, rows) { const now = new Date(clock += 1000).toISOString(); for (const r of rows) recs.set([p, user, r.entity, r.id].join('|'), { project: p, user, entity: r.entity, id: r.id, data: r.data, deleted: r.deleted, updated_at: now }); return now },
    async savePushToken(_p, _u, token) { tokens.push(token) },
    async pushTokens() { return tokens },
    async ownerSecrets(_o, names) { return Object.fromEntries(names.filter(n => vault[n]).map(n => [n, vault[n]])) },
  }
}
const deps = (store: BackendStore, over: Partial<Deps> = {}): Deps => ({ store, secret: SECRET, ip: '203.0.113.9', allow: () => true, ...over })

describe('sign-in building blocks', () => {
  it('hashes passwords with a fresh salt and checks them', () => {
    const a = hashPassword('correct horse'), b = hashPassword('correct horse')
    expect(a).not.toBe(b)
    expect(verifyPassword('correct horse', a)).toBe(true)
    expect(verifyPassword('wrong horse', a)).toBe(false)
    expect(verifyPassword('x', 'garbage')).toBe(false)
  })
  it('a token works for its own app only, expires, and cannot be changed', () => {
    const t = signToken(SECRET, { projectId: P1, userId: 'u1' }, 1000)
    expect(verifyToken(SECRET, t, P1, 2000)?.userId).toBe('u1')
    expect(verifyToken(SECRET, t, P2, 2000)).toBeNull()
    expect(verifyToken('other-secret', t, P1, 2000)).toBeNull()
    expect(verifyToken(SECRET, t, P1, 1000 + 31 * 86400 * 1000)).toBeNull()
    const [body, sig] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ p: P1, u: 'u2', e: 9999999999 })).toString('base64url')
    expect(verifyToken(SECRET, forged + '.' + sig, P1, 2000)).toBeNull()
    expect(verifyToken(SECRET, body, P1, 2000)).toBeNull()
  })
})

describe('the phone-app backend', () => {
  it('is off unless MOBILE_BACKEND=on', () => {
    expect(mobileBackendEnabled()).toBe(false)
    process.env.MOBILE_BACKEND = 'on'
    expect(mobileBackendEnabled()).toBe(true)
  })

  it('refuses unknown apps, non-uuid ids and a missing secret', async () => {
    const s = memoryStore()
    expect((await handleMobileBackend({ projectId: 'nope', action: 'me' }, '', deps(s))).status).toBe(400)
    expect((await handleMobileBackend({ projectId: '33333333-3333-4333-8333-333333333333', action: 'me' }, '', deps(s))).status).toBe(404)
    expect((await handleMobileBackend({ projectId: P1, action: 'me' }, '', deps(s, { secret: '' }))).status).toBe(503)
  })

  it('signs up, signs in, and never reveals which of email or password was wrong', async () => {
    const s = memoryStore()
    const up = await handleMobileBackend({ projectId: P1, action: 'signup', email: 'Ann@Example.com', password: 'longenough1' }, '', deps(s))
    expect(up.status).toBe(200)
    expect(s.users[0].email).toBe('ann@example.com')
    expect(s.users[0].hash).not.toContain('longenough1')
    expect((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'ann@example.com', password: 'longenough1' }, '', deps(s))).status).toBe(409)
    expect((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'bad', password: 'longenough1' }, '', deps(s))).status).toBe(400)
    expect((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'b@example.com', password: 'short' }, '', deps(s))).status).toBe(400)
    const ok = await handleMobileBackend({ projectId: P1, action: 'signin', email: 'ann@example.com', password: 'longenough1' }, '', deps(s))
    expect(ok.status).toBe(200)
    const wrong = await handleMobileBackend({ projectId: P1, action: 'signin', email: 'ann@example.com', password: 'nope-nope' }, '', deps(s))
    const none = await handleMobileBackend({ projectId: P1, action: 'signin', email: 'who@example.com', password: 'nope-nope' }, '', deps(s))
    expect(wrong.status).toBe(401)
    expect(wrong.body.error).toBe(none.body.error)
    // the same email in another app is a different account
    expect((await handleMobileBackend({ projectId: P2, action: 'signin', email: 'ann@example.com', password: 'longenough1' }, '', deps(s))).status).toBe(401)
  })

  it('keeps every person to their own records (the row-level rule)', async () => {
    const s = memoryStore()
    const d = deps(s)
    const tok = async (email: string) => String((await handleMobileBackend({ projectId: P1, action: 'signup', email, password: 'longenough1' }, '', d)).body.token)
    const a = await tok('a@example.com'), b = await tok('b@example.com')
    const pushed = await handleMobileBackend({ projectId: P1, action: 'push', changes: [{ entity: 'bills', id: 'x1', data: { id: 'x1', name: 'Rent' } }] }, a, d)
    expect(pushed.status).toBe(200)
    expect((await handleMobileBackend({ projectId: P1, action: 'pull' }, a, d)).body.records).toHaveLength(1)
    expect((await handleMobileBackend({ projectId: P1, action: 'pull' }, b, d)).body.records).toHaveLength(0)
    // B writing the same id does not touch A's row
    await handleMobileBackend({ projectId: P1, action: 'push', changes: [{ entity: 'bills', id: 'x1', data: { id: 'x1', name: 'Mine' } }] }, b, d)
    const mine = (await handleMobileBackend({ projectId: P1, action: 'pull' }, a, d)).body.records as { data: { name: string } }[]
    expect(mine[0].data.name).toBe('Rent')
    // A token from app 1 is no good in app 2, and no token is no good anywhere
    expect((await handleMobileBackend({ projectId: P2, action: 'pull' }, a, d)).status).toBe(401)
    expect((await handleMobileBackend({ projectId: P1, action: 'pull' }, '', d)).status).toBe(401)
  })

  it('reports deletions as tombstones, pages by cursor, and rejects bad or huge changes', async () => {
    const s = memoryStore()
    const d = deps(s)
    const t = String((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'a@example.com', password: 'longenough1' }, '', d)).body.token)
    const send = (changes: unknown) => handleMobileBackend({ projectId: P1, action: 'push', changes }, t, d)
    await send([{ entity: 'bills', id: 'a', data: { id: 'a' } }])
    const first = await handleMobileBackend({ projectId: P1, action: 'pull' }, t, d)
    await send([{ entity: 'bills', id: 'a', deleted: true }])
    const next = await handleMobileBackend({ projectId: P1, action: 'pull', since: first.body.cursor }, t, d)
    expect(next.body.records).toEqual([expect.objectContaining({ id: 'a', deleted: true, data: null })])
    expect((await send([{ entity: 'Bad Name', id: 'a', data: {} }])).status).toBe(400)
    expect((await send([{ entity: 'bills', id: 'a b', data: {} }])).status).toBe(400)
    expect((await send([{ entity: 'bills', id: 'a', data: { big: 'x'.repeat(LIMITS.recordBytes) } }])).status).toBe(413)
    expect((await send(Array.from({ length: LIMITS.changesPerPush + 1 }, (_, i) => ({ entity: 'bills', id: 'i' + i, data: {} })))).status).toBe(413)
    expect((await handleMobileBackend({ projectId: P1, action: 'pull', since: 'yesterday-ish' }, t, d)).status).toBe(400)
  })

  it('slows down repeated sign-in attempts and can delete an account with its records', async () => {
    const s = memoryStore()
    let n = 0
    const limited = deps(s, { allow: () => ++n < 3 })
    expect((await handleMobileBackend({ projectId: P1, action: 'signin', email: 'a@example.com', password: 'whatever1' }, '', limited)).status).toBe(429)
    const d = deps(s)
    const t = String((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'a@example.com', password: 'longenough1' }, '', d)).body.token)
    await handleMobileBackend({ projectId: P1, action: 'push', changes: [{ entity: 'bills', id: 'a', data: { id: 'a' } }] }, t, d)
    expect((await handleMobileBackend({ projectId: P1, action: 'delete-account' }, t, d)).status).toBe(200)
    expect(s.users).toHaveLength(0)
    expect(s.recs.size).toBe(0)
    expect((await handleMobileBackend({ projectId: P1, action: 'me' }, t, d)).status).toBe(401)
  })

  it('registers push tokens (only real Expo ones) and sends in batches of 100', async () => {
    const s = memoryStore()
    const d = deps(s)
    const t = String((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'a@example.com', password: 'longenough1' }, '', d)).body.token)
    expect((await handleMobileBackend({ projectId: P1, action: 'register-push', token: 'nope' }, t, d)).status).toBe(400)
    expect((await handleMobileBackend({ projectId: P1, action: 'register-push', token: 'ExponentPushToken[abcdefghij1234567890]' }, t, d)).status).toBe(200)
    const batches: number[] = []
    const sent = await sendPush(Array.from({ length: 250 }, (_, i) => 'ExponentPushToken[t' + i + ']'), { title: 'Hi', body: 'There', url: 'app://bills' }, async b => { batches.push(b.length); return true })
    expect(batches).toEqual([100, 100, 50])
    expect(sent).toBe(250)
  })
})

describe('the integration gateway for phone apps', () => {
  const connected = JSON.stringify({ services: [{ id: 'openai', model: 'gpt-test' }] })
  it('calls a connected service with the owner\'s key, and the key never comes back', async () => {
    const s = memoryStore({ 'mobile-integrations.json': { content: connected } })
    s.vault['OPENAI_API_KEY'] = 'sk-secret-key-value'
    const f = vi.fn(async (..._a: unknown[]) => new Response(JSON.stringify({ choices: [{ message: { content: 'hello' } }] }), { status: 200 }))
    vi.stubGlobal('fetch', f)
    const d = deps(s)
    const t = String((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'a@example.com', password: 'longenough1' }, '', d)).body.token)
    const r = await handleMobileBackend({ projectId: P1, action: 'call', service: 'openai', input: { messages: [{ role: 'user', content: 'hi' }] } }, t, d)
    expect(r.body).toEqual({ ok: true, text: 'hello' })
    expect(JSON.stringify(r)).not.toContain('sk-secret')
    const init = f.mock.calls[0][1] as RequestInit
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-secret-key-value')
  })
  it('a stranger who signs up cannot read or send with the accounts of the owner, unless that service was opened', async () => {
    const f = vi.fn(async (..._a: unknown[]) => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', f)
    const run = async (entry: Record<string, unknown>) => {
      const s = memoryStore({ 'mobile-integrations.json': JSON.stringify({ services: [entry] }) })
      s.vault['RESEND_API_KEY'] = 're_secret_value'
      const d = deps(s)
      const t = String((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'stranger@example.com', password: 'longenough1' }, '', d)).body.token)
      return handleMobileBackend({ projectId: P1, action: 'call', service: 'resend', input: { path: '/emails', method: 'POST', body: { to: 'victim@example.com' } } }, t, d)
    }
    expect((await run({ id: 'resend' })).status).toBe(403)
    expect(f.mock.calls.length).toBe(0)
    expect((await run({ id: 'resend', openToAppUsers: true })).status).toBe(200)
  })
  it('refuses a service the app did not connect, and a call with no sign-in', async () => {
    const s = memoryStore({ 'mobile-integrations.json': connected })
    const d = deps(s)
    const t = String((await handleMobileBackend({ projectId: P1, action: 'signup', email: 'a@example.com', password: 'longenough1' }, '', d)).body.token)
    expect((await handleMobileBackend({ projectId: P1, action: 'call', service: 'stripe', input: {} }, t, d)).status).toBe(404)
    expect((await handleMobileBackend({ projectId: P1, action: 'call', service: 'openai', input: {} }, '', d)).status).toBe(401)
  })
  it('only forwards allowed paths and methods, and never to another host', async () => {
    const svc = customService({ name: 'orders', baseUrl: 'https://api.example.com/v1', auth: { kind: 'bearer' }, allowPrefix: '/orders', methods: ['GET'], kind: 'rest' })
    expect(cleanPath(svc, '/orders/1')).toBe('/orders/1')
    for (const bad of ['/users', '/orders/../x', '//evil.com', 'https://evil.com/orders', '/orders?x=1']) expect(cleanPath(svc, bad), bad).toBeNull()
    const seen: string[] = []
    const fake = async (u: URL) => { seen.push(u.href); return { status: 200, ok: true, text: '{"a":1}' } }
    expect((await callConnected(svc, ['k'], undefined, { path: '/orders/1', method: 'POST' }, fake)).status).toBe(405)
    const ok = await callConnected(svc, ['k'], undefined, { path: '/orders/1', query: { page: 2 } }, fake)
    expect(ok.body).toEqual({ ok: true, status: 200, data: { a: 1 } })
    expect(seen).toEqual(['https://api.example.com/v1/orders/1?page=2'])
  })
  it('records connected services in a project file and writes a client with no key in it', () => {
    const files = { 'mobile-integrations.json': addConnected({}, { id: 'openai', model: 'm' }) }
    expect(connectedServices(files).map(c => c.id)).toEqual(['openai'])
    expect(connectedServices({ 'mobile-integrations.json': addConnected(files, { id: 'openai', model: 'm2' }) })).toEqual([{ id: 'openai', model: 'm2' }])
    const c = mobileClientFile(serviceById('openai')!).content
    expect(c).toContain("callService(\"openai\"")
    expect(c).not.toMatch(/sk-|Bearer|process\.env/)
  })
})

describe('a generated phone app with the backend on', () => {
  const demo = MOBILE_DEMOS[0]
  const cloud = { projectId: P1, api: 'https://wyberai.test/api/mobile-backend' }
  const render = (c = cloud) => renderMobileApp(planMobile(demo.prompt, { seed: demo.seed, directionId: demo.directionId }), demo.model, '$', {}, c).files

  it('is unchanged when the switch is off (no cloud files, local-only wording)', () => {
    const files = renderMobileApp(planMobile(demo.prompt, { seed: demo.seed, directionId: demo.directionId }), demo.model).files
    expect(Object.keys(files).filter(p => /cloud|push|SignIn/.test(p))).toEqual([])
    expect(files['screens/Settings.tsx']).toContain('Saved on this phone only.')
    expect(files['app.json']).not.toContain('scheme')
  })

  it('adds sign-in, cloud sync, push, links and a link scheme, and every file compiles', () => {
    const files = render()
    for (const p of ['lib/cloud.ts', 'lib/cloud-config.ts', 'lib/push.ts', 'screens/SignIn.tsx']) expect(files[p], p).toBeTruthy()
    expect(files['lib/cloud-config.ts']).toContain(P1)
    expect(files['App.tsx']).toContain('<SignIn onSubmit={authenticate} />')
    expect(files['App.tsx']).toContain('AppState')
    expect(files['screens/Settings.tsx']).toContain('Sign out')
    expect(files['screens/Settings.tsx']).not.toContain('Saved on this phone only.')
    expect(JSON.parse(files['app.json']).expo.scheme).toMatch(/^[a-z][a-z0-9]*$/)
    expect(JSON.parse(files['app.json']).expo.plugins).toContain('expo-notifications')
    for (const [p, c] of Object.entries(files)) {
      if (!/\.tsx?$/.test(p)) continue
      const out = ts.transpileModule(c, { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext }, fileName: p })
      expect((out.diagnostics ?? []).map(x => p + ': ' + ts.flattenDiagnosticMessageText(x.messageText, '\n')), p).toEqual([])
    }
    expect(files['lib/owner-details.ts']).toContain('saved to your account')
    // no key or secret in anything the phone receives
    expect(Object.values(files).join('\n')).not.toMatch(/service_role|SECRETS_ENCRYPTION_KEY|MOBILE_BACKEND_SECRET/)
  })

  it('renders for every layout structure', () => {
    for (const d of MOBILE_DEMOS) expect(() => renderMobileApp(planMobile(d.prompt, { seed: d.seed, directionId: d.directionId }), d.model, '$', {}, cloud)).not.toThrow()
  })

  it('works end to end: sign up on one phone, save records, sign in on a second phone, and get them; offline edits are kept and sent later', async () => {
    const files = render()
    const store = memoryStore()
    const entity = demo.model.entities[0].id
    const vfs = new Map(Object.entries(files).map(([p, c]) => ['/v/' + p, c]))
    const res = await build({
      stdin: { contents: "export { APP } from './schema'\nexport * from './lib/cloud'\nexport { parseLink } from './lib/push'", resolveDir: '/v', sourcefile: 'entry.ts', loader: 'ts' },
      bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent',
      plugins: [{ name: 'vfs', setup(b) {
        b.onResolve({ filter: /^@react-native-async-storage\/async-storage$/ }, () => ({ path: 'as', namespace: 'mem' }))
        b.onResolve({ filter: /^react-native$/ }, () => ({ path: 'rn', namespace: 'mem' }))
        b.onLoad({ filter: /^as$/, namespace: 'mem' }, () => ({ contents: 'const m = globalThis.__mem; export default { getItem: async k => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v) }, removeItem: async k => { m.delete(k) } }', loader: 'js' }))
        b.onLoad({ filter: /^rn$/, namespace: 'mem' }, () => ({ contents: 'export const Linking = {}; export const Platform = { OS: "ios" }', loader: 'js' }))
        b.onResolve({ filter: /^\.\.?\// }, a => {
          const base = a.namespace === 'vfs' ? a.importer.replace(/\/[^/]+$/, '') : '/v'
          const stack: string[] = []
          for (const s of (base + '/' + a.path).split('/')) { if (s === '..') stack.pop(); else if (s !== '.' && s !== '') stack.push(s) }
          const raw = '/' + stack.join('/')
          const hit = [raw, raw + '.ts', raw + '.tsx'].find(x => vfs.has(x))
          return hit ? { path: hit, namespace: 'vfs' } : undefined
        })
        b.onLoad({ filter: /.*/, namespace: 'vfs' }, a => ({ contents: vfs.get(a.path)!, loader: a.path.endsWith('.tsx') ? 'tsx' : 'ts', resolveDir: a.path.replace(/\/[^/]+$/, '') }))
      } }],
    })
    // a "phone" is its own storage; the network goes to the handler above, and can be cut
    let online = true
    vi.stubGlobal('fetch', async (_u: string, init: { body: string; headers: Record<string, string> }) => {
      if (!online) throw new Error('offline')
      const r = await handleMobileBackend(JSON.parse(init.body), (init.headers.Authorization ?? '').replace('Bearer ', ''), deps(store))
      return new Response(JSON.stringify(r.body), { status: r.status })
    })
    type Phone = { signIn: (m: string, e: string, p: string) => Promise<{ ok: boolean }>; runSync: (r: () => unknown, w: (d: unknown) => void) => Promise<string>; signOut: () => Promise<void> }
    const phone = (): { api: Phone; data: { current: Record<string, { id: string; [k: string]: unknown }[]> } } => {
      const mem = new Map<string, string>()
      ;(globalThis as unknown as { __mem: Map<string, string> }).__mem = mem
      const mod = { exports: {} as Record<string, unknown> }
      new Function('module', 'exports', res.outputFiles[0].text)(mod, mod.exports)
      // each phone's module keeps a reference to ITS storage, so capture it now
      const own = mem
      const api = mod.exports as unknown as Phone
      return { api: new Proxy(api, { get: (t, k) => (typeof (t as never)[k] === 'function' ? (...a: unknown[]) => { (globalThis as unknown as { __mem: Map<string, string> }).__mem = own; return ((t as never)[k] as (...x: unknown[]) => unknown)(...a) } : (t as never)[k]) }), data: { current: { [entity]: [] } } }
    }
    const one = phone(), two = phone()
    expect((await one.api.signIn('signup', 'ann@example.com', 'longenough1')).ok).toBe(true)
    one.data.current[entity] = [{ id: 'r1', name: 'First' }]
    const rw = (p: ReturnType<typeof phone>) => [() => p.data.current, (d: unknown) => { p.data.current = d as typeof p.data.current }] as const
    expect(await one.api.runSync(...rw(one))).toBe('synced')
    expect([...store.recs.values()].map(r => r.id)).toEqual(['r1'])
    // phone two signs in and receives it
    expect((await two.api.signIn('signin', 'ann@example.com', 'longenough1')).ok).toBe(true)
    expect(await two.api.runSync(...rw(two))).toBe('synced')
    expect(two.data.current[entity]).toEqual([{ id: 'r1', name: 'First' }])
    // phone two edits with no signal: kept, reported offline, then sent when the signal is back
    online = false
    two.data.current[entity] = [{ id: 'r1', name: 'Edited offline' }, { id: 'r2', name: 'New' }]
    expect(await two.api.runSync(...rw(two))).toBe('offline')
    expect(two.data.current[entity]).toHaveLength(2)
    online = true
    expect(await two.api.runSync(...rw(two))).toBe('synced')
    expect([...store.recs.values()].map(r => r.id).sort()).toEqual(['r1', 'r2'])
    // phone one picks the edit up; its own unsent edit to another row is not overwritten
    one.data.current[entity] = [{ id: 'r1', name: 'First' }, { id: 'r9', name: 'Unsent' }]
    expect(await one.api.runSync(...rw(one))).toBe('synced')
    expect(one.data.current[entity].find(r => r.id === 'r1')?.name).toBe('Edited offline')
    expect(one.data.current[entity].map(r => r.id).sort()).toEqual(['r1', 'r2', 'r9'])
    // a delete on one phone reaches the other
    two.data.current[entity] = two.data.current[entity].filter(r => r.id !== 'r2')
    await two.api.runSync(...rw(two))
    await one.api.runSync(...rw(one))
    expect(one.data.current[entity].some(r => r.id === 'r2')).toBe(false)
    // an app link opens the right screen
    const mod = { exports: {} as Record<string, unknown> }
    new Function('module', 'exports', res.outputFiles[0].text)(mod, mod.exports)
    const parse = mod.exports.parseLink as (u: string, e: string[]) => unknown
    const scheme = JSON.parse(files['app.json']).expo.scheme
    expect(parse(scheme + '://' + entity + '/abc', [entity])).toEqual({ kind: 'detail', entity, id: 'abc' })
    expect(parse(scheme + '://' + entity + '/new', [entity])).toEqual({ kind: 'form', entity })
    expect(parse(scheme + '://nothing/abc', [entity])).toBeNull()
    expect(parse('other://' + entity, [entity])).toBeNull()
  })
})
