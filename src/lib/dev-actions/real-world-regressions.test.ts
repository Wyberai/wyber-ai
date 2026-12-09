import { describe, it, expect } from 'vitest'
import { readSchema, dataReadiness } from './data-ready'
import { authReview, responsiveCheck, secretsSweep } from './static-checks'
import type { ActionContext, ProjectFiles } from './types'

// Each case here came from running Developer mode on real projects and finding it wrong (a warning about something that was not true).
// The code shapes are rewritten small; what matters is the pattern.

const ctx = (files: Record<string, string>): ActionContext => ({ name: 'real', files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { content: v }])) as ProjectFiles, publishedUrl: null })
const ids = (r: { findings: { id: string }[] }) => r.findings.map(f => f.id)

describe('a schema that is a history of migrations', () => {
  const m1 = `create table orders (id uuid primary key, user_id uuid not null, total int);
alter table orders enable row level security;
create policy "all" on orders for select using (true);`
  const m2 = `drop policy "all" on orders;
create policy "own" on orders for select using (auth.uid() = user_id);`

  it('does not report a policy that a later migration dropped', () => {
    const t = readSchema([['migrations/001_core.sql', m1], ['migrations/002_lock.sql', m2]])
    expect(t[0].policies).toHaveLength(1)
    expect(t[0].policies[0]).toMatch(/auth\.uid/)
  })
  it('reads files in name order, not the order they were listed', () => {
    const t = readSchema([['migrations/002_lock.sql', m2], ['migrations/001_core.sql', m1]])
    expect(t[0].policies.join(' ')).not.toMatch(/using \(true\)/)
  })
  it('gives the same answer when a combined copy of every migration is also in the project', () => {
    const alone = readSchema([['migrations/001_core.sql', m1], ['migrations/002_lock.sql', m2]])
    const withCombined = readSchema([['migrations/001_core.sql', m1], ['migrations/002_lock.sql', m2], ['migrations/_combined.sql', `${m1}\n${m2}`]])
    expect(withCombined[0].policies).toEqual(alone[0].policies)
    expect(withCombined).toHaveLength(1)
  })
  it('notices security switched off later, a table dropped later, and an owner column added later', () => {
    const t = readSchema([
      ['db/001.sql', 'create table a (id int); alter table a enable row level security; create table b (id int); create table c (id int);'],
      ['db/002.sql', 'alter table a disable row level security; drop table b; alter table c add column if not exists user_id uuid not null;'],
    ])
    expect(t.map(x => x.name).sort()).toEqual(['a', 'c'])
    expect(t.find(x => x.name === 'a')!.rls).toBe(false)
    expect(t.find(x => x.name === 'c')!.hasOwner).toBe(true)
    expect(t.find(x => x.name === 'c')!.ownerNeedsValue).toBe(true)
  })
  it('still reads a schema the builder wrote inside a comment in a code file', () => {
    const t = readSchema([['src/App.tsx', '/* SQL TO RUN\ncreate table items (id int, user_id uuid);\nalter table items enable row level security;\ncreate policy p on items for all using (auth.uid() = user_id);\n*/ export default 1']])
    expect(t[0].rls).toBe(true)
    expect(t[0].policies).toHaveLength(1)
  })
  it('stops warning about open policies on a project whose later migrations closed them', () => {
    const r = dataReadiness(ctx({ 'src/lib/db.ts': "import { createClient } from '@supabase/supabase-js'; const s = createClient(a, b); s.auth.getUser()", 'migrations/001_core.sql': m1, 'migrations/002_lock.sql': m2 }))
    expect(ids(r)).not.toContain('policy-open')
  })
  it('treats a table with security on and no policy as deliberate when the server uses the all-access key', () => {
    const files = { 'src/lib/db.ts': "import { createClient } from '@supabase/supabase-js'; const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!)", 'schema.sql': 'create table jobs (id int); alter table jobs enable row level security;' }
    expect(dataReadiness(ctx(files)).findings.find(f => f.id === 'rls-no-policy')?.severity).toBe('low')
    expect(dataReadiness(ctx({ ...files, 'src/lib/db.ts': "import { createClient } from '@supabase/supabase-js'; createClient(url, anon)" })).findings.find(f => f.id === 'rls-no-policy')?.severity).toBe('medium')
  })
})

describe('secrets that are only stand-ins', () => {
  const code = (s: string) => secretsSweep(ctx({ 'src/lib/x.ts': s })).findings.filter(f => f.id === 'secret-in-code')
  it('does not flag a placeholder token shown as an example in a form', () => {
    expect(code(`authPlaceholder: 'xoxb-xxxxxxxxxxxx-xxxxxxxxxxxx-xxxxxxxxxxxxxxxxxxxxxxxx'`)).toEqual([])
  })
  it('does not flag database addresses on this computer, in a container, or at an example domain', () => {
    const c = (u: string) => code(`const url = '${u}'`)
    expect(c('postgres://postgres:postgres@localhost:5432/app_test')).toEqual([])
    expect(c('postgres://u:p@db.example.com:5432/app')).toEqual([])
    expect(c('postgres://app:hunter2@host.docker.internal:5432/app')).toEqual([])
    expect(c('postgresql://user:${DB_PASSWORD}@prod-db:5432/app')).toEqual([])
    expect(c('postgres://user:password@somehost.internal:5432/app')).toEqual([])
  })
  it('still flags a real-looking token and a real database address', () => {
    // Built at run time so this file never holds something that looks like a real credential.
    const slack = ['xoxb', '2819345601', '9034871265', 'QwErTyUiOpAsDfGhJkLzXcVb'].join('-')
    const db = ['postgres://app_user', ['Xk29fjQ7vLm3', 'Zp81Rt5Y'].join('') + '@db.abcdefghijkl.supabase.co:5432/postgres'].join(':')
    expect(code(`const t = '${slack}'`).map(f => f.title)).toEqual(['Slack token in the project'])
    expect(code(`const u = '${db}'`).map(f => f.title)).toEqual(['Database connection string in the project'])
  })
  it('still blocks a low-variety value for a key with a fixed prefix', () => {
    expect(code(`const k = 'sk_live_${'a'.repeat(24)}'`)).toHaveLength(1)
  })
})

describe('who is calling a route that uses the all-access key', () => {
  const route = (head: string) => `import { createAdminClient } from '@/lib/supabase/server'\n${head}\nexport async function POST(req: Request) {\n  const db = createAdminClient()\n  await db.from('x').insert({})\n}`
  const flagged = (head: string) => ids(authReview(ctx({ 'src/app/api/a/route.ts': route(head) }))).includes('admin-client-no-auth')
  it('accepts the usual ways a route checks the caller', () => {
    expect(flagged("import { verifyCronSecret } from '@/lib/cron-auth'\nconst ok = (req: Request) => verifyCronSecret(req)")).toBe(false)
    expect(flagged("import { requireAdmin } from '@/lib/guard'\nconst a = async (r: Request) => requireAdmin(r)")).toBe(false)
    expect(flagged("const wrapped = (r: Request) => withManageAuth(r, async () => 1)")).toBe(false)
    expect(flagged("const secret = (r: Request) => r.headers.get('x-cron-secret')")).toBe(false)
  })
  it('still flags a route that checks nothing', () => {
    expect(flagged('const nothing = 1')).toBe(true)
  })
})

describe('a phone app is not judged by web page rules', () => {
  it('does not ask a React Native app for media queries or fixed-width fixes', () => {
    const r = responsiveCheck(ctx({ 'package.json': '{"dependencies":{"expo":"~50","react-native":"0.73"}}', 'src/Screen.tsx': "import { View } from 'react-native'\nexport const s = { box: { width: 600, fontSize: 11 } }" }))
    expect(ids(r)).not.toContain('no-breakpoints')
    expect(ids(r)).not.toContain('fixed-wide')
  })
  it('still asks a web page for them', () => {
    const r = responsiveCheck(ctx({ 'src/App.tsx': "export const s = { box: { width: '700px' } }; export default () => <div style={{ width: '700px' }}>hi</div>" }))
    expect(ids(r)).toContain('no-breakpoints')
  })
})

describe('a private page that is guarded somewhere else', () => {
  const page = { 'src/app/admin/orders/page.tsx': 'export default function P() { return <div>Orders</div> }' }
  const flagged = (files: Record<string, string>) => ids(authReview(ctx(files))).includes('page-no-guard')
  it('is flagged when nothing guards it', () => {
    expect(flagged(page)).toBe(true)
  })
  it('is not flagged when the project middleware checks a session for that section', () => {
    expect(flagged({ ...page, 'src/proxy.ts': "import { NextResponse } from 'next/server'\nexport function proxy(req: any) { if (req.nextUrl.pathname.startsWith('/admin') && !req.cookies.get('session')) return NextResponse.redirect(new URL('/login', req.url)) }" })).toBe(false)
  })
  it('is not flagged when a layout above it checks the user', () => {
    expect(flagged({ ...page, 'src/app/admin/layout.tsx': "import { redirect } from 'next/navigation'\nexport default async function L({ children }: any) { const u = await getUser(); if (!u) redirect('/login'); return children }" })).toBe(false)
  })
  it('is still flagged when the middleware is for some other section', () => {
    expect(flagged({ ...page, 'src/middleware.ts': "import { NextResponse } from 'next/server'\nexport function middleware(req: any) { if (req.nextUrl.pathname.startsWith('/account') && !req.cookies.get('session')) return NextResponse.redirect(new URL('/login', req.url)) }" })).toBe(true)
  })
})

describe('a policy that says true', () => {
  const open = (policy: string) => dataReadiness(ctx({
    'src/lib/db.ts': "import { createClient } from '@supabase/supabase-js'; const s = createClient(a, b); s.auth.getUser()",
    'schema.sql': `create table notes (id int, user_id uuid); alter table notes enable row level security; ${policy}`,
  })).findings.some(f => f.id === 'policy-open')
  it('is a hole for everyone, or for signed-in people', () => {
    expect(open('create policy p on notes for all using (true);')).toBe(true)
    expect(open('create policy p on notes for all to authenticated using (true);')).toBe(true)
    expect(open('create policy p on notes for all to anon, service_role using (true);')).toBe(true)
  })
  it('is not one when it is limited to the service role, which skips these rules anyway', () => {
    expect(open('create policy p on notes for all to service_role using (true) with check (true);')).toBe(false)
  })
})
