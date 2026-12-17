import { describe, it, expect } from 'vitest'
import { build, type Plugin } from 'esbuild'
import { DEMO_APPS } from '../app-spec/demo-models'
import { planApp, renderApp } from '../app-spec'
import { findConnection, restoreTeamGate, teamKitFiles, TEAM_DIR } from './screens'
import type { ProjectFiles } from '../backend-kit/screens'
import { runAction } from '../dev-actions/run'

const URL_ = 'https://abcdefghijklmnopqrst.supabase.co'
const jwt = (role: string) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'sig_sig_sig'].join('.')
const base: ProjectFiles = {
  'src/App.tsx': 'export default function App() { return <h1>My shop app home page</h1> }',
  'src/main.tsx': "import { createRoot } from 'react-dom/client'\nimport App from './App'\ncreateRoot(document.getElementById('root')!).render(<App />)\n",
  'src/lib/supabase.ts': `export const c = ['${URL_}', '${jwt('anon')}']`,
  'package.json': '{"dependencies":{}}',
}

describe('installing the team screens', () => {
  it('reads the database the app already uses, and only a public key', () => {
    expect(findConnection(base)).toEqual({ url: URL_, key: jwt('anon') })
    expect(findConnection({ 'src/a.ts': `'${URL_}' '${jwt('service_role')}'` })).toBeNull()
  })
  it('writes screens, script and steps, and leaves the app itself alone', () => {
    const r = teamKitFiles(base, 'Rane Traders')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(Object.keys(r.written)).toEqual(expect.arrayContaining(['src/main.tsx', TEAM_DIR + 'TeamPage.tsx', TEAM_DIR + 'PortalPage.tsx', 'supabase/team-crm.sql', 'docs/TEAM-AND-CLIENTS.md', 'package.json']))
    expect(r.written['src/App.tsx']).toBeUndefined()
    expect(r.written['src/main.tsx']).toContain('<TeamGate><App /></TeamGate>')
  })
  it('changes nothing, and charges nothing, without a connected database', async () => {
    const { 'src/lib/supabase.ts': _gone, ...without } = base
    expect(teamKitFiles(without, 'x').ok).toBe(false)
    await expect(runAction('team-crm', { name: 'x', files: without as never, publishedUrl: null })).rejects.toThrow(/Connect your database/)
  })
  it('puts the link back if a later edit drops it', () => {
    const r = teamKitFiles(base, 'x')
    if (!r.ok) throw new Error('setup')
    const rewritten = { ...base, ...r.written, 'src/main.tsx': base['src/main.tsx'] }
    expect(String(restoreTeamGate(rewritten)['src/main.tsx'])).toContain('wyber-team/TeamGate')
  })
  it('works on an app made by the builder itself', () => {
    const demo = renderApp(planApp(DEMO_APPS[0].prompt, { seed: DEMO_APPS[0].seed }), DEMO_APPS[0].model).files as unknown as ProjectFiles
    const r = teamKitFiles({ ...demo, 'src/lib/db.ts': base['src/lib/supabase.ts'] }, 'Khata')
    expect(r.ok).toBe(true)
  })
})

// A stand-in database for the screens: enough of the Supabase client to click through them.
const FAKE = `
const data = { clients: [{ id: 'c1', name: 'Asha Traders', email: 'asha@x.com', phone: '' }], deals: [], client_notes: [], client_requests: [] }
let user = null; const listeners = []
export function createClient() {
  const q = (table) => {
    const filters = []; let pending = null
    const api = {
      select: () => api, order: () => api,
      eq: (k, v) => { filters.push([k, v]); return api },
      insert: (row) => { data[table].push({ id: table + data[table].length, created_at: new Date().toISOString(), stage: 'lead', status: 'open', value_minor: 0, shared_with_client: false, ...row }); return Promise.resolve({ error: null }) },
      update: (patch) => { pending = patch; return api },
      then: (ok) => { const rows = data[table].filter(r => filters.every(([k, v]) => r[k] === v)); if (pending) rows.forEach(r => Object.assign(r, pending)); return Promise.resolve({ data: rows.map(r => ({ ...r })), error: null }).then(ok) },
    }
    return api
  }
  const signedIn = (email) => { user = { email }; listeners.forEach(f => f('SIGNED_IN', { user })); return Promise.resolve({ data: { session: { user } }, error: null }) }
  return {
    from: q,
    rpc: (name) => Promise.resolve({ data: name === 'my_team_role' ? (user.email === 'owner@x.com' ? 'owner' : null) : name === 'claim_client' ? (user.email === 'asha@x.com' ? 'c1' : null) : true, error: null }),
    auth: {
      getSession: () => Promise.resolve({ data: { session: user ? { user } : null } }),
      onAuthStateChange: (f) => { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } } },
      signInWithPassword: ({ email }) => signedIn(email), signUp: ({ email }) => signedIn(email),
      signOut: () => { user = null; listeners.forEach(f => f('SIGNED_OUT', null)); return Promise.resolve({}) },
    },
  }
}
`

async function bundle(): Promise<string> {
  const r = teamKitFiles(base, 'Rane Traders')
  if (!r.ok) throw new Error('setup')
  const files = { ...base, ...r.written } as Record<string, string>
  const virtual: Plugin = {
    name: 'virtual',
    setup(b) {
      b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'fake', namespace: 'fake' }))
      b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: FAKE, loader: 'js' }))
      b.onResolve({ filter: /^\./ }, a => {
        const parts = (a.importer.replace(/^v:/, '').split('/').slice(0, -1).join('/') + '/' + a.path).split('/')
        const out: string[] = []; for (const p of parts) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p) }
        const base2 = out.join('/'); const hit = [base2, base2 + '.tsx', base2 + '.ts'].find(p => p in files)
        return hit ? { path: hit, namespace: 'v' } : undefined
      })
      b.onResolve({ filter: /^src\/main\.tsx$/ }, () => ({ path: 'src/main.tsx', namespace: 'v' }))
      b.onLoad({ filter: /.*/, namespace: 'v' }, a => ({ contents: files[a.path] ?? '', loader: a.path.endsWith('.css') ? 'empty' : 'tsx', resolveDir: process.cwd() }))
    },
  }
  const out = await build({ entryPoints: ['src/main.tsx'], bundle: true, write: false, jsx: 'automatic', format: 'iife', plugins: [virtual], define: { 'process.env.NODE_ENV': '"production"' }, absWorkingDir: process.cwd() })
  return out.outputFiles[0].text
}

describe('the screens compile', () => {
  it('bundles with the app', async () => { expect((await bundle()).length).toBeGreaterThan(5000) }, 60_000)
})

const run = process.env.LOCAL_CHROME_PATH ? describe : describe.skip
run('the screens in a real browser', () => {
  it('owner adds a note and shares it; the client sees it and replies', async () => {
    const puppeteer = await import('puppeteer-core')
    const browser = await puppeteer.default.launch({ executablePath: process.env.LOCAL_CHROME_PATH, headless: true })
    try {
      const page = await browser.newPage()
      const errors: string[] = []
      page.on('pageerror', e => errors.push(String((e as Error).message)))
      await page.setRequestInterception(true)
      const js = await bundle()
      page.on('request', r => { void r.respond({ contentType: 'text/html', body: `<!doctype html><body><div id="root"></div><script>${js.replace(/<\/script/g, '<\\/script')}</script></body>` }) })
      await page.goto('https://shop.test/')
      const has = (t: string) => page.waitForFunction((x: string) => document.body.innerText.includes(x), { timeout: 8000 }, t)
      const press = (t: string) => page.evaluate((x: string) => { const b = [...document.querySelectorAll('button')].find(el => el.textContent?.trim() === x); if (!b) throw new Error('no button ' + x); b.click() }, t)
      const signIn = async (email: string) => { await page.waitForSelector('input[type=email]'); await page.type('input[type=email]', email); await page.type('input[type=password]', 'password123'); await press('Sign in') }

      await has('My shop app home page')
      await page.evaluate(() => { location.hash = '#/team' })
      await signIn('owner@x.com')
      await has('Asha Traders')
      await press('Asha Traders')
      await has('Notes')
      await page.type('textarea[name=body]', 'Your order is ready')
      await page.click('input[name=share]')
      await press('Save note')
      await has('the client can see this')
      await press('Sign out')

      await page.evaluate(() => { location.hash = '#/portal' })
      await signIn('asha@x.com')
      await has('Your order is ready')
      await page.type('textarea[name=body]', 'I will collect it tomorrow')
      await press('Send')
      await has('we have it')
      await press('Sign out')

      await signIn('stranger@x.com')
      await has('We have no page for stranger@x.com')
      expect(errors).toEqual([])
    } finally { await browser.close() }
  }, 90_000)
})
