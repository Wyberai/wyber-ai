import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { envNames, envExample, projectDocument } from './project-docs'
import { hostingFiles, hostingGuide, viteConfigFiles } from './hosting-files'
import { sanitizeFiles } from './sanitize-files'

const files = {
  'package.json': { content: '{"dependencies":{"react":"^19"},"devDependencies":{"vite":"^6"}}' },
  'src/App.tsx': { content: '<Route path="/book" element={<Book/>} />; const u = import.meta.env.VITE_SUPABASE_URL; import.meta.env.DEV' },
  'src/pages/Book.tsx': { content: 'export default 1' },
  'api/pay.ts': { content: "process.env['STRIPE_SECRET_KEY'] ?? 'sk-should-not-appear'; process.env.NODE_ENV" },
  'supabase/schema.sql': { content: 'create table public.bookings (\n  id uuid primary key,\n  price numeric(10,2),\n  -- note text,\n  unique (id)\n);' },
}

describe('the project document', () => {
  const doc = projectDocument(files, { name: 'Salon', knowledge: 'Bookings for one salon.' })
  it('lists what is in the code', () => {
    for (const expected of ['# Salon', 'Bookings for one salon.', 'Route `/book`', '`src/pages/Book.tsx`', '`api/pay.ts`', '**bookings**: id, price', '`STRIPE_SECRET_KEY`', 'react ^19']) {
      expect(doc).toContain(expected)
    }
  })
  it('lists setting names only, never values', () => {
    expect(envNames(files)).toEqual(['STRIPE_SECRET_KEY', 'VITE_SUPABASE_URL'])
    expect(envExample(envNames(files))).toContain('STRIPE_SECRET_KEY=\n')
    expect(doc).not.toContain('sk-should-not-appear')
  })
  it('says plainly when something was not found', () => {
    const empty = projectDocument({}, { name: '' })
    expect(empty).toContain('No table definitions were found')
    expect(empty).toContain('No project knowledge has been written yet.')
  })
})

describe('hosting files for a download', () => {
  const plain = { 'package.json': files['package.json'] }
  it('adds settings for three hosts to a plain Vite app', () => {
    expect(Object.keys(hostingFiles(plain)).sort()).toEqual(['netlify.toml', 'public/_redirects', 'vercel.json'])
    expect(hostingGuide(plain)).toContain('Cloudflare Pages')
  })
  it('offers only Vercel when there is server code, and keeps /api working', () => {
    const out = hostingFiles(files)
    expect(Object.keys(out)).toEqual(['vercel.json'])
    expect(new RegExp(`^${JSON.parse(out['vercel.json']).rewrites[0].source}$`).test('/api/pay')).toBe(false)
    expect(new RegExp(`^${JSON.parse(out['vercel.json']).rewrites[0].source}$`).test('/book')).toBe(true)
    expect(hostingGuide(files)).toContain('written for Vercel')
  })
  it('never replaces the project’s own file, and leaves other project types alone', () => {
    expect(hostingFiles({ ...plain, 'vercel.json': { content: '{}' } })['vercel.json']).toBeUndefined()
    expect(hostingFiles({ 'package.json': { content: '{"dependencies":{"next":"16"}}' } })).toEqual({})
    expect(hostingFiles({ 'App.tsx': { content: '' } })).toEqual({})
  })
  it('gives a downloaded app the JSX setting it needs to open', () => {
    const project = sanitizeFiles({ 'src/App.tsx': { content: 'export default function App() { return <main>hi</main> }' } }) as Record<string, { content: string }>
    expect(viteConfigFiles(project)['vite.config.js']).toContain("jsx: 'automatic'")
    expect(viteConfigFiles({ ...project, 'vite.config.ts': { content: 'x' } })).toEqual({})
    expect(viteConfigFiles({ ...project, 'src/A.vue': { content: 'x' } })).toEqual({})
    expect(viteConfigFiles({ 'App.tsx': { content: '' } })).toEqual({})
    expect(fs.readFileSync('src/app/api/export/route.ts', 'utf8')).toContain('viteConfigFiles(files)')
  })
  it('the download uses them', () => {
    const route = fs.readFileSync('src/app/api/export/route.ts', 'utf8')
    expect(route).toContain('hostingFiles(files)')
    expect(route).toContain('projectDocument(')
  })
})
