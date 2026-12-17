import { describe, expect, it } from 'vitest'
import { runAction } from './run'
import type { ActionContext } from './types'

const ctx = (files: Record<string, string>): ActionContext => ({ name: 'Shop', files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { content: v }])), publishedUrl: null })
const run = (files: Record<string, string>) => runAction('privacy-map', ctx(files))
const ids = (r: Awaited<ReturnType<typeof run>>) => r.findings.map(f => f.id)

const FORM = `export function Contact(){ return <form><input name="email" type="email"/><input placeholder="Phone number" name="phone"/><input name="full_name"/></form> }`

describe('personal data map', () => {
  it('finds nothing and says so for a page that collects nothing', async () => {
    const r = await run({ 'src/App.tsx': 'export default () => <h1>Hello</h1>' })
    expect(r.summary).toMatch(/No personal data/)
    expect(r.findings).toEqual([])
    expect(r.files?.['docs/wyber/PRIVACY_MAP.md']).toContain('Nothing that looks like personal data')
  })
  it('maps form fields and the database columns they are saved into', async () => {
    const r = await run({
      'src/Contact.tsx': FORM + `\nawait supabase.from('leads').insert({ email, phone, full_name })`,
      'supabase/schema.sql': `create table public.leads (\n  id uuid primary key,\n  email text,\n  phone text,\n  dob date\n);`,
    })
    const md = r.files!['docs/wyber/PRIVACY_MAP.md']
    expect(md).toContain('email address'); expect(md).toContain('phone number'); expect(md).toContain('date of birth')
    expect(md).toContain('stored in the "leads" table'); expect(md).toContain('Database tables used: leads')
  })
  it('finds fields defined as data and record shapes, the way a shared schema-driven form keeps them', async () => {
    const r = await run({
      'src/schema.ts': `export const customers = { fields: [{ key: 'name', label: 'Customer name' }, { key: 'phone', label: 'Phone' }, { key: 'address', label: 'Address' }] }`,
      'src/db.ts': `export interface Customer { id: string; name: string; phone: string; address: string }`,
    })
    const md = r.files!['docs/wyber/PRIVACY_MAP.md']
    expect(r.summary).not.toMatch(/No personal data/)
    expect(md).toContain('phone number'); expect(md).toContain('address'); expect(md).toContain('a field the app defines')
  })
  it('reads a JSON field spec, the way a generated tracker lists its entity fields', async () => {
    const spec = JSON.stringify({ model: { entities: [{ id: 'customers', fields: [{ id: 'name', type: 'text' }, { id: 'phone', type: 'phone' }, { id: 'address', type: 'text' }] }] } })
    const r = await run({ 'src/build-spec.json': spec, 'package.json': JSON.stringify({ name: 'x', scripts: { phone: 'y' } }) })
    expect(r.summary).not.toMatch(/No personal data/)
    expect(r.files!['docs/wyber/PRIVACY_MAP.md']).toContain('phone number')
    const only = await run({ 'package.json': JSON.stringify({ dependencies: { phone: '1' } }) })
    expect(only.summary).toMatch(/No personal data/)
  })
  it('does not call a lone "name" in a record or a plain config personal data', async () => {
    const r = await run({ 'src/types.ts': `export interface Product { id: string; name: string; price: number }\nexport const menu = [{ key: 'Home', label: 'Home page' }]` })
    expect(r.summary).toMatch(/No personal data/)
  })
  it('flags personal data with no privacy policy, and stops flagging once one with a contact exists', async () => {
    const without = await run({ 'src/Contact.tsx': FORM })
    expect(ids(without)).toContain('no-policy')
    const withPolicy = await run({ 'src/Contact.tsx': FORM, 'docs/legal/PRIVACY_POLICY.md': 'Privacy policy. Write to help@shop.in to see or delete your data.' })
    expect(ids(withPolicy)).not.toContain('no-policy')
    expect(ids(withPolicy)).not.toContain('policy-no-contact')
    expect(withPolicy.passed).toContain('A privacy policy is present.')
    expect(ids(await run({ 'src/Contact.tsx': FORM, 'docs/legal/PRIVACY_POLICY.md': 'Privacy policy. We care.' }))).toContain('policy-no-contact')
  })
  it('flags tracking tools without a consent notice, and accepts one with a banner', async () => {
    const ga = `<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>`
    expect(ids(await run({ 'index.html': ga }))).toContain('no-consent')
    const ok = await run({ 'index.html': ga, 'src/CookieBanner.tsx': 'export const CookieBanner = () => <div>Accept cookies</div>' })
    expect(ids(ok)).not.toContain('no-consent')
    expect(ok.passed.join(' ')).toMatch(/consent notice/)
  })
  it('treats Google Fonts alone as nothing to list, and lists real services', async () => {
    expect(ids(await run({ 'index.html': '<link href="https://fonts.googleapis.com/css2?family=Inter">' }))).not.toContain('third-parties')
    const r = await run({ 'index.html': '<iframe src="https://www.youtube.com/embed/x"></iframe><script src="https://client.crisp.chat/l.js"></script>' })
    expect(r.findings.find(f => f.id === 'third-parties')?.title).toMatch(/2 outside services/)
  })
  it('is firm about sensitive, ID and bank details and a home-made password column', async () => {
    const r = await run({
      'supabase/schema.sql': `create table public.patients (\n  id uuid primary key,\n  diagnosis text,\n  aadhaar text,\n  card_number text,\n  password text\n);`,
      'docs/PRIVACY.md': 'Privacy policy a@b.in',
    })
    for (const id of ['sensitive', 'identity-financial', 'password-column']) expect(ids(r), id).toContain(id)
    expect(r.findings.filter(f => ['sensitive', 'identity-financial', 'password-column'].includes(f.id)).every(f => f.severity === 'high')).toBe(true)
  })
  it('asks for a delete option when data is kept in a database, and notes one when it exists', async () => {
    const base = { 'src/Contact.tsx': FORM + `\nawait supabase.from('leads').insert({ email })`, 'docs/PRIVACY.md': 'Privacy policy a@b.in' }
    expect(ids(await run(base))).toEqual(expect.arrayContaining(['no-delete', 'no-export']))
    const r = await run({ ...base, 'src/Account.tsx': 'export const A = () => <button>Delete my account</button>; // export my data' })
    expect(ids(r)).not.toContain('no-delete'); expect(ids(r)).not.toContain('no-export')
  })
  it('always says what it did not look at', async () => {
    const r = await run({ 'src/App.tsx': 'x' })
    expect(r.notChecked.join(' ')).toMatch(/database today/)
    expect(r.notChecked.join(' ')).toMatch(/legally enough/)
  })
})
