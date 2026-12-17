import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { DEMO_APPS } from './app-spec/demo-models'
import { planMobile, renderMobileApp } from './mobile-spec'
import { MOBILE_DIRECTIONS } from './mobile-directions'
import { dartColor, dartPackageName, dartString, flutterExportEnabled, flutterFromProjectFiles, flutterThemeFor, MAIN_DART, renderFlutterApp } from './flutter-app'

const before = process.env.FLUTTER_EXPORT
afterEach(() => { if (before === undefined) delete process.env.FLUTTER_EXPORT; else process.env.FLUTTER_EXPORT = before })

/** Brackets must pair up, ignoring text inside quotes and comments. A cheap guard against a broken program, since we have no Dart compiler here. */
function bracketProblems(code: string): string[] {
  const stack: string[] = []
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
  let i = 0
  while (i < code.length) {
    const c = code[i]
    if (c === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue }
    if (c === "'" || c === '"') {
      const q = c; i++
      while (i < code.length && code[i] !== q) { if (code[i] === '\\') i++; if (code[i] === '\n') return ['a string runs past the end of its line near ' + code.slice(Math.max(0, i - 30), i)]; i++ }
      i++; continue
    }
    if ('([{'.includes(c)) stack.push(c)
    else if (')]}'.includes(c)) { if (stack.pop() !== pairs[c]) return [`unbalanced ${c} near ${code.slice(Math.max(0, i - 40), i + 1)}`] }
    i++
  }
  return stack.length ? [`unclosed ${stack.join('')}`] : []
}

describe('Dart helpers', () => {
  it('text is escaped so it cannot end the string or start an interpolation', () => {
    expect(dartString("it's $5 and ${x}\\ \n")).toBe("'it\\'s \\$5 and \\${x}\\\\ \\n'")
  })
  it('colours become Dart colours, with a fallback for translucent ones', () => {
    expect(dartColor('#b8431f', '#000000')).toBe('Color(0xFFB8431F)')
    expect(dartColor('rgba(40,32,20,0.10)', '#E3E3E3')).toBe('Color(0xFFE3E3E3)')
  })
  it('package names are valid Dart names', () => {
    expect(dartPackageName('Spoke & Chain Repairs!')).toBe('spoke_chain_repairs')
    expect(dartPackageName('9 Lives')).toMatch(/^[a-z][a-z0-9_]*$/)
    expect(dartPackageName('???')).toBe('app')
  })
  it('every direction gives a complete theme', () => {
    for (const d of MOBILE_DIRECTIONS) {
      const t = flutterThemeFor(d.id, d.mode)
      for (const v of [t.bg, t.surface, t.text, t.accent, t.border]) expect(v).toMatch(/^#[0-9a-fA-F]{6}$/)
    }
  })
})

describe('the Flutter project', () => {
  it('the fixed program is well formed Dart: brackets pair up and no stray interpolations', () => {
    expect(bracketProblems(MAIN_DART)).toEqual([])
    // Every interpolation in the program is deliberate: a bare ${ is only used for property reads, never an unescaped template leftover.
    expect(MAIN_DART).not.toContain('\\${')
    expect(MAIN_DART).toContain("const WyberApp")
  })
  for (const demo of DEMO_APPS) {
    it(`${demo.key}: every file is present, the data round-trips and the files are well formed`, () => {
      const spec = planMobile(demo.prompt, { seed: demo.seed })
      const out = renderFlutterApp(spec, demo.model, '₹')
      expect(Object.keys(out.files).sort()).toEqual(['README.md', 'analysis_options.yaml', 'lib/app_data.dart', 'lib/app_theme.dart', 'lib/main.dart', 'pubspec.yaml', 'test/widget_test.dart'])
      for (const p of ['lib/app_data.dart', 'lib/app_theme.dart', 'lib/main.dart']) expect(bracketProblems(out.files[p]), p).toEqual([])
      // The data string is JSON with the app's own entities.
      const literal = /const String kAppJson = (.*);\n/.exec(out.files['lib/app_data.dart'])![1]
      const unescaped = literal.slice(1, -1).replace(/\\(.)/g, (_m, ch: string) => (ch === 'n' ? '\n' : ch === 'r' ? '\r' : ch))
      const data = JSON.parse(unescaped)
      expect(data.entities.map((e: { id: string }) => e.id)).toEqual(demo.model.entities.map(e => e.id))
      expect(data.currency).toBe('₹')
      expect(out.files['pubspec.yaml']).toContain(`name: ${out.package}`)
      expect(out.files['pubspec.yaml']).toContain('shared_preferences')
      expect(out.files['README.md']).toContain('flutter run')
      expect(out.files['README.md']).toContain('nothing is sent anywhere')
    })
  }
  it('words with quotes, dollar signs and line breaks in the app’s data cannot break the file', () => {
    const demo = DEMO_APPS[0]
    const model = JSON.parse(JSON.stringify(demo.model))
    model.homeIntro = "Owner's \"notes\" cost $5 and ${bad}\nsecond line \\ end"
    const out = renderFlutterApp(planMobile(demo.prompt, { seed: demo.seed }), model, '$')
    expect(bracketProblems(out.files['lib/app_data.dart'])).toEqual([])
  })
})

describe('from a stored mobile app', () => {
  const demo = DEMO_APPS[0]
  const spec = planMobile(demo.prompt, { seed: demo.seed })
  const stored = renderMobileApp(spec, demo.model, '₹').files
  const asFiles = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).map(([p, content]) => [p, { content }]))
  it('reads the plan the structured builder saved, and keeps the currency', () => {
    const r = flutterFromProjectFiles(asFiles(stored))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.files['lib/app_data.dart']).toContain('₹')
  })
  it('says plainly when the app has no saved plan or the plan is damaged', () => {
    const none = flutterFromProjectFiles({ 'App.tsx': { content: 'x' } })
    expect(none.ok).toBe(false)
    if (!none.ok) expect(none.reason).toContain('structured mobile builder')
    expect(flutterFromProjectFiles({ 'build-spec.json': { content: '{nope' } }).ok).toBe(false)
    expect(flutterFromProjectFiles({ 'build-spec.json': { content: '{}' } }).ok).toBe(false)
  })
})

describe('the export route, format "flutter"', () => {
  let tables: Tables = {}
  const demo = DEMO_APPS[0]
  const files = Object.fromEntries(Object.entries(renderMobileApp(planMobile(demo.prompt, { seed: demo.seed }), demo.model).files).map(([p, content]) => [p, { content }]))
  it('is off by default, then returns a zip for an owner’s structured mobile app, and refuses others', async () => {
    const { vi } = await import('vitest')
    vi.resetModules()
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }),
      createServiceClient: () => makeFakeDb(tables),
    }))
    vi.doMock('@/lib/project-access', () => ({ canEditProject: async (_db: unknown, uid: string, pid: string) => tables.projects?.some(p => p.id === pid && p.user_id === uid) ?? false }))
    const ask = () => import('@/app/api/export/route').then(m => m.POST(new NextRequest('https://x.test/api/export', { method: 'POST', body: JSON.stringify({ projectId: 'p1', format: 'flutter' }) })))
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Shop', files, project_type: 'mobile' }] }
    delete process.env.FLUTTER_EXPORT
    expect(flutterExportEnabled()).toBe(false)
    expect((await ask()).status).toBe(404)
    process.env.FLUTTER_EXPORT = 'on'
    const ok = await ask()
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('application/zip')
    expect(ok.headers.get('content-disposition')).toMatch(/flutter\.zip"$/)
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await ok.arrayBuffer())
    expect(Object.keys(zip.files)).toContain('lib/main.dart')
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Shop', files, project_type: 'app' }] }
    expect((await ask()).status).toBe(400)
    tables = { projects: [{ id: 'p1', user_id: 'u1', name: 'Shop', files: { 'App.tsx': { content: 'x' } }, project_type: 'mobile' }] }
    expect((await ask()).status).toBe(400)
    tables = { projects: [{ id: 'p1', user_id: 'other', name: 'Shop', files, project_type: 'mobile' }] }
    expect((await ask()).status).toBe(404)
    vi.doUnmock('@/lib/supabase/server'); vi.doUnmock('@/lib/project-access')
  }, 60_000) // loads the whole export route afresh, which is slow when the machine is busy
  it('the download button only shows for mobile projects when the switch is on', () => {
    const k = readFileSync('src/components/editor/KnowledgePanel.tsx', 'utf8')
    expect(k).toContain("process.env.NEXT_PUBLIC_FLUTTER_EXPORT === 'on'")
    expect(k).toContain("format: 'flutter'")
  })
})
