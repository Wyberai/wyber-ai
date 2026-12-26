// @vitest-environment node
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { transformSync } from 'esbuild'
import { CORE_TS } from '../login-kit/source'
import { appCloudKitFiles, codeGate, hasLogin, removeLoginKit } from '../login-kit/install'
import { handle, MAX_VALUE, type Code, type Row, type Session, type Store } from './handler'
import { APP_CLOUD_KEY, appCloudReady, usesAppCloud } from './config'
import { mergeValues } from './merge'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const urlOf = (id: string) => `https://wyber.test/api/app-cloud/${id}`
const copy = <T,>(v: T): T => (v === null || v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T))

function server() {
  const members = new Set<string>()
  const codes = new Map<string, Code>()
  const sessions = new Map<string, Session>()
  const data = new Map<string, Row>()
  const at = (p: string, k: string) => `${p}|${k}`
  const store: Store = {
    isMember: async (p, e) => members.has(at(p, e)),
    code: async (p, e) => copy(codes.get(at(p, e)) ?? null),
    saveCode: async (p, e, c) => { if (c) codes.set(at(p, e), copy(c)); else codes.delete(at(p, e)) },
    session: async id => copy(sessions.get(id) ?? null),
    saveSession: async s => { sessions.set(s.id, copy(s)) },
    endSession: async id => { sessions.delete(id) },
    rows: async p => [...data].filter(([k]) => k.startsWith(`${p}|`)).map(([, r]) => copy(r)),
    write: async (p, key, value, was) => {
      if ((data.get(at(p, key))?.version ?? 0) !== was) return false
      data.set(at(p, key), { key, value, version: was + 1 })
      return true
    },
    remove: async (p, k) => { data.delete(at(p, k)) },
  }
  const mail: { to: string; html: string }[] = []
  const state = { now: 1_000_000 }
  const ask = async (projectId: string, method: string, address: string, body?: unknown, token?: string) => {
    const url = new URL(address, 'https://x.test/')
    return handle(
      { store, secret: 's'.repeat(32), project: { id: projectId, name: 'Salon <b>', ownerEmail: projectId === A ? 'Owner@a.test' : 'owner@b.test' }, now: state.now, allow: async () => true, send: async (to, _s, html) => { mail.push({ to, html }) } },
      { method, path: url.pathname.slice(1), query: url.searchParams, token: token ?? null, body },
    )
  }
  const codeFor = async (projectId: string, email: string) => {
    mail.length = 0
    await ask(projectId, 'POST', 'auth/v1/otp', { email })
    return />(\d{6})<\/strong>/.exec(mail[0]?.html ?? '')?.[1]
  }
  const signIn = async (projectId: string, email: string) => {
    const reply = await ask(projectId, 'POST', 'auth/v1/verify', { email, token: await codeFor(projectId, email) })
    return reply.json as { access_token: string; refresh_token: string }
  }
  return { members, data, mail, state, ask, codeFor, signIn, add: (p: string, e: string) => members.add(at(p, e)), drop: (p: string, e: string) => members.delete(at(p, e)) }
}

describe('who gets in', () => {
  it('sends a code to the owner and to people they added, and answers strangers the same way without sending one', async () => {
    const s = server()
    s.add(A, 'staff@a.test')
    expect(await s.codeFor(A, 'owner@a.test')).toMatch(/^\d{6}$/)
    expect(await s.codeFor(A, 'staff@a.test')).toMatch(/^\d{6}$/)
    const stranger = await s.ask(A, 'POST', 'auth/v1/otp', { email: 'someone@else.test' })
    const known = await s.ask(A, 'POST', 'auth/v1/otp', { email: 'owner@a.test' })
    expect(stranger).toEqual(known)
    expect(s.mail.filter(m => m.to === 'someone@else.test')).toHaveLength(0)
  })

  it('stops after five wrong codes, after ten minutes, and on a second use', async () => {
    const s = server()
    const code = (await s.codeFor(A, 'owner@a.test'))!
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) expect((await s.ask(A, 'POST', 'auth/v1/verify', { email: 'owner@a.test', token: wrong })).status).toBe(400)
    expect((await s.ask(A, 'POST', 'auth/v1/verify', { email: 'owner@a.test', token: code })).status).toBe(400)
    const late = await s.codeFor(A, 'owner@a.test')
    s.state.now += 601_000
    expect((await s.ask(A, 'POST', 'auth/v1/verify', { email: 'owner@a.test', token: late })).status).toBe(400)
    const good = await s.codeFor(A, 'owner@a.test')
    expect((await s.ask(A, 'POST', 'auth/v1/verify', { email: 'owner@a.test', token: good })).status).toBe(200)
    expect((await s.ask(A, 'POST', 'auth/v1/verify', { email: 'owner@a.test', token: good })).status).toBe(400)
  })

  it('keeps each app to its own records and refuses made-up or borrowed tokens', async () => {
    const s = server()
    const a = await s.signIn(A, 'owner@a.test')
    await s.ask(A, 'POST', 'rest/v1/wyber_saved_data', [{ key: 'k', value: '"of A"', project_id: B }], a.access_token)
    const b = await s.signIn(B, 'owner@b.test')
    expect((await s.ask(B, 'GET', 'rest/v1/wyber_saved_data', null, b.access_token)).json).toEqual([])
    const [body, mac] = a.access_token.split('.')
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), p: B })).toString('base64url')
    for (const token of [a.access_token, `${forged}.${mac}`, 'nonsense', undefined]) {
      expect((await s.ask(B, 'GET', 'rest/v1/wyber_saved_data', null, token)).status).toBe(401)
      expect((await s.ask(B, 'POST', 'rest/v1/wyber_saved_data', [{ key: 'k', value: '1' }], token)).status).toBe(401)
    }
    expect((await s.ask(B, 'POST', 'auth/v1/token?grant_type=refresh_token', { refresh_token: a.refresh_token })).status).toBe(401)
  })

  it('shuts a removed person out at once, and a signed-out or expired token too', async () => {
    const s = server()
    s.add(A, 'staff@a.test')
    const staff = await s.signIn(A, 'staff@a.test')
    s.drop(A, 'staff@a.test')
    expect((await s.ask(A, 'GET', 'rest/v1/wyber_saved_data', null, staff.access_token)).status).toBe(401)
    expect((await s.ask(A, 'POST', 'auth/v1/token?grant_type=refresh_token', { refresh_token: staff.refresh_token })).status).toBe(401)
    const owner = await s.signIn(A, 'owner@a.test')
    const next = (await s.ask(A, 'POST', 'auth/v1/token?grant_type=refresh_token', { refresh_token: owner.refresh_token })).json as { access_token: string }
    // The old refresh token stops working once it has been used.
    expect((await s.ask(A, 'POST', 'auth/v1/token?grant_type=refresh_token', { refresh_token: owner.refresh_token })).status).toBe(401)
    await s.ask(A, 'POST', 'auth/v1/logout', null, next.access_token)
    expect((await s.ask(A, 'GET', 'rest/v1/wyber_saved_data', null, next.access_token)).status).toBe(401)
    const last = await s.signIn(A, 'owner@a.test')
    s.state.now += 3_601_000
    expect((await s.ask(A, 'GET', 'rest/v1/wyber_saved_data', null, last.access_token)).status).toBe(401)
  })

  it('limits how much one app can store', async () => {
    const s = server()
    const a = await s.signIn(A, 'owner@a.test')
    const save = (key: string, size: number) => s.ask(A, 'POST', 'rest/v1/wyber_saved_data', [{ key, value: 'x'.repeat(size) }], a.access_token)
    expect((await save('big', MAX_VALUE + 1)).status).toBe(400)
    for (let i = 0; i < 5; i++) expect((await save(`k${i}`, MAX_VALUE)).status).toBe(201)
    expect((await save('k5', MAX_VALUE)).status).toBe(413)
  })
})

describe('two devices saving at once', () => {
  const list = (...ids: (string | [string, string])[]) => JSON.stringify(ids.map(x => (Array.isArray(x) ? { id: x[0], note: x[1] } : { id: x, note: '' })))
  const ids = (v: string) => (JSON.parse(v) as { id: string }[]).map(r => r.id).sort()

  it('keeps both people’s new records and honours deletions', () => {
    expect(ids(mergeValues(list('1'), list('1', '2'), list('1', '3')))).toEqual(['1', '2', '3'])
    expect(ids(mergeValues(list('1', '2'), list('1'), list('1', '2', '3')))).toEqual(['1', '3'])
    expect(ids(mergeValues(list('1', '2'), list('1', '2', '4'), list('1')))).toEqual(['1', '4'])
    expect(JSON.parse(mergeValues(list('1'), list(['1', 'mine']), list('1')))[0].note).toBe('mine')
    expect(JSON.parse(mergeValues(list('1'), list('1'), list(['1', 'theirs'])))[0].note).toBe('theirs')
    expect(mergeValues(undefined, 'plain text', '"other"')).toBe('plain text')
  })

  type Cloud = { sendCode(e: string): Promise<{ ok: boolean }>; useCode(e: string, c: string): Promise<{ ok: boolean }>; start(): Promise<void>; wrote(k: string): void; flush(): Promise<boolean> }
  const s = server()
  let offline = false
  const net = async (address: string, init: RequestInit = {}) => {
    if (offline) throw new Error('offline')
    const url = new URL(address)
    const path = url.pathname.replace(`/api/app-cloud/${A}/`, '') + url.search
    const reply = await s.ask(A, init.method ?? 'GET', path, init.body ? JSON.parse(String(init.body)) : null, (init.headers as Record<string, string>).Authorization?.slice(7))
    return new Response(reply.json === undefined ? null : JSON.stringify(reply.json), { status: reply.status })
  }
  // The real code that runs inside the app.
  const device = () => {
    const held = new Map<string, string>()
    const code = transformSync(CORE_TS, { loader: 'ts', format: 'cjs' }).code
    const mod = { exports: {} as { createCloud: (d: unknown) => Cloud } }
    new Function('require', 'module', 'exports', 'fetch', code)(() => ({ SUPABASE_URL: urlOf(A), SUPABASE_KEY: APP_CLOUD_KEY }), mod, mod.exports, net)
    const make = () => mod.exports.createCloud({ get: async (k: string) => held.get(k) ?? null, set: async (k: string, v: string) => { held.set(k, v) }, remove: async (k: string) => { held.delete(k) } })
    let cloud = make()
    return {
      held,
      async signIn(email: string) { await cloud.start(); s.mail.length = 0; await cloud.sendCode(email); await cloud.useCode(email, />(\d{6})<\/strong>/.exec(s.mail[0].html)![1]) },
      async reopen() { cloud = make(); await cloud.start() },
      async save(v: string) { held.set('bookings', v); cloud.wrote('bookings'); await cloud.flush() },
      get: () => ids(held.get('bookings')!),
    }
  }

  beforeAll(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
  afterEach(() => { offline = false })

  it('shows one set of records to the owner and staff, including changes made while offline', async () => {
    s.add(A, 'staff@a.test')
    const owner = device(), staff = device()
    owner.held.set('bookings', list('1'))
    await owner.signIn('owner@a.test')
    await owner.save(list('1'))
    await staff.signIn('staff@a.test')
    expect(staff.get()).toEqual(['1'])

    await owner.save(list('1', '2'))
    await staff.save(list('1', '3'))
    await owner.reopen(); await staff.reopen()
    expect(owner.get()).toEqual(['1', '2', '3'])
    expect(staff.get()).toEqual(['1', '2', '3'])

    offline = true
    await staff.save(list('1', '2', '3', '4'))
    offline = false
    await owner.save(list('1', '3', '5'))
    await staff.reopen()
    await staff.reopen()
    // 2 was deleted by the owner and stays deleted; what each added is kept.
    expect(staff.get()).toEqual(['1', '3', '4', '5'])
    await owner.reopen()
    expect(owner.get()).toEqual(['1', '3', '4', '5'])
  })
})

describe('the separate database', () => {
  it('gives the public key nothing at all', async () => {
    const db = new PGlite()
    await db.exec('create role anon nologin; create role authenticated nologin;')
    const sql = readFileSync('src/lib/app-cloud/schema.sql', 'utf8')
    await db.exec(sql)
    await db.exec(sql) // running it again must be harmless
    for (const role of ['anon', 'authenticated']) {
      for (const table of ['app_codes', 'app_members', 'app_sessions', 'app_data']) {
        await db.exec(`set role ${role}`)
        await expect(db.query(`select * from ${table}`)).rejects.toThrow(/permission denied/)
        await db.exec('reset role')
      }
    }
  }, 60_000)
})

describe('putting it in an app', () => {
  const web = { 'src/App.tsx': 'export default function App() { return <div/> }', 'src/main.tsx': "import App from './App'\nrender(<App />)\n" }
  const input = { url: urlOf(A), key: APP_CLOUD_KEY, name: 'Salon' }

  it('writes sign-in by code, points it at this app only, and comes out cleanly', () => {
    const r = appCloudKitFiles(web, input)
    if (!r.ok) throw new Error(r.reason)
    const files = { ...web, ...r.written }
    expect(hasLogin(files)).toBe(true)
    expect(usesAppCloud(files, A)).toBe(true)
    expect(usesAppCloud(files, B)).toBe(false)
    expect(r.written['src/wyber-login/LoginGate.tsx']).toContain('Email me a code')
    expect(r.written['src/wyber-login/LoginGate.tsx']).not.toContain('type="password"')
    expect(r.written['supabase/login.sql']).toBeUndefined()
    expect(() => transformSync(codeGate(), { loader: 'tsx' })).not.toThrow()
    expect(removeLoginKit(files).written['src/main.tsx']).toBe(web['src/main.tsx'])
  })

  it('refuses a phone app', () => {
    expect(appCloudKitFiles({ 'App.tsx': "import {View} from 'react-native'" }, { ...input, projectType: 'mobile' }).ok).toBe(false)
  })

  it('is off unless switched on and set up', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_CLOUD', '')
    expect(appCloudReady()).toBe(false)
    vi.stubEnv('NEXT_PUBLIC_APP_CLOUD', 'on')
    expect(appCloudReady()).toBe(false)
    vi.stubEnv('APP_CLOUD_SUPABASE_URL', 'https://x.supabase.co')
    vi.stubEnv('APP_CLOUD_SERVICE_KEY', 'k')
    vi.stubEnv('APP_CLOUD_SECRET', 's'.repeat(32))
    expect(appCloudReady()).toBe(true)
    vi.unstubAllEnvs()
  })
})
