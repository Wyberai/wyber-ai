import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'

let tables: Tables = {}
let signedIn: string | null = 'u1'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
  createServiceClient: () => makeFakeDb(tables),
}))
vi.mock('@/lib/project-access', () => ({ canEditProject: async (_db: unknown, uid: string, pid: string) => tables.projects?.some(p => p.id === pid && p.user_id === uid) ?? false }))
vi.mock('@/lib/project-files/records', () => ({
  loadProjectRecords: async (_db: unknown, p: { name?: string; files?: unknown }) => ({ name: String(p.name ?? ''), files: p.files ?? {}, knowledge: '', memory: '', publishedUrl: null, requests: [{ at: '2026-12-03T10:00:00Z', text: 'A website for a corner bakery in Pune' }], changes: [], restorePoints: [], builds: [], errors: [] }),
}))

const saved = process.env.LAUNCH_PACK
beforeEach(() => { process.env.LAUNCH_PACK = 'on'; signedIn = 'u1'; tables = {} })
afterEach(() => { if (saved === undefined) delete process.env.LAUNCH_PACK; else process.env.LAUNCH_PACK = saved })

const call = (body: object = { projectId: 'p1' }) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/launch-pack', { method: 'POST', body: JSON.stringify(body) })))
const freeForm = { 'src/App.tsx': { path: 'src/App.tsx', content: "export default function App(){return <main><h1>Corner Bakery</h1></main>}", language: 'typescript' }, 'index.html': { path: 'index.html', content: '<title>Corner Bakery in Pune</title>', language: 'html' } }

describe('the ensure route', () => {
  it('answers not found while the switch is off', async () => {
    delete process.env.LAUNCH_PACK
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'B', files: freeForm, project_type: 'website' }] }
    expect((await call()).status).toBe(404)
  })
  it('gives a free-form build the whole pack, saved on the project, written from its real history', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Corner Bakery', files: freeForm, project_type: 'website' }] }
    const res = await call()
    expect(res.status).toBe(200)
    const j = await res.json()
    for (const p of ['SECURITY.md', 'LAUNCH_CHECKLIST.md', 'BUILD_SCORE.md', 'docs/wyber/PRD.md', 'docs/legal/PRIVACY_POLICY.md', 'public/404.html', '.gitignore']) expect(j.added, p).toContain(p)
    expect(j.files['docs/wyber/PRD.md'].content).toContain('A website for a corner bakery in Pune')
    const stored = tables.projects[0].files as Record<string, unknown>
    expect(Object.keys(stored)).toContain('BUILD_SCORE.md')
    expect(Object.keys(stored)).toContain('src/App.tsx')
  })
  it('never replaces a file the person may have edited, and refreshes only the three scorecards when asked', async () => {
    const edited = { ...freeForm, 'docs/wyber/PRD.md': { path: 'docs/wyber/PRD.md', content: 'MY OWN PRD', language: 'markdown' }, 'SECURITY.md': { path: 'SECURITY.md', content: 'OLD SCORECARD', language: 'markdown' } }
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'B', files: edited, project_type: 'website' }] }
    const first = await (await call()).json()
    expect(first.added).not.toContain('docs/wyber/PRD.md')
    expect(first.added).not.toContain('SECURITY.md')
    expect((tables.projects[0].files as Record<string, { content: string }>)['docs/wyber/PRD.md'].content).toBe('MY OWN PRD')
    const again = await (await call({ projectId: 'p1', refresh: true })).json()
    expect(again.added).toContain('SECURITY.md')
    expect(again.added).not.toContain('docs/wyber/PRD.md')
    expect((tables.projects[0].files as Record<string, { content: string }>)['SECURITY.md'].content).toContain('Security checklist')
    expect((tables.projects[0].files as Record<string, { content: string }>)['docs/wyber/PRD.md'].content).toBe('MY OWN PRD')
  })
  it('does nothing when the pack is already complete', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'B', files: freeForm, project_type: 'website' }] }
    await call()
    const second = await (await call()).json()
    expect(second.added).toEqual([])
  })
  it('refuses a signed-out visitor, someone else’s project, a project with no code, and a request with no id', async () => {
    tables = { projects: [{ id: 'p1', user_id: 'other', name: 'B', files: freeForm, project_type: 'website' }] }
    expect((await call()).status).toBe(404)
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'B', files: { 'README.md': { content: 'x' } }, project_type: 'website' }] }
    expect((await call()).status).toBe(400)
    expect((await call({})).status).toBe(400)
    signedIn = null
    expect((await call()).status).toBe(401)
  })
  it('the editor asks for it once the build has finished, in both layouts', () => {
    const c = readFileSync('src/components/editor/LaunchPackEnsurer.tsx', 'utf8')
    expect(c).toContain('if (!projectId || isGenerating || !hasCode || hasPack')
    expect(c).toContain("fetch('/api/launch-pack'")
    for (const f of ['IDELayout', 'MobileLayout']) expect(readFileSync(`src/components/editor/${f}.tsx`, 'utf8'), f).toContain('<LaunchPackEnsurer />')
  })
})
