import { describe, it, expect } from 'vitest'
import { ACTIONS, RUNNABLE_IDS, actionCost, GROUPS } from './registry'
import { runAction } from './run'
import { secretsSweep, authReview, envDoctor, accessibilityCheck, linksAndForms, responsiveCheck, costEstimate, trafficCodeFindings } from './static-checks'
import { assertPublicHttps, attackMyApp, dependencyAudit, isPrivateAddress, trafficReadiness, MAX_REQUESTS } from './network'
import { launchKit, seedData, writeTests, releaseNotes, diffFiles } from './ai-actions'
import { tellsIn } from '../pipeline/slop-gate'
import { dataReadiness } from './data-ready'
import { paymentsReadiness } from './payments-ready'
import { clientSource, CLIENT_PATH, detachPayments } from '../app-functions/client-file'
import { configFileContent, parseCheckout } from '../app-functions/config'
import type { ActionContext } from './types'

const ctx = (files: Record<string, string>, publishedUrl: string | null = null): ActionContext => ({ name: 'Test app', files, publishedUrl })
const ids = (r: { findings: { id: string }[] }) => r.findings.map(f => f.id)
const publicDns = async () => ['93.184.216.34']

describe('uploads in data readiness', () => {
  const run = (files: Record<string, string>) => ids(dataReadiness(ctx(files)))
  it('says nothing when the app takes no files', () => {
    expect(run({ 'src/App.tsx': 'export default function A(){ return <p>hi</p> }' })).not.toContain('upload-not-saved')
  })
  it('flags a file that is only shown on the page', () => {
    expect(run({ 'src/App.tsx': 'const u = URL.createObjectURL(e.target.files[0]); <input type="file" />' })).toContain('upload-not-saved')
  })
  it('flags files kept as text in the browser', () => {
    expect(run({ 'src/App.tsx': 'const r = new FileReader(); r.readAsDataURL(f); localStorage.setItem("p", r.result); <input type="file" accept="image/*" />' })).toContain('upload-not-saved')
  })
  it('flags a file stored as text in a database row', () => {
    const r = run({ 'src/App.tsx': 'r.readAsDataURL(f); supabase.storage.from("b").upload(p, f); supabase.from("docs").insert({ data: r.result }); <input type="file" />' })
    expect(r).toContain('upload-in-database')
  })
  it('asks for storage rules when the project has a schema but none for storage', () => {
    const r = run({ 'src/App.tsx': 'supabase.storage.from("docs").upload(p, f); if (f.size > 1e6) return; <input type="file" />', 'supabase/schema.sql': 'create table docs (id uuid primary key);' })
    expect(r).toContain('storage-no-policy')
    expect(r).not.toContain('upload-unchecked')
  })
  it('does not ask when the schema already sets storage rules', () => {
    const r = run({ 'src/App.tsx': 'supabase.storage.from("docs").upload(p, f); <input type="file" accept=".pdf" />', 'supabase/schema.sql': 'create policy p on storage.objects for insert to authenticated with check (true);' })
    expect(r).not.toContain('storage-no-policy')
  })
  it('flags private-looking documents behind a public link', () => {
    expect(run({ 'src/App.tsx': 'const { data } = supabase.storage.from("kyc").getPublicUrl(p); // passport scan\n<input type="file" accept="image/*" />' })).toContain('private-file-public-link')
  })
  it('flags uploads with no type or size limit', () => {
    expect(run({ 'src/App.tsx': 'supabase.storage.from("b").upload(p, f); <input type="file" />' })).toContain('upload-unchecked')
  })
})

describe('registry', () => {
  it('has unique ids, a positive price for each, and every group is used', () => {
    expect(new Set(ACTIONS.map(a => a.id)).size).toBe(ACTIONS.length)
    for (const a of ACTIONS) expect(a.credits, a.id).toBeGreaterThan(0)
    for (const g of GROUPS) expect(ACTIONS.some(a => a.group === g.id), g.id).toBe(true)
  })
  it('an unknown id has no price and does not run', async () => {
    expect(() => actionCost('nope')).toThrow()
    await expect(runAction('nope', ctx({}))).rejects.toThrow('Unknown action')
  })
  it('every runnable action has a runner', async () => {
    const gen = async () => ({})
    for (const id of RUNNABLE_IDS) {
      // browser-run needs a built page and a browser; it has its own tests in business.test.ts.
      // team-crm needs a connected database in the files; it has its own tests in lib/team-kit.
      if (id === 'attack' || id === 'release-notes' || id === 'browser-run' || id === 'team-crm') continue
      await expect(runAction(id, ctx({ 'package.json': '{}' }, 'https://x.example'), { generate: gen, fetcher: async () => new Response('{}', { status: 500 }), probe: { resolve: publicDns, fetcher: async () => new Response('x') } }), id).resolves.toBeTruthy()
    }
  })
  it('the existing scans keep their own price and open their own panel', () => {
    expect(ACTIONS.filter(a => a.opens).map(a => a.id).sort()).toEqual(['security-beast', 'seo-beast'])
  })
  it('attack needs a published address', async () => {
    await expect(runAction('attack', ctx({}))).rejects.toThrow('Publish')
  })
})

describe('secrets sweep', () => {
  it('finds a live Stripe key, a committed env file and a public-prefixed secret', () => {
    const r = secretsSweep(ctx({
      'src/pay.ts': `const k = "sk_live_${'a1B2c3D4e5F6g7H8i9J0'}kl"`,
      '.env.local': 'DATABASE_URL=postgres://u:p@host/db\nNEXT_PUBLIC_SECRET_KEY=abc',
      'src/a.ts': 'const x = process.env.NEXT_PUBLIC_API_SECRET',
    }))
    expect(ids(r)).toEqual(expect.arrayContaining(['secret-in-code', 'env-committed', 'exposed-name']))
    expect(r.findings[0].severity).toBe('critical')
  })
  it('passes a clean project and an example env file', () => {
    const r = secretsSweep(ctx({ 'src/a.ts': 'export const a = 1', '.env.example': 'STRIPE_KEY=sk_live_yourkeyhere' }))
    expect(r.findings).toEqual([])
    expect(r.passed.length).toBe(1)
    expect(r.notChecked.join(' ')).toMatch(/not a security audit/i)
  })
})

describe('auth review', () => {
  it('flags a write endpoint with no sign-in check and an all-access client without one', () => {
    const r = authReview(ctx({
      'src/app/api/items/route.ts': 'export async function POST(req){ const b = await req.json(); return Response.json(b) }',
      'src/app/api/admin/route.ts': 'import {createAdminClient} from "x"; export async function GET(){ const a = createAdminClient(); return Response.json(await a.from("t").select()) }',
    }))
    expect(ids(r)).toEqual(expect.arrayContaining(['write-no-auth', 'admin-client-no-auth']))
  })
  it('accepts a route that checks the user, and flags a browser-decided admin', () => {
    const ok = authReview(ctx({ 'src/app/api/items/route.ts': 'export async function POST(req){ const { data:{ user } } = await supabase.auth.getUser(); if(!user) return new Response("no",{status:401}); return Response.json({user_id:user.id}) }' }))
    expect(ids(ok)).not.toContain('write-no-auth')
    const bad = authReview(ctx({ 'src/pages/Panel.tsx': 'const a = localStorage.getItem("isAdmin")' }))
    expect(ids(bad)).toContain('client-only-admin')
  })
  it('says what to do when there are no server routes', () => {
    expect(authReview(ctx({ 'src/App.tsx': 'x' })).passed[0]).toMatch(/row-level security/)
  })
})

describe('environment doctor', () => {
  const files = { 'src/lib/a.ts': 'const k = process.env.STRIPE_SECRET_KEY; const u = process.env.DATABASE_URL; const m = process.env.NODE_ENV', '.env.example': 'DATABASE_URL=\nOLD_ONE=' }
  it('lists undocumented names, unused ones, and proposes a corrected .env.example', () => {
    const r = envDoctor(ctx(files))
    expect(ids(r)).toEqual(expect.arrayContaining(['undocumented', 'unused']))
    expect(r.files!['.env.example']).toContain('STRIPE_SECRET_KEY=')
    expect(r.files!['.env.example']).toContain('DATABASE_URL=')
    expect(r.files!['.env.example']).not.toContain('NODE_ENV')
  })
  it('flags a secret that a public prefix would publish, and a private variable read in the browser', () => {
    const r = envDoctor(ctx({ 'src/components/X.tsx': "'use client'\nconst a = process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY; const b = process.env.PRIVATE_THING" }))
    expect(ids(r)).toEqual(expect.arrayContaining(['public-secret', 'client-private']))
  })
})

describe('accessibility', () => {
  it('finds missing alt, unlabelled fields, icon buttons and removed focus rings', () => {
    const r = accessibilityCheck(ctx({
      'src/A.tsx': '<img src="a.png" /><input type="text" /><button><svg/></button><div onClick={go}>x</div>',
      'src/a.css': 'button:focus { outline: none }',
      'index.html': '<html><body></body></html>',
    }))
    expect(ids(r)).toEqual(expect.arrayContaining(['a11y-img', 'a11y-label', 'a11y-iconbtn', 'a11y-clickdiv', 'a11y-outline', 'a11y-lang']))
  })
  it('passes labelled, described markup', () => {
    const r = accessibilityCheck(ctx({ 'src/A.tsx': '<label>Name<input type="text" /></label><img src="a.png" alt="A cat" /><button aria-label="Close"><svg/></button>' }))
    expect(r.findings).toEqual([])
  })
})

describe('links and forms', () => {
  it('finds a link to a page that does not exist, dead hashes and forms with nothing behind them', () => {
    const r = linksAndForms(ctx({
      'src/app/page.tsx': '<Link href="/pricing">Pricing</Link><a href="#">x</a><form><input/></form><button>Go</button>',
      'src/app/about/page.tsx': 'export default function A(){return null}',
    }))
    expect(ids(r)).toEqual(expect.arrayContaining(['dead-route', 'lf-hash', 'lf-form', 'lf-btn']))
    expect(r.findings.find(f => f.id === 'dead-route')!.title).toContain('/pricing')
  })
  it('does not flag links to pages that exist, including dynamic ones', () => {
    const r = linksAndForms(ctx({ 'src/app/page.tsx': '<Link href="/about">A</Link><Link href="/posts/hello">P</Link>', 'src/app/about/page.tsx': 'x', 'src/app/posts/[slug]/page.tsx': 'x' }))
    expect(ids(r)).not.toContain('dead-route')
  })
  it('says internal links were not checked when no routes can be read', () => {
    expect(linksAndForms(ctx({ 'src/a.tsx': '<a href="/x">x</a>' })).notChecked.join(' ')).toMatch(/Internal links/)
  })
})

describe('phone and tablet fit', () => {
  it('flags a missing viewport tag, no breakpoints and a wide fixed width', () => {
    const r = responsiveCheck(ctx({ 'index.html': '<html><head></head></html>', 'src/a.css': '.card { width: 900px; font-size: 10px }' }))
    expect(ids(r)).toEqual(expect.arrayContaining(['no-viewport', 'no-breakpoints', 'fixed-wide', 'tiny-text']))
  })
  it('accepts a responsive project', () => {
    const r = responsiveCheck(ctx({ 'index.html': '<meta name="viewport" content="width=device-width">', 'src/a.css': '@media (max-width: 600px) { .a { display:block } }' }))
    expect(r.findings).toEqual([])
  })
})

describe('traffic: code half', () => {
  it('flags an unprotected AI endpoint, a whole-table read, and fast polling', () => {
    const t = trafficCodeFindings({
      'src/app/api/chat/route.ts': 'import Anthropic from "@anthropic-ai/sdk"; export async function POST(){ return Response.json({}) }',
      'src/lib/db.ts': 'const r = await supabase.from("orders").select("*")',
      'src/A.tsx': 'setInterval(() => fetch("/api/x"), 1000)',
    })
    expect(t.findings.map(f => f.id)).toEqual(expect.arrayContaining(['ai-no-limit', 'unbounded-query', 'fast-polling']))
  })
  it('does not flag a limited, bounded query', () => {
    const t = trafficCodeFindings({ 'src/lib/db.ts': 'const r = await supabase.from("orders").select("id,total").limit(20)' })
    expect(t.findings.map(f => f.id)).not.toContain('unbounded-query')
  })
  it('says plainly when all data lives in the browser', () => {
    expect(trafficCodeFindings({ 'src/A.tsx': 'localStorage.setItem("a","b")' }).usesBrowserStorageOnly).toBe(true)
  })
})

describe('cost estimate', () => {
  it('lists the services it can see, and warns about AI with no ceiling', () => {
    const r = costEstimate(ctx({ 'package.json': '{"dependencies":{"stripe":"1"}}', 'src/a.ts': 'import Anthropic from "@anthropic-ai/sdk"; supabase.from("a")' }))
    expect(r.markdown).toContain('AI model calls')
    expect(r.markdown).toContain('Payments')
    expect(ids(r)).toContain('ai-cost-open')
    expect(r.score).toBeNull()
  })
})

describe('address safety', () => {
  it('rejects private, local, numeric, non-https and credentialed addresses', async () => {
    for (const u of ['http://a.example', 'https://localhost', 'https://127.0.0.1', 'https://[::1]/', 'https://user:p@a.example', 'not a url']) await expect(assertPublicHttps(u, publicDns), u).rejects.toThrow()
    await expect(assertPublicHttps('https://a.example', async () => ['10.0.0.5'])).rejects.toThrow('public internet')
    await expect(assertPublicHttps('https://a.example', async () => ['93.184.216.34', '169.254.169.254'])).rejects.toThrow('public internet')
    await expect(assertPublicHttps('https://a.example', publicDns)).resolves.toBeTruthy()
  })
  it('knows the private ranges', () => {
    for (const ip of ['10.1.2.3', '192.168.0.1', '172.16.5.5', '127.0.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) expect(isPrivateAddress(ip), ip).toBe(true)
    for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1']) expect(isPrivateAddress(ip), ip).toBe(false)
  })
})

const siteWith = (over: Record<string, () => Response>) => async (url: string) => {
  const u = new URL(url)
  const key = u.protocol === 'http:' ? 'http' : u.pathname
  return (over[key] ?? over['*'] ?? (() => new Response('<html><body>home</body></html>', { status: 200, headers: { 'content-type': 'text/html' } })))()
}

describe('attack my app', () => {
  const probeFor = (over: Record<string, () => Response>) => ({ resolve: publicDns, fetcher: siteWith(over) })
  it('finds a downloadable .env, a key inside the bundle, and a public source map, and ignores single-page-app 200s', async () => {
    const home = '<html><script src="/assets/app.js"></script></html>'
    const r = await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), probeFor({
      '/app/demo': () => new Response(home, { headers: { 'content-type': 'text/html', server: 'nginx/1.18.0' } }),
      '/app/demo/.env': () => new Response('STRIPE_KEY=abc123def\nDB=postgres://x', { headers: { 'content-type': 'text/plain' } }),
      '/assets/app.js': () => new Response('const k="sk_live_a1B2c3D4e5F6g7H8i9J0kl"', { headers: { 'content-type': 'text/javascript' } }),
      '/assets/app.js.map': () => new Response('{"version":3,"sourcesContent":["x"]}'),
    }))
    expect(ids(r)).toEqual(expect.arrayContaining(['exposed-/.env', 'bundle-secret', 'source-map', 'hdr-strict-transport-security', 'version-header']))
    expect(ids(r)).not.toContain('exposed-/.git/config')
    expect(r.notChecked.join(' ')).toMatch(/never signs in/)
  })
  it('does not call a home page returned for /.env a leak', async () => {
    const r = await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), probeFor({ '*': () => new Response('<html><body>spa</body></html>', { headers: { 'content-type': 'text/html' } }) }))
    expect(r.findings.filter(f => f.id.startsWith('exposed-'))).toEqual([])
    expect(r.passed.join(' ')).toMatch(/No .env/)
  })
  it('flags origin reflection with credentials', async () => {
    const fetcher = async (url: string, init?: RequestInit) => {
      const origin = (init?.headers as Record<string, string> | undefined)?.origin
      return new Response('<html></html>', { headers: origin ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'content-type': 'text/html' } : { 'content-type': 'text/html' } })
    }
    const r = await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), { resolve: publicDns, fetcher })
    expect(ids(r)).toContain('cors-reflect-creds')
  })
  it('lists headers and cookies as platform settings, not as problems of the app, when the app is published by WyberAi', async () => {
    const r = await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), probeFor({ '*': () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) }))
    const hdr = r.findings.filter(f => f.id.startsWith('hdr-'))
    expect(hdr.length).toBeGreaterThan(0)
    for (const f of hdr) { expect(f.severity).toBe('info'); expect(f.title).toMatch(/^Platform setting/) }
    expect(r.score).toBe(100)
  })
  it('counts the same headers against an app on its own domain', async () => {
    const r = await attackMyApp(ctx({}, 'https://shop.example.com/'), probeFor({ '*': () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) }))
    expect(r.findings.find(f => f.id === 'hdr-strict-transport-security')!.severity).toBe('medium')
    expect(r.score).toBeLessThan(100)
  })
  it('finds a key written into the page itself, which is where a published app keeps its code', async () => {
    const r = await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), probeFor({ '/app/demo': () => new Response('<html><script>const k="sk_live_a1B2c3D4e5F6g7H8i9J0kl"</script></html>', { headers: { 'content-type': 'text/html' } }) }))
    expect(ids(r)).toContain('bundle-secret')
    expect(r.score).toBeLessThanOrEqual(70)
  })
  it('never probes the platform root files for an app published on the platform', async () => {
    const seen: string[] = []
    await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), { resolve: publicDns, fetcher: async (u: string) => { seen.push(new URL(u).pathname); return new Response('<html></html>') } })
    expect(seen).not.toContain('/.env')
    expect(seen).toContain('/app/demo/.env')
  })
  it('stays within its request budget and refuses a private address', async () => {
    let n = 0
    await attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), { resolve: publicDns, fetcher: async () => { n++; return new Response('<html><script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script><script src="/d.js"></script></html>') } })
    expect(n).toBeLessThanOrEqual(MAX_REQUESTS)
    await expect(attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), { resolve: async () => ['10.0.0.1'], fetcher: async () => { n = 999; return new Response('') } })).rejects.toThrow('public internet')
    expect(n).toBeLessThanOrEqual(MAX_REQUESTS)
  })
  it('explains when the address does not answer', async () => {
    await expect(attackMyApp(ctx({}, 'https://wyberai.com/app/demo'), { resolve: publicDns, fetcher: async () => { throw new Error('down') } })).rejects.toThrow('did not answer')
  })
})

describe('traffic readiness', () => {
  it('measures a published address and flags an uncacheable page', async () => {
    const r = await trafficReadiness(ctx({ 'src/A.tsx': 'localStorage.getItem("a")' }, 'https://wyberai.com/app/demo'), { resolve: publicDns, fetcher: async () => new Response('<html></html>', { headers: { 'cache-control': 'private, no-store' } }) })
    expect(ids(r)).toContain('not-cacheable')
    expect(r.markdown).toMatch(/not a load test/i)
    expect(r.markdown).toMatch(/own browser/)
  })
  it('works without a published address and says it did not measure', async () => {
    const r = await trafficReadiness(ctx({ 'src/A.tsx': 'x' }))
    expect(r.notChecked.join(' ')).toMatch(/Not published/)
  })
})

describe('dependency audit', () => {
  const pkg = '{"dependencies":{"lodash":"^4.17.15","left-pad":"1.3.0","foo":"latest"}}'
  it('reports advisories the database returns and risky patterns', async () => {
    const fetcher = async () => new Response(JSON.stringify({ results: [{ vulns: [{ id: 'GHSA-1' }, { id: 'GHSA-2' }, { id: 'GHSA-3' }] }, {}, {}] }), { status: 200 })
    const r = await dependencyAudit(ctx({ 'package.json': pkg }), fetcher)
    expect(ids(r)).toEqual(expect.arrayContaining(['vuln-lodash', 'old-left-pad']))
    expect(r.findings.find(f => f.id === 'vuln-lodash')!.severity).toBe('high')
  })
  it('says so when the database cannot be reached', async () => {
    const r = await dependencyAudit(ctx({ 'package.json': pkg }), async () => { throw new Error('offline') })
    expect(r.notChecked[0]).toMatch(/could not be reached/)
  })
  it('handles a project with no package.json', async () => {
    expect((await dependencyAudit(ctx({}))).summary).toMatch(/no package.json/)
  })
})

describe('AI actions (model replaced by a stub)', () => {
  const files = { 'src/lib/price.ts': 'export const total = (a:number,b:number)=>a+b', 'src/App.tsx': 'x', 'README.md': 'A tiny invoice app' }
  it('launch kit writes five drafts, adds the live link and flags stock phrases', async () => {
    const r = await launchKit(ctx(files, 'https://wyberai.com/app/x'), async () => ({ productHuntTagline: 'Invoices in a minute', productHuntDescription: 'Make an invoice.', productHuntFirstComment: 'I built this. Tell me what is missing.', linkedin: 'A seamless way to bill.', xThread: ['One', 'Two'], pressRelease: 'Headline', faq: [{ q: 'Free?', a: 'Yes.' }] }))
    expect(Object.keys(r.files!)).toHaveLength(5)
    expect(r.files!['docs/launch/LINKEDIN.md']).toContain('https://wyberai.com/app/x')
    expect(ids(r)).toContain('copy-tell')
    expect(tellsIn('Invoices in a minute')).toEqual([])
  })
  it('tests: keeps safe test paths, drops traversal and overwrites, always adds CI', async () => {
    const r = await writeTests(ctx(files), async () => ({ files: [{ path: 'src/lib/price.test.ts', content: 'import {total} from "./price"' }, { path: '../evil.test.ts', content: 'x' }, { path: 'src/lib/price.ts', content: 'overwrite' }, { path: '/abs.test.ts', content: 'x' }], notes: ['n'] }))
    expect(Object.keys(r.files!).sort()).toEqual(['.github/workflows/tests.yml', 'src/lib/price.test.ts'])
    expect(r.notChecked[0]).toMatch(/not run/)
  })
  it('seed data writes JSON and valid-looking SQL, escapes quotes and ignores bad column names', async () => {
    const r = await seedData(ctx(files), async () => ({ tables: [{ name: 'clients', rows: [{ id: 1, name: "O'Neil", 'bad col;drop': 1 }, { id: 2, name: 'Ann' }] }, { name: 'x;drop', rows: [{ a: 1 }] }], notes: [] }))
    expect(r.files!['seed/seed.sql']).toContain("'O''Neil'")
    expect(r.files!['seed/seed.sql']).not.toContain(';drop')
    expect(r.files!['seed/seed.sql'].match(/insert into/g)).toHaveLength(2)
    expect(JSON.parse(r.files!['seed/seed.json']).clients).toHaveLength(2)
  })
  it('reports when the model gives back nothing usable', async () => {
    expect(ids(await seedData(ctx(files), async () => ({})))).toContain('no-shape')
    expect(ids(await writeTests(ctx(files), async () => ({})))).toContain('no-tests')
  })
  it('refuses to run an AI action with no model available', async () => {
    await expect(runAction('launch-kit', ctx(files))).rejects.toThrow('not available')
  })
})

describe('release notes', () => {
  const before = { 'src/a.ts': 'one\ntwo\nthree', 'src/old.ts': 'gone', 'package-lock.json': 'x', 'CHANGELOG.md': '# Changelog\n\n## 2026-01-01: First\n\n- Start\n' }
  const after = { 'src/a.ts': 'one\nTWO\nthree\nfour', 'src/new.ts': 'fresh', 'package-lock.json': 'y', 'CHANGELOG.md': '# Changelog\n\n## 2026-01-01: First\n\n- Start\n' }
  const gen = async () => ({ title: 'Faster totals', added: ['A new page.'], changed: ['Totals update sooner.'], fixed: [], removed: [] })
  it('lists added, removed and changed files, ignoring lock files and the changelog', () => {
    const d = diffFiles(before, after)
    expect(d.added).toEqual(['src/new.ts'])
    expect(d.removed).toEqual(['src/old.ts'])
    expect(d.changed).toEqual([{ path: 'src/a.ts', plus: 2, minus: 1 }])
  })
  it('puts a dated entry above the old ones and keeps them', async () => {
    const r = await releaseNotes({ ...ctx(after), previousFiles: before }, gen)
    const text = r.files!['CHANGELOG.md']
    expect(text.startsWith('# Changelog\n\n## ')).toBe(true)
    expect(text).toMatch(/## \d{4}-\d{2}-\d{2}: Faster totals/)
    expect(text.indexOf('Faster totals')).toBeLessThan(text.indexOf('First'))
    expect(text).toContain('### Added\n- A new page.')
    expect(text).not.toContain('### Fixed')
    expect(r.score).toBeNull()
  })
  it('says what is needed, and charges nothing, when there is nothing to compare', async () => {
    await expect(releaseNotes({ ...ctx(after), previousFiles: null }, gen)).rejects.toThrow(/restore point/)
    await expect(releaseNotes({ ...ctx(before), previousFiles: before }, gen)).rejects.toThrow(/Nothing has changed/)
  })
  it('is listed, priced and runs through the dispatcher', async () => {
    expect(actionCost('release-notes')).toBe(50)
    await expect(runAction('release-notes', { ...ctx(after), previousFiles: before })).rejects.toThrow('not available')
  })
})

describe('data readiness', () => {
  const SB = `import { createClient } from '@supabase/supabase-js'\nexport const supabase = createClient(url, key)\n`
  const GOOD_SQL = `create table notes (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users not null default auth.uid(), body text);\nalter table notes enable row level security;\ncreate policy "own" on notes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);`
  const modeOf = (files: Record<string, string>) => dataReadiness(ctx(files)).summary
  it('names each of the five cases in plain words', () => {
    expect(modeOf({ 'src/App.tsx': 'const [items,setItems]=useState([{ id: 1, name: "A" }])' })).toMatch(/forgotten when the page reloads/)
    expect(modeOf({ 'src/App.tsx': 'localStorage.setItem("k", JSON.stringify(x))' })).toMatch(/browser, on that one device/)
    expect(modeOf({ 'src/App.tsx': 'fetch("/api/cloud/x", { method: "POST" }); const t = "public_leads"' })).toMatch(/no way to read them back/)
    expect(modeOf({ 'src/db.ts': SB + 'supabase.from("notes").select()' })).toMatch(/real database, but no sign-in/)
    expect(modeOf({ 'src/db.ts': SB + 'supabase.auth.signInWithPassword({email,password})' })).toMatch(/real database with sign-in/)
  })
  it('flags an app that holds data only in memory, and says it is fine for a design preview', () => {
    const r = dataReadiness(ctx({ 'src/App.tsx': 'const [rows,setRows]=useState([{ id: 1, n: "x" }])' }))
    expect(ids(r)).toEqual(['data-in-memory'])
    expect(r.findings[0].fix).toMatch(/design preview/)
  })
  it('a database with login, owner column, RLS and a real policy comes back clean', () => {
    const r = dataReadiness(ctx({ 'src/db.ts': SB + 'supabase.auth.getSession(); supabase.from("notes").insert({ body: b, user_id: u })', 'supabase/schema.sql': GOOD_SQL }))
    expect(r.findings).toEqual([])
    expect(r.score).toBe(100)
    expect(r.passed.join(' ')).toMatch(/"notes": row-level security on/)
  })
  it('flags a table with row-level security off as critical, and an open policy as high', () => {
    const off = dataReadiness(ctx({ 'src/db.ts': SB + 'supabase.auth.getSession(); supabase.from("notes").select()', 'schema.sql': 'create table notes (id int primary key, user_id uuid, body text);' }))
    expect(off.findings.find(f => f.id === 'rls-off')?.severity).toBe('critical')
    const open = dataReadiness(ctx({ 'src/db.ts': SB + 'supabase.auth.getSession(); supabase.from("notes").select()', 'schema.sql': 'create table notes (id int primary key, user_id uuid, body text);\nalter table notes enable row level security;\ncreate policy "all" on notes for select using (true);' }))
    expect(ids(open)).toContain('policy-open')
  })
  it('catches a save that does not set a required owner, and a table the code reads but nothing creates', () => {
    const r = dataReadiness(ctx({ 'src/db.ts': SB + 'supabase.auth.getSession(); supabase.from("tasks").insert({ title: t }); supabase.from("ghost").select()', 'schema.sql': 'create table tasks (id int primary key, user_id uuid not null, title text);\nalter table tasks enable row level security;\ncreate policy "o" on tasks for all using (auth.uid() = user_id);' }))
    expect(ids(r)).toContain('insert-no-owner')
    expect(ids(r)).toContain('table-missing')
  })
  it('says when a database is used but the project holds no schema', () => {
    expect(ids(dataReadiness(ctx({ 'src/db.ts': SB + 'supabase.auth.getSession(); supabase.from("notes").select()' })))).toContain('no-schema')
  })
  it('flags a sign-in that compares against a password in the code', () => {
    expect(ids(dataReadiness(ctx({ 'src/Login.tsx': 'if (password === "admin123") setLoggedIn(true)' })))).toContain('fake-login')
  })
  it('reads the schema the builder writes at the end of a code file, and finds it clean', () => {
    const app = `${SB}supabase.auth.getSession();
supabase.from("items").insert({ title: t, user_id: user.id });
/* SQL TO RUN IN SUPABASE DASHBOARD → SQL EDITOR:
create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  title text not null,
  created_at timestamptz default now()
);
alter table items enable row level security;
drop policy if exists "Users manage own items" on items;
create policy "Users manage own items" on items for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
*/`
    const r = dataReadiness(ctx({ 'src/lib/db.ts': app }))
    expect(r.findings).toEqual([])
    expect(r.passed.join(' ')).toMatch(/"items": row-level security on/)
  })
  it('is listed under Data, priced, and runs through the dispatcher', async () => {
    expect(actionCost('data-ready')).toBe(40)
    expect((await runAction('data-ready', ctx({ 'a.tsx': 'x' }))).actionId).toBe('data-ready')
  })
})

describe('payments readiness', () => {
  const cfgFile = () => { const r = parseCheckout({ provider: 'razorpay', currency: 'INR', items: { tee: { name: 'T-shirt', amount: 49900 }, mug: { name: 'Mug', amount: 29900 } } }); if (!r.ok) throw new Error(r.error); return configFileContent(r.checkout) }
  const gateway = (app: string) => ({ 'app-functions.json': cfgFile(), [CLIENT_PATH]: clientSource('11111111-1111-4111-8111-111111111111', 'https://wyberai.com', 'razorpay'), 'src/App.tsx': app })
  const SHOP = `import { buy } from './lib/app-functions'\nexport default () => <div><h2>T-shirt ₹499</h2><button onClick={async () => { const r = await buy('tee'); if (!r.ok) alert(r.error) }}>Buy now</button><h2>Mug ₹299</h2><button onClick={() => buy('mug')}>Buy now</button></div>`
  const pay = (files: Record<string, string>) => paymentsReadiness(ctx(files))
  it('a shop wired to the gateway, with every button on the price list, comes back clean', () => {
    const r = pay(gateway(SHOP))
    expect(r.summary).toMatch(/payment gateway/)
    expect(ids(r).filter(i => i !== 'buy-result-ignored')).toEqual([])
    expect(r.passed.join(' ')).toMatch(/Every Buy button points at an item/)
  })
  it('says a page with prices and a Buy button but no way to charge is not real', () => {
    const r = pay({ 'src/App.tsx': 'export default () => <div><p>T-shirt $20</p><button>Add to cart</button></div>' })
    expect(ids(r)).toEqual(['no-real-payment'])
    expect(r.summary).toMatch(/no payment is really taken/)
  })
  it('catches a Pay button that shows success on its own, and card number fields', () => {
    const fake = pay({ 'src/Checkout.tsx': 'export default () => { const [p,setPaid]=useState(false); return <button onClick={() => setPaid(true)}>Pay now $20</button> }' })
    expect(ids(fake)).toContain('fake-payment-success')
    const timer = pay({ 'src/Checkout.tsx': 'function pay(){ setTimeout(() => { setOrderPlaced(true) }, 1500) } export default () => <button onClick={pay}>Checkout $20</button>' })
    expect(ids(timer)).toContain('fake-payment-success')
    const card = pay({ 'src/Pay.tsx': 'export default () => <form><input placeholder="Card number" /><input placeholder="CVV" /><button>Pay now $20</button></form>' })
    expect(card.findings.find(f => f.id === 'collects-card-details')?.severity).toBe('critical')
  })
  it('catches buy() for an item that is not for sale, and buy() with payments not connected', () => {
    const wrong = pay(gateway(SHOP.replace("buy('mug')", "buy('hoodie')")))
    expect(ids(wrong)).toContain('buy-unknown-item')
    expect(wrong.findings.find(f => f.id === 'buy-unknown-item')?.fix).toMatch(/tee, mug/)
    const unconnected = pay({ 'src/App.tsx': SHOP })
    expect(ids(unconnected)).toContain('gateway-not-connected')
  })
  it('catches a copy that was detached, and an item nobody sells', () => {
    const copy = detachPayments(gateway(SHOP) as Record<string, unknown>) as Record<string, string>
    expect(ids(pay(copy))).toContain('payments-detached')
    expect(ids(pay(gateway(SHOP.replace(/<h2>Mug[\s\S]*?<\/button>/, ''))))).toContain('item-without-button')
  })
  it('is quiet for an app that sells nothing, and flags payment code that runs in the visitor\'s browser', () => {
    expect(ids(pay({ 'src/App.tsx': 'export default () => <h1>Hello</h1>' }))).toEqual([])
    expect(pay({ 'src/App.tsx': 'export default () => <h1>Hello</h1>' }).summary).toMatch(/Nothing in this app asks anyone to pay/)
    expect(ids(pay({ 'src/App.tsx': 'const s = await loadStripe(k); s.redirectToCheckout({})' }))).toContain('own-provider-code')
  })
  it('is listed, priced and runs through the dispatcher', async () => {
    expect(actionCost('payments-ready')).toBe(40)
    expect((await runAction('payments-ready', ctx({ 'a.tsx': 'x' }))).actionId).toBe('payments-ready')
  })
})

describe('data readiness: people promoting themselves', () => {
  const APP = "import { createClient } from '@supabase/supabase-js'\nsupabase.auth.getSession(); supabase.from('profiles').select()"
  const profiles = (extra = '', policy = 'create policy "own" on profiles for all using (auth.uid() = id) with check (auth.uid() = id);') =>
    ({ 'src/db.ts': APP, 'schema.sql': `create table profiles (\n  id uuid primary key references auth.users,\n  name text,\n  role text default 'member'\n);\nalter table profiles enable row level security;\n${policy}\n${extra}` })
  it('flags a role column that the owner-edit policy lets each person change', () => {
    const r = dataReadiness(ctx(profiles()))
    const f = r.findings.find(x => x.id === 'role-self-escalation')
    expect(f?.severity).toBe('high')
    expect(f?.title).toContain('"role"')
    expect(f?.fix).toMatch(/revoke update \(role\) on profiles/)
  })
  it('also catches plan, credits and similar power columns, and a policy with no for-clause', () => {
    const files = profiles('', 'create policy "own" on profiles using (id = auth.uid());')
    files['schema.sql'] = files['schema.sql'].replace("role text default 'member'", 'credits int default 0,\n  is_admin boolean default false')
    expect(dataReadiness(ctx(files)).findings.filter(x => x.id === 'role-self-escalation').map(x => x.title).join('|')).toMatch(/credits.*\|.*is_admin/)
  })
  it('is quiet when the column is revoked, when people can only read their row, or when the table has no power column', () => {
    expect(ids(dataReadiness(ctx(profiles('revoke update (role) on profiles from authenticated;'))))).not.toContain('role-self-escalation')
    expect(ids(dataReadiness(ctx(profiles('', 'create policy "read own" on profiles for select using (auth.uid() = id);'))))).not.toContain('role-self-escalation')
    const plain = profiles(); plain['schema.sql'] = plain['schema.sql'].replace("role text default 'member'", 'bio text')
    expect(ids(dataReadiness(ctx(plain)))).not.toContain('role-self-escalation')
  })
})
