// Faults found in the full test cycle of 8 December.
import { describe, it, expect, vi } from 'vitest'
import { seedData } from './dev-actions/ai-actions'
import { envDoctor, costEstimate, linksAndForms } from './dev-actions/static-checks'
import { sanitizeFiles } from './sanitize-files'
import { runSecurityBeastScan } from './security-beast-scan'
import { plainError } from './dev-actions/execute'
import { hasNoContact } from './site-contact'
import { publishNotices } from './publish-notices'
import { addKit } from './connector-kits'
import { buildProjectFiles } from './project-files/build'
import { freshenDoc } from './project-files/freshen'
import { buildExpoProject } from './expo-project'
import { stripPlaceholderFiles } from './seo/placeholder-domains'
import { summaryFromWebsite, plannedText } from './launch-pack/plan-notes'

vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { create: async () => ({ content: [] }) } } }))

const ctx = (files: Record<string, string>) => ({ name: 'Test', files, publishedUrl: null })
const EXAMPLE = '# Settings this project reads.\nKV_REST_API_TOKEN=\nKV_REST_API_URL=\nSTRIPE_SECRET_KEY=\n'

describe('checks tell the truth', () => {
  it('asks the AI service only for closed objects, and reads rows sent as text', async () => {
    let schema = ''
    const r = await seedData(ctx({}), async o => { schema = JSON.stringify(o.schema); return { tables: [{ name: 'customers', rowsJson: '[{"name":"Meera","paid":false}]' }], notes: [] } })
    expect(schema).not.toContain('"additionalProperties":true')
    expect(r.files!['seed/seed.sql']).toContain("'Meera', false")
  })

  it('does not call an empty template a committed secret', () => {
    const clean = runSecurityBeastScan({ 'docs/wyber/.env.example': EXAMPLE })
    expect(clean.checks.find(c => c.id === 'env-file')!.status).toBe('pass')
    const leaked = runSecurityBeastScan({ '.env': 'STRIPE_SECRET_KEY=abcdefgh12345678\n' })
    expect(leaked.checks.find(c => c.id === 'env-file')!.status).toBe('fail')
  })

  it('counts the settings listed in the project files as documented', () => {
    const r = envDoctor(ctx({ 'api/pay.ts': 'const k = process.env.STRIPE_SECRET_KEY', 'docs/wyber/.env.example': EXAMPLE }))
    expect(r.findings.filter(f => f.id === 'undocumented')).toEqual([])
  })

  it('shows the cost figures on screen', () => {
    const r = costEstimate(ctx({ 'api/send.ts': "import { Resend } from 'resend'" }))
    expect(r.findings.some(f => f.detail.includes('At 10,000'))).toBe(true)
    expect(r.score).toBeNull()
  })

  it('reports a site nobody can contact', () => {
    const site = { 'src/App.tsx': 'const hasContact = hasWa || hasMail', 'src/owner-details.ts': 'export const OWNER = { whatsapp: "", email: "" }' }
    expect(linksAndForms(ctx(site)).findings.map(f => f.id)).toContain('no-contact')
    expect(linksAndForms(ctx({ ...site, 'src/owner-details.ts': 'export const OWNER = { whatsapp: "919812345678", email: "" }' })).findings.map(f => f.id)).not.toContain('no-contact')
  })

  it('never shows a service error as it came', () => {
    expect(plainError(new Error('400 {"type":"error","request_id":"req_1"}'))).toContain('not been charged')
    expect(plainError(new Error('Connect your database first.'))).toBe('Connect your database first.')
  })

  it('does not carry a made-up address into a download, wherever it hides', () => {
    const made = 'https://gym-owners-app.example.com/'
    const out = stripPlaceholderFiles({
      'index.html': `<head><link rel="canonical" href="${made}" /><meta property="og:image" content="${made}og.jpg" /><meta name="twitter:image" content="${made}og.jpg" /><meta name="description" content="Gym" /><script type="application/ld+json">{"name":"Gym Desk","url":"${made}"}</script></head>`,
      'public/sitemap.xml': `<urlset><url><loc>${made}</loc></url></urlset>`,
      'public/robots.txt': `User-agent: *\nSitemap: ${made}sitemap.xml`,
      'src/App.tsx': '<a href="https://example.com">x</a>',
    })
    expect(JSON.stringify([out['index.html'], out['public/sitemap.xml'], out['public/robots.txt']])).not.toContain('example.com')
    expect(out['index.html']).toContain('name="description"')
    expect(out['index.html']).toContain('Gym Desk')
    expect(out['src/App.tsx']).toContain('https://example.com')
  })

  it('leaves publishing to put the real address in', () => {
    const out = sanitizeFiles({ 'index.html': '<head><meta property="og:image" content="https://x-y.example.com/og.jpg" /></head>' })
    expect(JSON.stringify(out['index.html'])).toContain('example.com')
  })
})

describe('project documents match what leaves', () => {
  const records = (files: Record<string, string>, extra: object = {}) => ({ name: 'Bakery', files, knowledge: '', memory: '', publishedUrl: null, requests: [], changes: [], restorePoints: [], builds: [], errors: [], ...extra })

  it('replaces an old copy we wrote, keeps the first plan, and never touches a file of the person’s own', () => {
    const fresh = buildProjectFiles(records({ 'package.json': '{"scripts":{"dev":"vite"},"dependencies":{"react":"18"}}' }))
    const old = buildProjectFiles(records({}))
    expect(freshenDoc(old['TECH_STACK.md'], fresh['TECH_STACK.md'])).toContain('react 18')
    const planned = buildProjectFiles(records({}, { planned: { purpose: 'Sells khari.', design: '', flows: '', acceptance: '', roadmap: '', decisions: '', rules: '' } }))
    const out = freshenDoc(planned['README.md'], fresh['README.md'])
    expect(out).toContain('Sells khari.')
    expect(out).toContain('npm run dev')
    expect(freshenDoc('# My own notes\n', fresh['README.md'])).toBe('# My own notes\n')
  })

  it('calls a phone app a phone app, without its leftover web page', () => {
    const phone = { 'App.tsx': "import { View } from 'react-native'\nexport default () => <View />", 'src/main.tsx': "import { createRoot } from 'react-dom/client'", 'src/App.tsx': 'x', 'index.html': '<div>', 'package.json': '{"dependencies":{"react":"18","react-dom":"18"}}' }
    expect(buildProjectFiles(records(phone, { mobile: true }))['TECH_STACK.md']).toContain('mobile app')
    expect(Object.keys(buildExpoProject(phone).files)).not.toContain('src/main.tsx')
  })

  it('finds tables kept as .sql.txt', () => {
    expect(buildProjectFiles(records({ 'backend/database.sql.txt': 'create table members (id int, name text);' }))['DATABASE_SCHEMA.md']).toContain('members')
  })

  it('writes section descriptions in full', () => {
    const plan = summaryFromWebsite({ brief: { industry: 'bakery', goalAction: 'send an enquiry.' }, direction: { name: 'Warm', mode: 'light' }, sections: [{ id: 'menu', kind: 'list', purpose: 'p' }] }, { brand: 'Crumb', hero: { headline: 'Fresh cakes', sub: 'Daily.' }, sections: { menu: { title: 'From the oven', description: 'What we bake' } } }, 'a bakery')
    expect(plan.parts[0].purpose).toBe('From the oven. What we bake')
    expect(plan.decisions.join(' ')).toContain('Fresh cakes')
    expect(plannedText(plan).flows).not.toContain('..')
  })
})

describe('a site people can contact', () => {
  const site = { 'src/App.tsx': 'const hasContact = hasWa || hasMail\nexport default function App() { return null }', 'src/owner-details.ts': 'export const OWNER = {\n  whatsapp: "",\n  email: "",\n}\n' }

  it('uses the WhatsApp button’s number for the site’s own form, and says when there is no way in', () => {
    expect(hasNoContact(site)).toBe(true)
    expect(publishNotices('Bakery', site, false).map(n => n.id)).toContain('no-contact')
    const added = addKit(site, 'whatsapp-button', '+91 98450 12345')
    expect(added.ok && added.written['src/owner-details.ts']).toContain('whatsapp: "919845012345"')
    expect(hasNoContact({ ...site, ...(added.ok ? added.written : {}) })).toBe(false)
  })

  it('gives Indian scripts room in headlines', () => {
    const out = sanitizeFiles({ 'src/App.tsx': 'export default () => null', 'src/index.css': '' })
    expect(JSON.stringify(out['src/index.css'])).toContain('mr')
    expect(JSON.stringify(out['src/index.css'])).toContain('line-height: 1.35')
  })
})
