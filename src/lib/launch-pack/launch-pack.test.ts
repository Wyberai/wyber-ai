import { describe, it, expect, afterEach } from 'vitest'
import { DEMOS } from '../website-spec/demo-copy'
import { planWebsite, renderWebsite } from '../website-spec'
import { DEMO_APPS } from '../app-spec/demo-models'
import { planApp, renderApp } from '../app-spec'
import { MOBILE_DEMOS } from '../mobile-spec/demo'
import { planMobile, renderMobileApp } from '../mobile-spec'
import { PROJECT_FILE_NAMES } from '../project-files/build'
import { buildLaunchPack, factsOf, launchItems, launchPackEnabled, securityItems, withLaunchPack, type PackInput } from './index'

const before = process.env.LAUNCH_PACK
afterEach(() => { if (before === undefined) delete process.env.LAUNCH_PACK; else process.env.LAUNCH_PACK = before })

const websiteFiles = () => { const d = DEMOS[0]; return { d, files: renderWebsite(planWebsite(d.prompt, { seed: d.seed, facts: d.facts }), d.copy).files as Record<string, string> } }
const appFiles = () => { const d = DEMO_APPS[0]; return { d, files: renderApp(planApp(d.prompt, { seed: d.seed }), d.model).files as Record<string, string> } }
const mobileFiles = () => { const d = MOBILE_DEMOS[0]; return { d, files: renderMobileApp(planMobile(d.prompt, { seed: d.seed }), d.model).files as Record<string, string> } }

const SUITE = ['SECURITY.md', 'LAUNCH_CHECKLIST.md', 'docs/legal/PRIVACY_POLICY.md', 'docs/legal/TERMS_OF_SERVICE.md', '.gitignore']

describe('the switch', () => {
  it('is off unless exactly "on", and then the build is untouched', () => {
    delete process.env.LAUNCH_PACK
    expect(launchPackEnabled()).toBe(false)
    const { files } = websiteFiles()
    expect(withLaunchPack('website', files, { name: 'x', prompt: 'x' })).toBe(files)
    process.env.LAUNCH_PACK = 'true'
    expect(launchPackEnabled()).toBe(false)
  })
})

describe('a website gets the full suite in the first command', () => {
  const { d, files } = websiteFiles()
  const pack = buildLaunchPack({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files, email: 'hello@clinic.test' })
  it('all 23 project files, the checklists, the drafts, and the web files', () => {
    for (const n of PROJECT_FILE_NAMES) expect(pack, n).toHaveProperty(['docs/wyber/' + n])
    expect(PROJECT_FILE_NAMES.length).toBe(23)
    for (const p of [...SUITE, 'public/favicon.svg', 'public/404.html']) expect(pack, p).toHaveProperty([p])
  })
  it('never replaces a file the build already has', () => {
    const own = buildLaunchPack({ kind: 'website', name: 'x', prompt: 'x', files: { ...files, 'SECURITY.md': 'mine', '.gitignore': 'mine' } })
    expect(own['SECURITY.md']).toBeUndefined()
    expect(own['.gitignore']).toBeUndefined()
  })
  it('switched on, it lands in the build and links the favicon once', () => {
    process.env.LAUNCH_PACK = 'on'
    const out = withLaunchPack('website', files, { name: d.copy.brand, prompt: d.prompt })
    for (const p of SUITE) expect(out).toHaveProperty([p])
    expect((out['index.html'].match(/rel="icon"/g) ?? []).length).toBe(1)
    expect(withLaunchPack('website', out, { name: d.copy.brand, prompt: d.prompt })['index.html'].match(/rel="icon"/g)?.length).toBe(1)
  })
  it('the 404 page escapes the name', () => {
    const p = buildLaunchPack({ kind: 'website', name: '<script>x()</script>', prompt: 'x', files })
    expect(p['public/404.html']).not.toContain('<script>x()')
  })
})

describe('every kind of project gets it', () => {
  it('web app, and mobile (no web-only files)', () => {
    const a = appFiles()
    const app = buildLaunchPack({ kind: 'webapp', name: a.d.model.appName, prompt: a.d.prompt, files: a.files })
    for (const p of [...SUITE, 'docs/wyber/PRD.md', 'public/404.html']) expect(app, p).toHaveProperty([p])
    const m = mobileFiles()
    const mob = buildLaunchPack({ kind: 'mobile', name: m.d.model.appName, prompt: m.d.prompt, files: m.files })
    for (const p of [...SUITE, 'docs/wyber/PRD.md']) expect(mob, p).toHaveProperty([p])
    expect(mob['public/404.html']).toBeUndefined()
    expect(mob['public/favicon.svg']).toBeUndefined()
    expect(mob['LAUNCH_CHECKLIST.md']).toContain('Store requirements')
  })
})

describe('the checklists are honest', () => {
  const input = (files: Record<string, string>, kind: PackInput['kind'] = 'webapp'): PackInput => ({ kind, name: 'Test', prompt: 'p', files })
  it('never says a project is secure, and always says what the checks cannot do', () => {
    const { files } = appFiles()
    const pack = buildLaunchPack(input(files))
    for (const f of ['SECURITY.md', 'LAUNCH_CHECKLIST.md']) {
      expect(pack[f]).not.toMatch(/(?<!not |or )\b(is|are) (fully )?secure\b|100%|guarantee/i)
      expect(pack[f]).toContain('do not run the app')
    }
  })
  it('a secret key in the code is a problem to fix first', () => {
    const files = { 'src/App.tsx': "const K = 'sk_live_" + 'a'.repeat(30) + "'\nexport default function App(){return <div>{K}</div>}" }
    const items = securityItems(input(files), factsOf(files))
    expect(items.find(x => x.id === 'keys')?.status).toBe('found')
    expect(buildLaunchPack(input(files))['SECURITY.md']).toContain('## Fix these first')
  })
  it('server-only items are not applicable to a project with no server, and are yours to do when there is one', () => {
    const plain = { 'src/App.tsx': 'export default function App(){return <div/>}' }
    expect(securityItems(input(plain), factsOf(plain)).find(x => x.id === 'rate')?.status).toBe('na')
    const withApi = { ...plain, 'api/hello.ts': 'export default function h(){}' }
    expect(securityItems(input(withApi), factsOf(withApi)).find(x => x.id === 'rate')?.status).toBe('yours')
  })
  it('a database with no row level security is flagged, with it is checked', () => {
    const code = "import { createClient } from '@supabase/supabase-js'\nsupabase.from('notes').select()\nexport default function App(){return null}"
    const without = { 'src/App.tsx': code, 'supabase/schema.sql': 'create table notes (id int);' }
    const withRls = { 'src/App.tsx': code, 'supabase/schema.sql': 'create table notes (id int);\nalter table notes enable row level security;' }
    expect(securityItems(input(without), factsOf(without)).find(x => x.id === 'rls')?.status).toBe('yours')
    expect(securityItems(input(withRls), factsOf(withRls)).find(x => x.id === 'rls')?.status).toBe('ok')
  })
  it('a token in local storage and unsafe HTML are found', () => {
    const files = { 'src/App.tsx': "localStorage.setItem('auth_token', t)\nexport default function A(){return <div dangerouslySetInnerHTML={{__html: x}} />}" }
    const s = securityItems(input(files), factsOf(files))
    expect(s.find(x => x.id === 'storage')?.status).toBe('found')
    expect(s.find(x => x.id === 'xss')?.status).toBe('found')
  })
  it('images without alt text are counted, and AI use is called out for the privacy policy', () => {
    const files = { 'index.html': '<title>A long enough title</title><meta name="viewport" content="x">', 'src/App.tsx': "const r = fetch('/api/ai')\nexport default function A(){return <div><img src='a.png'/><img src='b.png' alt='b'/></div>}" }
    const l = launchItems(input(files), factsOf(files))
    expect(l.find(x => x.id === 'alt')).toMatchObject({ status: 'found', note: '1 image(s) have no alt text.' })
    expect(l.find(x => x.id === 'aimention')?.status).toBe('yours')
  })
  it('the privacy draft lists only what the code does, and is marked as a draft, not legal advice', () => {
    const quiet = buildLaunchPack(input({ 'src/App.tsx': 'export default function A(){return <div/>}' }))['docs/legal/PRIVACY_POLICY.md']
    expect(quiet).toContain('not legal advice')
    expect(quiet).toContain('no form, account or upload')
    expect(quiet).toContain('sets no cookies')
    expect(quiet).not.toContain('Use of AI')
    const busy = buildLaunchPack(input({ 'src/App.tsx': "fetch('https://api.example-ai.dev/x'); localStorage.getItem('a'); const m = 'openai'\nexport default function A(){return <form onSubmit={() => {}}/>}" }))['docs/legal/PRIVACY_POLICY.md']
    expect(busy).toContain('Use of AI')
    expect(busy).toContain('api.example-ai.dev')
    expect(busy).toContain('enquiry form')
  })
  it('without an owner email the contact line asks for one instead of inventing it', () => {
    const p = buildLaunchPack(input({ 'src/App.tsx': 'x' }))
    expect(p['docs/legal/PRIVACY_POLICY.md']).toContain('[add the email people should write to]')
    expect(buildLaunchPack({ ...input({ 'src/App.tsx': 'x' }), email: 'a@b.test' })['docs/legal/PRIVACY_POLICY.md']).toContain('a@b.test')
  })
})

describe('the four builders use it', () => {
  it('each generate file calls withLaunchPack', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['website-spec', 'app-spec', 'saas-spec', 'mobile-spec']) expect(readFileSync(`src/lib/${f}/generate.ts`, 'utf8'), f).toContain('withLaunchPack(')
  })
})

describe('the 23 files say something real on day one', () => {
  it('a website’s PRD, design, flows, acceptance, roadmap and decisions come from the plan, and are labelled as planned', async () => {
    const { summaryFromWebsite } = await import('./index')
    const { d, files } = websiteFiles()
    const spec = planWebsite(d.prompt, { seed: d.seed, facts: d.facts, clinicParts: true })
    const pack = buildLaunchPack({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files, plan: summaryFromWebsite(spec, d.copy, d.prompt) })
    const prd = pack['docs/wyber/PRD.md']
    expect(prd).toContain('Planned by WyberAi')
    expect(prd).not.toContain('Not written yet')
    expect(prd).toContain(d.copy.brand)
    expect(pack['docs/wyber/DESIGN.md']).toContain(spec.direction.name)
    expect(pack['docs/wyber/USER_FLOWS.md']).toContain(spec.sections[0].nav ?? spec.sections[0].id)
    expect(pack['docs/wyber/USER_FLOWS.md']).not.toContain('one concrete line each')
    expect(pack['docs/wyber/ACCEPTANCE_CRITERIA.md']).not.toMatch(/no invented facts.|answered first-sentence-direct/)
    expect(pack['docs/wyber/ACCEPTANCE_CRITERIA.md']).toContain('phone width')
    expect(pack['docs/wyber/ACCEPTANCE_CRITERIA.md']).not.toContain('Not written yet')
    expect(pack['docs/wyber/ROADMAP.md']).toContain('- [ ] Replace sample text')
    expect(pack['docs/wyber/DECISIONS.md']).toContain('treatment finder')
    expect(pack['docs/wyber/CONSTRAINTS.md']).toContain('Starting rules from WyberAi')
  })
  it('a web app’s docs list its records and numbers; a mobile app’s say the records stay on the phone', async () => {
    const { summaryFromApp } = await import('./index')
    const a = appFiles()
    const app = buildLaunchPack({ kind: 'webapp', name: a.d.model.appName, prompt: a.d.prompt, files: a.files, plan: summaryFromApp('webapp', planApp(a.d.prompt, { seed: a.d.seed }), a.d.model, a.d.prompt) })
    for (const e of a.d.model.entities) expect(app['docs/wyber/PRD.md']).toContain(e.label)
    expect(app['docs/wyber/ACCEPTANCE_CRITERIA.md']).toContain('still there after reloading')
    const m = mobileFiles()
    const mob = buildLaunchPack({ kind: 'mobile', name: m.d.model.appName, prompt: m.d.prompt, files: m.files, plan: summaryFromApp('mobile', planMobile(m.d.prompt, { seed: m.d.seed }), m.d.model, m.d.prompt) })
    expect(mob['docs/wyber/DECISIONS.md']).toContain('on the phone')
  })
  it('without a plan the files are exactly as before, so nothing changes for an edit or an import', () => {
    const { d, files } = websiteFiles()
    const pack = buildLaunchPack({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files })
    expect(pack['docs/wyber/PRD.md']).toContain('Not written yet')
  })
  it('the person’s own words still win over the plan', async () => {
    const { buildProjectFiles } = await import('../project-files/build')
    const out = buildProjectFiles({ name: 'x', files: {}, knowledge: '## What this app must do\nMy own purpose.', memory: '', publishedUrl: null, requests: [], changes: [], restorePoints: [], builds: [], errors: null,
      planned: { purpose: 'PLANNED PURPOSE', design: 'd', flows: 'f', acceptance: 'a', roadmap: 'r', decisions: 'x', rules: 'y' } })
    expect(out['PRD.md']).toContain('My own purpose.')
    expect(out['PRD.md']).not.toContain('PLANNED PURPOSE')
  })
  it('all four builders pass their plan in', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['website-spec', 'app-spec', 'saas-spec', 'mobile-spec']) expect(readFileSync(`src/lib/${f}/generate.ts`, 'utf8'), f).toMatch(/plan: summaryFrom(Website|App)\(/)
  })
})

describe('what applies to which kind (found in the live test of 3 Dec)', () => {
  it('a private web app or mobile app is not marked down for search and share files, a website and a SaaS still are', () => {
    const files = { 'src/App.tsx': 'export default function A(){return <div/>}', 'index.html': '<title>A long enough title</title>' }
    const status = (kind: PackInput['kind'], id: string) => launchItems({ kind, name: 'x', prompt: 'x', files }, factsOf(files)).find(x => x.id === id)?.status
    for (const id of ['robots', 'sitemap', 'share', 'canonical']) {
      expect(status('webapp', id), id).toBe('na')
      expect(status('mobile', id), id).toBe('na')
    }
    expect(status('website', 'robots')).toBe('found')
    expect(status('saas', 'sitemap')).toBe('found')
  })
  it('the accent word over a photograph stays readable: white with the brand colour as an underline', async () => {
    const { WYBER_SECTIONS_SOURCE } = await import('../wyber-sections')
    expect(WYBER_SECTIONS_SOURCE).toContain('onPhoto={photo}')
    expect(WYBER_SECTIONS_SOURCE).toContain('decoration-primary')
  })
})

describe('the export has a README at the top', () => {
  it('the export route copies the project README to the top when there is none', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/app/api/export/route.ts', 'utf8')
    expect(src).toContain("extras['README.md'] = body")
    expect(src).toContain("docs/wyber/README.md")
  })
})
