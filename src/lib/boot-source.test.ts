// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { bootSource } from './boot-source'
import { loginKitFiles } from './login-kit/install'
import { sanitizeFiles } from './sanitize-files'
import { POST } from '@/app/api/web-bundle/route'

describe('starting the app in the server bundler', () => {
  it('starts a plain app as before', () => {
    expect(bootSource({ '/src/App.tsx': '' }, '/src/App.tsx')).toContain('render(createElement(App))')
  })
  it('wraps the added screens, sign-in closest to the app', () => {
    const boot = bootSource({ '/src/wyber-login/LoginGate.tsx': '', '/src/wyber-team/TeamGate.tsx': '' }, '/src/App.tsx')
    expect(boot).toContain('createElement(Gate1, null, createElement(Gate0, null, createElement(App)))')
    expect(boot.indexOf('wyber-login/LoginGate')).toBeLessThan(boot.indexOf("import App"))
  })
  it('shows sign-in in the preview of an app that has it', async () => {
    const app = { 'src/App.tsx': { content: 'export default function App() { return <h1>Orders</h1> }' } }
    const r = loginKitFiles(app, { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_abcdefghijklmnop', name: 'Orders' })
    if (!r.ok) throw new Error(r.reason)
    const files = sanitizeFiles({ ...app, ...Object.fromEntries(Object.entries(r.written).map(([p, content]) => [p, { content }])) })
    const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'p' }) }))
    const built = await res.json() as { html: string; error?: string }
    expect(built.error).toBeFalsy()
    expect(built.html).toContain('Create an account')
    expect(built.html).toContain('wyber_saved_data')
    expect(built.html).toContain('.wl-card')
  }, 60_000)
})
