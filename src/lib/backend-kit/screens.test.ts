import { describe, it, expect } from 'vitest'
import { build, type Plugin } from 'esbuild'
import { addBookingScreens, removeBookingScreens, hasBookingScreens, isPublicKey, type ProjectFiles } from './screens'
import { BOOKING_SCHEMA_SQL } from './booking-schema'
import { CUSTOMER_TSX, OWNER_TSX } from './screens-source'
import { sanitizeFiles } from '@/lib/sanitize-files'
import { scanForExposedSecrets } from '@/lib/security-scan'

const jwt = (role: string) => ['e30', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'sig'].join('.')
const connection = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_abcdefghij1234', name: 'Asha’s "Salon" </script>' }
const app = "export default function App() { return <h1>My salon</h1> }\n"
const main = "import React from 'react';\nimport ReactDOM from 'react-dom/client';\nimport App from './App';\nimport './index.css';\nReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);\n"
const f = (content: string) => ({ content })
const text = (files: ProjectFiles, p: string) => { const v = files[p]; return typeof v === 'string' ? v : v?.content ?? '' }
const added = (files: ProjectFiles, c = connection) => { const r = addBookingScreens(files, c); if (!r.ok) throw new Error(r.reason); return r }

/** Bundles the app the way a build would: every import of our own files must resolve and parse. */
async function bundles(files: ProjectFiles, entry: string) {
  const all = sanitizeFiles(files as never) as ProjectFiles
  const virtual: Plugin = {
    name: 'virtual',
    setup(b) {
      b.onResolve({ filter: /^\.|^src\// }, a => {
        const parts = (a.importer ? a.importer.split('/').slice(0, -1) : []).concat(a.path.split('/'))
        const out: string[] = []
        for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p) }
        const base = out.join('/')
        const found = [base, base + '.tsx', base + '.ts', base + '.jsx', base + '.js'].find(c => c in all)
        return found ? { path: found, namespace: 'v' } : { errors: [{ text: 'missing file ' + base }] }
      })
      b.onResolve({ filter: /.*/ }, a => (a.kind === 'entry-point' ? undefined : { path: a.path, external: true }))
      b.onLoad({ filter: /.*/, namespace: 'v' }, a => ({ contents: text(all, a.path), loader: a.path.endsWith('.css') ? 'empty' : a.path.endsWith('x') ? 'tsx' : 'ts' }))
    },
  }
  const r = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', jsx: 'automatic', plugins: [virtual], logLevel: 'silent' })
  return r.outputFiles[0].text
}

describe('which keys may go into an app', () => {
  it('accepts only keys that are meant to be public', () => {
    expect(isPublicKey('sb_publishable_abcdefghij1234')).toBe(true)
    expect(isPublicKey(jwt('anon'))).toBe(true)
    for (const bad of [jwt('service_role'), 'sb_secret_abcdefghij1234567890abcdef', 'sbp' + '_' + '0123456789012345678901234567890123456789', 'hello', 'a.b.c', '']) expect(isPublicKey(bad), bad).toBe(false)
  })
  it('changes nothing when the key or address is wrong', () => {
    const files = { 'src/App.tsx': f(app) }
    expect(addBookingScreens(files, { ...connection, key: jwt('service_role') })).toMatchObject({ ok: false })
    expect(addBookingScreens(files, { ...connection, url: 'https://evil.example.com' })).toMatchObject({ ok: false })
  })
})

describe('adding the booking screens', () => {
  const project = { 'src/App.tsx': f(app), 'src/main.tsx': f(main), 'src/index.css': f('body{}'), 'package.json': f('{"dependencies":{"react":"^18"}}') }

  it('puts a gate in front of the app and leaves the app’s own files alone', async () => {
    const r = added(project)
    expect(text(r.files, 'src/App.tsx')).toBe(app)
    expect(text(r.files, 'src/main.tsx')).toContain('<React.StrictMode><BookingGate><App /></BookingGate></React.StrictMode>')
    expect(JSON.parse(text(r.files, 'package.json')).dependencies).toMatchObject({ react: '^18', '@supabase/supabase-js': expect.any(String) })
    expect(r.changed.sort()).toEqual(['package.json', 'src/main.tsx', 'src/wyber-booking/BookingGate.tsx', 'src/wyber-booking/CustomerPage.tsx', 'src/wyber-booking/OwnerPage.tsx', 'src/wyber-booking/booking.css', 'src/wyber-booking/client.ts', 'src/wyber-booking/config.ts', 'src/wyber-booking/shared.tsx'])
    expect(hasBookingScreens(r.files)).toBe(true)
    expect(project['src/main.tsx'].content).toBe(main)
  })

  it('gives an app that still builds, with or without its own entry file', async () => {
    expect(await bundles(added(project).files, 'src/main.tsx')).toContain('create-payment')
    expect(await bundles(added({ 'src/App.tsx': f(app) }).files, 'src/main.tsx')).toContain('create-payment')
  })

  it('does not add a second gate when run again', () => {
    const twice = added(added(project).files)
    expect(text(twice.files, 'src/main.tsx').match(/<BookingGate>/g)).toHaveLength(1)
    expect(twice.changed).toEqual([])
  })

  it('writes only public values, safely quoted', () => {
    const r = added(project)
    expect(text(r.files, 'src/wyber-booking/config.ts')).toContain(JSON.stringify(connection.name))
    expect(scanForExposedSecrets(r.files as never).ok).toBe(true)
  })

  it('removes them again, leaving the app as it was', () => {
    const back = removeBookingScreens(added(project).files)
    expect(Object.keys(back).filter(p => p.includes('wyber-booking'))).toEqual([])
    expect(text(back, 'src/main.tsx')).toBe(main)
    expect(text(back, 'src/App.tsx')).toBe(app)
    expect(Object.keys(removeBookingScreens(added({ 'src/App.tsx': f(app), 'src/index.css': f('x') }).files)).sort()).toEqual(['src/App.tsx', 'src/index.css'])
  })

  it.each([
    ['an app that starts in an unusual way', { 'src/App.tsx': f(app), 'src/main.tsx': f("render(<App theme='dark' />)") }],
    ['a project with no React app', { 'index.html': f('<h1>x</h1>') }],
    ['a mobile app', { 'src/App.tsx': f("import { View } from 'react-native'\nexport default () => <View />") }],
    ['an unreadable package list', { 'src/App.tsx': f(app), 'package.json': f('{') }],
  ])('refuses %s', (_what, files) => {
    expect(addBookingScreens(files as ProjectFiles, connection)).toMatchObject({ ok: false })
  })
})

describe('what the screens may do', () => {
  const screens = CUSTOMER_TSX + OWNER_TSX

  it('never marks a booking paid or writes a price', () => {
    expect(screens).not.toMatch(/status:\s*'paid'/)
    expect(screens).not.toMatch(/record_payment|\.from\('invoices'\)\.(insert|update)|\.from\('bookings'\)\.update/)
    expect(CUSTOMER_TSX).toContain("insert({ service_id: serviceId, starts_at: start.toISOString(), customer_name: name.trim(), customer_phone: phone.trim() })")
  })

  it('refuses overlapping bookings in the database, and the screen says the time is taken', () => {
    expect(BOOKING_SCHEMA_SQL).toContain("b.starts_at < new.ends_at and b.ends_at > new.starts_at")
    expect(BOOKING_SCHEMA_SQL).toContain('pg_advisory_xact_lock')
    expect(BOOKING_SCHEMA_SQL).not.toMatch(/grant insert \([^)]*ends_at/)
    expect(CUSTOMER_TSX).toContain("error.code === '23P01'")
  })

  it('writes only columns the database lets a customer write', () => {
    expect(BOOKING_SCHEMA_SQL).toContain('grant insert (service_id, starts_at, customer_name, customer_phone) on public.bookings to authenticated;')
  })

  it('shows a customer only their own bookings, even when that customer is also the owner', () => {
    expect(CUSTOMER_TSX.match(/\.eq\('customer_id', me\)/g)).toHaveLength(2)
  })
})
