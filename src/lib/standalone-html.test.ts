import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { WYBER_BRIDGE_SCRIPT } from './wyber-preview/bridge'
import { standaloneFileName, toStandaloneHtml } from './standalone-html'

let tables: Tables = {}
let signedIn: string | null = 'u1'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
  createServiceClient: () => makeFakeDb(tables),
}))
vi.mock('@/lib/project-access', () => ({ canEditProject: async (_db: unknown, uid: string, pid: string) => tables.projects?.some(p => p.id === pid && p.user_id === uid) ?? false }))
vi.mock('@/lib/project-files/records', () => ({ loadProjectRecords: async () => ({}) }))

beforeEach(() => { signedIn = 'u1'; tables = {} })

describe('one HTML file from the preview page', () => {
  const page = `<!DOCTYPE html><html><head><title>Wyber Preview</title></head><body><div id="root"></div><script type="module">app()</script>${WYBER_BRIDGE_SCRIPT}</body></html>`
  it('takes out the editor helper and keeps the app', () => {
    const out = toStandaloneHtml(page, 'Gym Hub')
    expect(out).not.toContain(WYBER_BRIDGE_SCRIPT)
    expect(out).toContain('<script type="module">app()</script>')
    expect(out).toContain('<title>Gym Hub</title>')
  })
  it('a name with markup in it cannot break the page', () => {
    expect(toStandaloneHtml(page, 'A </title><script>x()</script>')).toContain('<title>A &lt;/title&gt;&lt;script&gt;x()&lt;/script&gt;</title>')
    expect(toStandaloneHtml(page, '')).toContain('<title>My app</title>')
  })
  it('says what the file needs (an internet connection for the CDN) right at the top', () => {
    const out = toStandaloneHtml(page, 'x')
    expect(out.indexOf('Built with WyberAi')).toBeGreaterThan(-1)
    expect(out.indexOf('Built with WyberAi')).toBeLessThan(out.indexOf('<html'))
    expect(out).toContain('needs an internet connection')
  })
  it('file names are plain', () => {
    expect(standaloneFileName('Gym Member Hub!')).toBe('gym-member-hub.html')
    expect(standaloneFileName('   ')).toBe('app.html')
    expect(standaloneFileName(undefined)).toBe('app.html')
    expect(standaloneFileName('../../etc/passwd')).toBe('etc-passwd.html')
  })
})

describe('the export route, format "html"', () => {
  const files = { 'src/App.tsx': { content: 'export default function App(){return <div>Hello standalone</div>}' } }
  const ask = (body: object = { projectId: 'p1', format: 'html' }) => import('@/app/api/export/route').then(m => m.POST(new NextRequest('https://x.test/api/export', { method: 'POST', body: JSON.stringify(body) })))
  it('returns a single HTML file named after the project, built from the owner’s saved files', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Gym Hub', files, project_type: 'app' }] }
    const res = await ask()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="gym-hub.html"')
    const html = await res.text()
    expect(html).toContain('<title>Gym Hub</title>')
    expect(html).toContain('Hello standalone')
    expect(html).not.toContain(WYBER_BRIDGE_SCRIPT)
  })
  it('refuses a mobile app, somebody else’s project, a signed-out visitor, and a secret key in the code', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'M', files, project_type: 'mobile' }] }
    expect((await ask()).status).toBe(400)
    tables = { projects: [{ id: 'p1', user_id: 'other', name: 'x', files, project_type: 'app' }] }
    expect((await ask()).status).toBe(404)
    signedIn = null
    expect((await ask()).status).toBe(401)
    signedIn = 'u1'
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'x', project_type: 'app', files: { 'src/App.tsx': { content: "const K = 'sk_live_" + 'a'.repeat(30) + "'\nexport default function App(){return <div>{K}</div>}" } } }] }
    const blocked = await ask()
    expect(blocked.status).toBe(400)
    expect((await blocked.json()).error).toContain('Stripe secret key')
  })
  it('the download button is in the Developer part of the Knowledge panel and hidden for mobile projects', () => {
    const k = readFileSync('src/components/editor/KnowledgePanel.tsx', 'utf8')
    expect(k).toContain("format: 'html'")
    // By what the project is, not only its type: the phone editor does not set the type (found live, 8 Dec).
    expect(k).toContain('isPhoneProject(')
    expect(k).toContain('{!phone && (')
    expect(k).toContain('Download as one HTML file')
  })
})
