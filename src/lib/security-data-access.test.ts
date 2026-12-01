import { describe, it, expect } from 'vitest'
import { tablesWithoutRls, openWritePolicies, serviceKeyRoutesWithoutAuth, privateServiceCallsInApp } from './security-data-access'
import { runSecurityBeastScan, SECURITY_BEAST_CHECKLIST, SECURITY_FIX_PROMPTS } from './security-beast-scan'

const sql = (s: string) => ({ 'supabase/schema.sql': s })

describe('tables without row-level security', () => {
  it('finds an unprotected table among protected ones', () => {
    expect(tablesWithoutRls(sql(`create table public."Orders" (id int); CREATE TABLE IF NOT EXISTS notes (id int);
      alter table notes enable row level security;`))).toEqual(['orders'])
  })
  it('accepts security switched on in a later file, whatever the quoting', () => {
    expect(tablesWithoutRls({ 'm/001.sql': 'create table orders (id int);', 'm/002.sql': 'ALTER TABLE IF EXISTS "public"."orders" ENABLE ROW LEVEL SECURITY;' })).toEqual([])
  })
  it('ignores commented-out SQL and other schemas', () => {
    expect(tablesWithoutRls(sql('-- create table old (id int);\n/* create table older (id int); */ create table private.audit (id int);'))).toEqual([])
  })
  it('a commented-out enable does not count', () => {
    expect(tablesWithoutRls(sql('create table a (id int);\n-- alter table a enable row level security;'))).toEqual(['a'])
  })
})

describe('policies that let anyone change data', () => {
  it.each([
    'create policy "x" on orders for update using (true);',
    'create policy "x" on orders for delete using ( true );',
    'create policy "x" on orders using (true) with check (true);',
    'create policy "x" on orders for all with check (true);',
  ])('flags %s', s => {
    expect(openWritePolicies(sql(s))).toEqual(['"x" on orders'])
  })
  it.each([
    'create policy "public read" on menu for select using (true);',
    'create policy "contact form" on leads for insert with check (true);',
    'create policy "own rows" on orders for update using (auth.uid() = user_id) with check (true);',
    'create policy "server" on orders for all to service_role using (true);',
  ])('leaves %s alone', s => {
    expect(openWritePolicies(sql(s))).toEqual([])
  })
})

describe('server routes using the all-access key', () => {
  const route = (body: string) => ({ 'api/orders.ts': `const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY)\n${body}` })
  it('flags one with no caller check', () => {
    expect(serviceKeyRoutesWithoutAuth(route('export default async (req) => db.from("orders").select().eq("id", req.query.id)'))).toEqual(['api/orders.ts'])
  })
  it.each(['await db.auth.getUser(token)', 'stripe.webhooks.constructEvent(body, sig, secret)', 'if (req.headers.authorization !== x) return'])('accepts one that checks: %s', body => {
    expect(serviceKeyRoutesWithoutAuth(route(body))).toEqual([])
  })
})

describe('private services called from the app', () => {
  it.each([
    ['src/App.tsx', "await fetch('https://api.openai.com/v1/chat/completions', { headers })"],
    ['src/lib/pay.ts', 'axios.post(`https://api.stripe.com/v1/charges`, body)'],
    ['screens/Chat.tsx', "const API_URL = 'https://api.anthropic.com/v1/messages'"],
    ['index.html', "<script>x.open('POST', 'https://api.resend.com/emails')</script>"],
    ['src/mail.js', "request({ url: 'https://api.sendgrid.com/v3/mail/send' })"],
  ])('flags %s', (file, code) => expect(privateServiceCallsInApp({ [file]: code })).toHaveLength(1))

  it.each([
    ['api/chat.ts', "fetch('https://api.openai.com/v1/x')"],
    ['supabase/functions/pay/index.ts', "fetch('https://api.stripe.com/v1/x')"],
    ['src/mail.server.ts', "fetch('https://api.resend.com/emails')"],
    ['scripts/seed.ts', "fetch('https://api.openai.com/v1/x')"],
    ['src/App.tsx', '<a href="https://api.stripe.com/docs">Docs</a>'],
    ['src/App.tsx', "// fetch('https://api.openai.com/v1/x')"],
    ['src/App.tsx', "fetch('/api/chat')"],
  ])('leaves %s alone: %s', (file, code) => expect(privateServiceCallsInApp({ [file]: code })).toEqual([]))
})

describe('in the security scan', () => {
  const status = (files: Record<string, string>, id: string) => runSecurityBeastScan(files).checks.find(c => c.id === id)?.status
  it('reports each problem, with a fix instruction', () => {
    const bad = { 'supabase/schema.sql': 'create table a (id int); create policy p on b for delete using (true);', 'api/x.ts': 'process.env.SUPABASE_SERVICE_ROLE_KEY' }
    expect(status(bad, 'table-rls')).toBe('fail')
    expect(status(bad, 'open-write-policy')).toBe('fail')
    expect(status(bad, 'service-key-auth')).toBe('warn')
    for (const id of ['table-rls', 'open-write-policy', 'service-key-auth']) expect(SECURITY_FIX_PROMPTS[id]).toBeTruthy()
  })
  it('does not claim to have checked a database it cannot see', () => {
    const report = runSecurityBeastScan({ 'src/App.tsx': 'export default () => null' })
    expect(report.checks.find(c => c.id === 'table-rls')?.detail).toContain('No SQL files')
  })
  it('every listed check is produced', () => {
    expect(runSecurityBeastScan({}).checks.map(c => c.id).sort()).toEqual(SECURITY_BEAST_CHECKLIST.map(c => c.id).sort())
  })
})
