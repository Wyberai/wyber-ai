import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import JSZip from 'jszip'
import { NextRequest } from 'next/server'
import { planImport, wrapperFolder, isSecretFile, needsConfirmation, MAX_FILE_CHARS, type ImportPlan } from './collect'

const entries = (files: Record<string, string>, prefix = '') => Object.entries(files).map(([path, text]) => ({ path: prefix + path, read: async () => text }))
const plan = (files: Record<string, string>, prefix = '', maxFiles = 150) => planImport(entries(files, prefix), { source: 'zip', maxFiles })
const ok = (p: ImportPlan) => { if (!p.ok) throw new Error(p.error); return p }
const left = (p: ImportPlan) => (p.report?.leftOut ?? []).map(x => x.path)

const NEXT = {
  'package.json': '{"dependencies":{"next":"15","react":"19"}}',
  'next.config.mjs': 'export default {}', '.gitignore': 'node_modules',
  'src/app/page.tsx': 'export default function Home() { return <main>HOME</main> }',
  'src/app/build-order/page.tsx': 'export default () => null', 'app/build/page.tsx': 'export default () => null',
  'src/lib/distance.ts': 'export const d = 1', 'supabase/migrations/001.sql': 'create table a (id int);',
}
const REACT = { 'package.json': '{"dependencies":{"react":"19"},"devDependencies":{"vite":"6"}}', 'src/App.tsx': 'export default function App() { return <main>hi</main> }', 'src/lib/distance.ts': 'export const d = 1' }

describe('the folder a ZIP wraps things in', () => {
  it('is removed only when it is a wrapper', () => {
    expect(wrapperFolder(['my-app/package.json', 'my-app/src/a.ts'])).toBe('my-app/')
    expect(wrapperFolder(['package.json', 'src/a.ts'])).toBe('')
    expect(wrapperFolder(['src/a.ts', 'src/b.ts'])).toBe('')
    expect(wrapperFolder(['my-app/a.ts', '__MACOSX/x', '.DS_Store'])).toBe('my-app/')
  })
})

describe('a Next.js project', () => {
  it.each(['', 'shop/'])('keeps every file at its own path, unchanged (top folder "%s")', async prefix => {
    const p = ok(await plan(NEXT, prefix))
    expect(Object.keys(p.files).sort()).toEqual(Object.keys(NEXT).sort())
    expect((p.files['src/app/page.tsx'] as { content: string }).content).toBe(NEXT['src/app/page.tsx'])
    expect(p.framework).toBe('next')
  })
  it('says plainly that it will not run, and needs confirming', async () => {
    const p = ok(await plan(NEXT))
    expect(p.report.notes[0]).toContain('cannot run Next.js')
    expect(needsConfirmation(p.report)).toBe(true)
  })
})

describe('projects that are refused instead of reported as a success', () => {
  it.each([
    [{ 'pubspec.yaml': 'name: a', 'lib/main.dart': 'void main(){}', 'web/index.html': '<html/>', 'web/manifest.json': '{}' }, 'Flutter'],
    [{ 'app.py': 'print()', 'requirements.txt': 'flask' }, 'Python'],
    [{ 'android/app/src/main/AndroidManifest.xml': '<m/>', 'README.md': 'x' }, 'native mobile'],
  ])('%#', async (files, reason) => {
    const p = await plan(files)
    expect(p.ok).toBe(false)
    if (!p.ok) expect(p.error).toContain(reason)
  })
})

describe('what is left out, and saying so', () => {
  it('skips installed packages and top-level build output only, with a count', async () => {
    const p = ok(await plan({ ...REACT, 'node_modules/x/i.js': '', 'node_modules/y/i.js': '', 'dist/a.js': '', '.git/config': '', 'src/build/step.ts': 'export {}' }))
    expect(left(p)).toEqual(expect.arrayContaining(['node_modules/', 'dist/', '.git/']))
    expect(p.report.leftOut.find(x => x.path === 'node_modules/')!.reason).toContain('2 files')
    expect(p.files['src/build/step.ts']).toBeDefined()
  })
  it('never imports secret files, but keeps their examples', async () => {
    const p = ok(await plan({ ...REACT, '.env': 'A=1', '.env.local': 'B=2', 'env.json': '{}', 'certs/server.pem': 'x', 'serviceAccountKey.json': '{}', '.env.example': 'A=' }))
    for (const secret of ['.env', '.env.local', 'env.json', 'certs/server.pem', 'serviceAccountKey.json']) {
      expect(p.files[secret]).toBeUndefined()
      expect(left(p)).toContain(secret)
    }
    expect(p.files['.env.example']).toBeDefined()
    expect(p.report.notes.join(' ')).toContain('passwords or keys were left out')
    expect(isSecretFile('src/environment.ts')).toBe(false)
  })
  it('lists large files, extra files and pictures, and says the project may not work', async () => {
    const p = ok(await plan({ ...REACT, 'src/huge.ts': 'x'.repeat(MAX_FILE_CHARS + 1), 'public/logo.png': 'bin', 'docs/z.md': 'z' }, '', 3))
    expect(left(p)).toEqual(expect.arrayContaining(['src/huge.ts', 'public/logo.png', 'docs/z.md']))
    expect(p.report.notes.join(' ')).toMatch(/may not work/)
    expect(p.report.notes.join(' ')).toContain('picture')
    expect(p.files['package.json']).toBeDefined() // what a project cannot do without comes first
    expect(p.files['src/App.tsx']).toBeDefined()
  })
  it('counts a file that could not be fetched', async () => {
    const p = ok(await planImport([...entries(REACT), { path: 'src/b.ts', read: async () => null }], { source: 'github', maxFiles: 120 }))
    expect(p.report.leftOut).toContainEqual({ path: 'src/b.ts', reason: 'could not be read' })
  })
  it('does not remove a folder from GitHub paths', async () => {
    const p = ok(await planImport(entries({ 'web/package.json': '{"dependencies":{"react":"19"}}', 'web/src/App.tsx': 'export default 1' }), { source: 'github', maxFiles: 120 }))
    expect(p.files['web/src/App.tsx']).toBeDefined()
  })
})

describe('a React web app, which WyberAi can run', () => {
  it('keeps its files, adds support files and names anything it adjusts', async () => {
    const p = ok(await plan(REACT, 'app/'.replace('app/', 'my-app/')))
    expect(p.report.notes).toEqual([])
    expect((p.files['src/lib/distance.ts'] as { content: string }).content).toBe(REACT['src/lib/distance.ts'])
    expect(p.files['src/lib/distance.tsx']).toBeUndefined()
    expect(Object.keys(p.files).length).toBeGreaterThan(Object.keys(REACT).length)
    for (const path of p.report.changed) expect(Object.keys(REACT)).toContain(path)
  })
})

// The two real import routes, with the database and GitHub stood in.
const inserted: Record<string, unknown>[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) } }),
  createAdminClient: async () => ({ from: (table: string) => table === 'github_connections'
    ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }
    : { insert: (row: Record<string, unknown>) => { inserted.push(row); return { select: () => ({ single: async () => ({ data: { id: 'p', name: 'x' }, error: null }) }) } } } }),
}))

describe('the ZIP import address', () => {
  const send = async (files: Record<string, string>, confirm = false) => {
    const zip = new JSZip()
    for (const [p, c] of Object.entries(files)) zip.file(`shop/${p}`, c)
    const form = new FormData()
    form.append('file', new File([await zip.generateAsync({ type: 'uint8array' }) as BlobPart], 'a.zip'))
    if (confirm) form.append('confirm', 'true')
    const res = await (await import('@/app/api/projects/import/route')).POST(new NextRequest('https://x.test/i', { method: 'POST', body: form }))
    return { status: res.status, body: await res.json() }
  }
  beforeEach(() => { inserted.length = 0 })
  it('creates nothing until the report is accepted', async () => {
    const first = await send(NEXT)
    expect(first.body.needsConfirm).toBe(true)
    expect(inserted).toHaveLength(0)
    expect((await send(NEXT, true)).body.project.id).toBe('p')
    expect(inserted).toHaveLength(1)
  })
  it('refuses Flutter even when confirmed', async () => {
    const res = await send({ 'pubspec.yaml': 'name: a', 'lib/main.dart': 'x' }, true)
    expect(res.status).toBe(422)
    expect(inserted).toHaveLength(0)
  })
})

describe('the GitHub import address', () => {
  afterEach(() => vi.unstubAllGlobals())
  beforeEach(() => { inserted.length = 0 })
  const send = async (tree: Record<string, string>, extra: Record<string, unknown> = {}, truncated = false) => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/git/trees/')) return new Response(JSON.stringify({ truncated, tree: Object.entries(tree).map(([path, c]) => ({ path, type: 'blob', size: c.length })) }))
      const path = decodeURIComponent(url.split('/main/')[1])
      return path in tree ? new Response(tree[path]) : new Response('', { status: 404 })
    })
    const res = await (await import('@/app/api/projects/import-github/route')).POST(new NextRequest('https://x.test/g', { method: 'POST', body: JSON.stringify({ url: 'https://github.com/o/r', ...extra }) }))
    return { status: res.status, body: await res.json() }
  }
  it('shows the report first, then creates', async () => {
    expect((await send(NEXT)).body.needsConfirm).toBe(true)
    expect(inserted).toHaveLength(0)
    await send(NEXT, { confirm: true })
    expect(Object.keys(inserted[0].files as object).sort()).toEqual(Object.keys(NEXT).sort())
  })
  it('fetches paths with spaces and brackets', async () => {
    const res = await send({ ...REACT, 'src/pages/[id] copy.tsx': 'export default 1' }, { confirm: true })
    expect(res.status).toBe(200)
    expect((inserted[0].files as Record<string, unknown>)['src/pages/[id] copy.tsx']).toBeDefined()
  })
  it('refuses a list GitHub cut short', async () => {
    expect((await send(REACT, {}, true)).status).toBe(422)
    expect(inserted).toHaveLength(0)
  })
})
