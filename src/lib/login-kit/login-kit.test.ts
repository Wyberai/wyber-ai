// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { transformSync } from 'esbuild'
import { LOGIN_SQL } from './schema'
import { CORE_TS, NATIVE_GATE_TSX, WEB_GATE_TSX } from './source'
import { hasLogin, lockFor, loginKitFiles, removeLoginKit } from './install'
import { restoreLoginGate } from './gate'
import { fakeSupabase, SUPABASE_STUB } from './fake-supabase'

const URL_ = 'https://abcdefghijklmnopqrst.supabase.co'
const KEY = 'sb_publishable_abcdefghijklmnop'
const input = { url: URL_, key: KEY, name: 'Test app' }

describe('the database rules', () => {
  let db: PGlite
  const A = '00000000-0000-4000-8000-00000000000a'
  const B = '00000000-0000-4000-8000-00000000000b'
  const as = async (who: string | null, sql: string) => {
    await db.exec(`reset role; select set_config('request.uid', '${who ?? ''}', false); set role ${who ? 'authenticated' : 'anon'};`)
    try { return (await db.query<Record<string, unknown>>(sql)).rows } finally { await db.exec('reset role') }
  }
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(SUPABASE_STUB)
    await db.exec(LOGIN_SQL)
    await db.exec(LOGIN_SQL) // running it again must be harmless
    await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@x.com'), ('${B}', 'b@x.com')`)
    await as(A, `insert into wyber_saved_data (user_id, key, value) values ('${A}', 'k', 'secret of A')`)
  }, 60_000)

  it('shows a person only their own rows', async () => {
    expect(await as(A, 'select * from wyber_saved_data')).toHaveLength(1)
    expect(await as(B, 'select * from wyber_saved_data')).toHaveLength(0)
  })
  it('stops writing, changing or deleting someone else’s rows', async () => {
    await expect(as(B, `insert into wyber_saved_data (user_id, key, value) values ('${A}', 'x', 'y')`)).rejects.toThrow()
    expect(await as(B, `update wyber_saved_data set value = 'taken' returning *`)).toHaveLength(0)
    expect(await as(B, `delete from wyber_saved_data returning *`)).toHaveLength(0)
  })
  it('gives a visitor who is not signed in nothing at all', async () => {
    await expect(as(null, 'select * from wyber_saved_data')).rejects.toThrow()
  })
})

describe('adding it to a project', () => {
  const web = { 'src/App.tsx': 'export default function App() { return <div/> }', 'src/main.tsx': "import App from './App'\nrender(<App />)\n" }

  it('wraps a web app and locks all of it', () => {
    const r = loginKitFiles(web, input)
    expect(r.ok && r.lock).toBe('all')
    if (!r.ok) return
    expect(r.written['src/main.tsx']).toContain('<LoginGate><App /></LoginGate>')
    expect(r.written['src/main.tsx'].indexOf('wyber-login/LoginGate')).toBeLessThan(r.written['src/main.tsx'].indexOf("'./App'"))
    expect(r.written['supabase/login.sql']).toContain('row level security')
  })
  it('keeps a website open and offers sign-in; a SaaS locks only the product', () => {
    expect(lockFor(web, 'website')).toBe(false)
    expect(lockFor({ 'src/App.tsx': "if (hash.startsWith('#/app')) return <ProductApp />" }, 'saas')).toBe('#/app')
    expect(lockFor(web, 'webapp', 'button')).toBe(false)
  })
  it('writes a start file when the app has none, and takes it away again', () => {
    const files: Record<string, string> = { 'src/App.tsx': web['src/App.tsx'] }
    const r = loginKitFiles(files, input)
    if (!r.ok) throw new Error(r.reason)
    const added = { ...files, ...r.written }
    expect(hasLogin(added)).toBe(true)
    const off = removeLoginKit(added)
    expect(off.deleted).toContain('src/main.tsx')
    expect(off.deleted).toContain('src/wyber-login/core.ts')
  })
  it('restores the original start file on removal', () => {
    const r = loginKitFiles(web, input)
    if (!r.ok) throw new Error(r.reason)
    expect(removeLoginKit({ ...web, ...r.written }).written['src/main.tsx']).toBe(web['src/main.tsx'])
  })
  it('puts the wrapper back if a later change drops it', () => {
    const r = loginKitFiles(web, input)
    if (!r.ok) throw new Error(r.reason)
    const rewritten = { ...web, ...r.written, 'src/main.tsx': web['src/main.tsx'] }
    expect(restoreLoginGate(rewritten)['src/main.tsx']).toContain('<LoginGate>')
  })
  it('wraps a phone app, and unwraps it', () => {
    const phone = { 'App.tsx': "import { View } from 'react-native'\nexport default function App() {\n  return <View />\n}\n" }
    const r = loginKitFiles(phone, { ...input, projectType: 'mobile' })
    if (!r.ok) throw new Error(r.reason)
    expect(r.phone).toBe(true)
    expect(r.written['App.tsx']).toContain('<LoginGate><App /></LoginGate>')
    expect(r.written['App.tsx']).not.toContain('export default function App(')
    expect(() => transformSync(r.written['App.tsx'], { loader: 'tsx' })).not.toThrow()
    const back = removeLoginKit({ ...phone, ...r.written }).written['App.tsx']
    expect(back).not.toContain('wyber-login')
    expect(back).toContain('export default App')
    expect(() => transformSync(back, { loader: 'tsx' })).not.toThrow()
  })
  it('never puts a private key into an app', () => {
    const service = 'x.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.y'
    for (const key of [service, 'sb_secret_abcdefghijklmnop', 'anything']) expect(loginKitFiles(web, { ...input, key }).ok).toBe(false)
  })
  it('ships code that parses', () => {
    for (const [source, loader] of [[CORE_TS, 'ts'], [WEB_GATE_TSX, 'tsx'], [NATIVE_GATE_TSX, 'tsx']] as const) expect(() => transformSync(source, { loader })).not.toThrow()
  })
})

type Cloud = {
  start(): Promise<void>; signUp(e: string, p: string): Promise<{ ok: boolean }>; signIn(e: string, p: string): Promise<{ ok: boolean }>
  signOut(force?: boolean): Promise<boolean>; wrote(k: string): void; flush(): Promise<boolean>; state(): string
}

describe('signing in and saving, against a stand-in for Supabase with the real rules', () => {
  let server: Awaited<ReturnType<typeof fakeSupabase>>
  const device = () => {
    const data = new Map<string, string>()
    const code = transformSync(CORE_TS, { loader: 'ts', format: 'cjs' }).code
    const mod = { exports: {} as { createCloud: (d: unknown) => Cloud } }
    new Function('require', 'module', 'exports', 'fetch', code)(() => ({ SUPABASE_URL: URL_, SUPABASE_KEY: KEY }), mod, mod.exports, server.fetch)
    const cloud = mod.exports.createCloud({ get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: string) => { data.set(k, v) }, remove: async (k: string) => { data.delete(k) } })
    const write = (k: string, v: string) => { data.set(k, v); cloud.wrote(k) }
    return { data, cloud, write }
  }
  beforeAll(async () => { server = await fakeSupabase() }, 60_000)

  it('carries a person’s data to a second device, and hides it from the next person on the first', async () => {
    const phone = device()
    await phone.cloud.start()
    expect((await phone.cloud.signUp('asha@x.com', 'password123')).ok).toBe(true)
    phone.write('orders', '["rice"]')
    expect(await phone.cloud.flush()).toBe(true)

    const laptop = device()
    laptop.write('orders', '["sample"]') // what the app seeds before anyone signs in
    expect((await laptop.cloud.signIn('asha@x.com', 'password123')).ok).toBe(true)
    expect(laptop.data.get('orders')).toBe('["rice"]')

    expect(await laptop.cloud.signOut()).toBe(true)
    expect(laptop.data.has('orders')).toBe(false)
    await laptop.cloud.signUp('ravi@x.com', 'password123')
    expect(laptop.data.has('orders')).toBe(false)
  })

  it('keeps sign-in tokens out of the database', async () => {
    const d = device()
    await d.cloud.signUp('meena@x.com', 'password123')
    d.write('wyber-team-auth', 'a token')
    d.write('sb-xyz-auth-token', 'a token')
    d.write('notes', '[1]')
    await d.cloud.flush()
    expect((await server.rows()).map(r => r.key)).not.toContain('wyber-team-auth')
    expect((await server.rows()).map(r => r.key)).not.toContain('sb-xyz-auth-token')
    expect((await server.rows()).map(r => r.key)).toContain('notes')
  })

  it('does not lose a change made while offline', async () => {
    const d = device()
    await d.cloud.signUp('kiran@x.com', 'password123')
    d.write('list', '[1]'); await d.cloud.flush()
    server.setDown(true)
    d.write('list', '[1,2]')
    expect(await d.cloud.flush()).toBe(false)
    expect(await d.cloud.signOut()).toBe(false) // refuses to throw the change away
    server.setDown(false)
    await d.cloud.start()
    expect(d.data.get('list')).toBe('[1,2]')
    expect((await server.rows()).find(r => r.key === 'list')?.value).toBe('[1,2]')
  })

  it('removes on this device what was deleted on another', async () => {
    const one = device(); const two = device()
    await one.cloud.signUp('lata@x.com', 'password123')
    one.write('draft', 'x'); one.write('keep', 'y'); await one.cloud.flush()
    await two.cloud.signIn('lata@x.com', 'password123')
    one.data.delete('draft'); one.cloud.wrote('draft'); await one.cloud.flush()
    await two.cloud.start()
    expect(two.data.has('draft')).toBe(false)
    expect(two.data.get('keep')).toBe('y')
  })

  it('says so when the table was never made', async () => {
    const bare = await fakeSupabase({ withoutTable: true })
    const saved = server; server = bare
    const d = device()
    await d.cloud.signUp('nobody@x.com', 'password123')
    d.write('a', '1')
    expect(await d.cloud.flush()).toBe(false)
    expect(d.cloud.state()).toBe('no-table')
    expect(d.data.get('a')).toBe('1')
    server = saved
  }, 60_000)
})

describe('signing in with Google and the like', () => {
  const web = { 'src/App.tsx': 'export default function App() { return <div/> }', 'src/main.tsx': "import App from './App'\nrender(<App />)\n" }

  it('offers only what was asked for, and keeps it on update', () => {
    const first = loginKitFiles(web, { ...input, providers: ['google', 'nonsense'] })
    expect(first.ok && first.written['src/wyber-login/config.ts']).toContain('PROVIDERS: string[] = ["google"]')
    if (!first.ok) return
    const again = loginKitFiles({ ...web, ...first.written }, input)
    expect(again.ok && again.written['src/wyber-login/config.ts']).toContain('["google"]')
  })

  it('finishes only a sign-in that began on this device', async () => {
    const js = transformSync(CORE_TS.replace("import { SUPABASE_URL, SUPABASE_KEY } from './config'", "const SUPABASE_URL = 'https://x.supabase.co', SUPABASE_KEY = 'k'"), { loader: 'ts', format: 'cjs' }).code
    const mod = { exports: {} as Record<string, any> }
    new Function('module', 'exports', js)(mod, mod.exports)
    const kept = new Map<string, string>()
    const cloud = mod.exports.createCloud({ get: async (k: string) => kept.get(k) ?? null, set: async (k: string, v: string) => kept.set(k, v), remove: async (k: string) => kept.delete(k) })
    // A link somebody else made: nothing here started it, so it signs nobody in.
    expect(await cloud.finishProvider('?code=planted')).toEqual({ handled: false, message: '' })
    const to = await cloud.providerUrl('azure', 'https://shop.example/')
    expect(to).toContain('/auth/v1/authorize?provider=azure')
    expect(to).toContain('code_challenge_method=s256&scopes=email')
    expect(await cloud.finishProvider('?error_description=Not+allowed')).toEqual({ handled: true, message: 'Not allowed' })
    expect(kept.has('wyber-login:verifier')).toBe(false)
    // Started and given up: a later ?code= belongs to the app, not to sign-in.
    await cloud.providerUrl('google', 'https://shop.example/')
    kept.set('wyber-login:verifier', kept.get('wyber-login:verifier')!.replace(/^\d+/, String(Date.now() - 11 * 60_000)))
    expect(await cloud.finishProvider('?code=SAVE10')).toEqual({ handled: false, message: '' })
    expect(kept.has('wyber-login:verifier')).toBe(false)
  })
})
