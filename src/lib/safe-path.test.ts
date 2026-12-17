import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import { NextRequest } from 'next/server'
import { safeReturnPath } from './safe-path'

vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {} }) }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { exchangeCodeForSession: async () => ({ data: { user: { id: 'u' } }, error: null }) } }) }))
let asked: string[] = []
vi.mock('@/lib/auth/onboard-user', () => ({ onboardUser: async ({ next }: { next: string }) => { asked.push(next); return { isFirstSignup: false } } }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) } }),
  createServiceClient: () => ({ from: () => ({ insert: () => ({ then: () => {} }) }) }),
}))
beforeEach(() => { asked = [] })

// Each of these has taken a browser to another site from at least one common way of building a redirect.
const OFF_SITE = [
  '@evil.test', '.evil.test', ':8080@evil.test', '//evil.test', '///evil.test', '/\\evil.test', '\\\\evil.test', '/\t/evil.test', '/\n/evil.test',
  '/..//evil.test', '/./..//evil.test', 'https://evil.test', 'HTTP:evil.test', 'javascript:alert(1)', 'data:text/html,x', ' /dashboard', 'dashboard', '',
]

describe('safeReturnPath', () => {
  it.each(OFF_SITE)('refuses %j', value => expect(safeReturnPath(value)).toBe('/dashboard'))
  it.each([undefined, null, 5, ['/a'], {}])('refuses a non-string %j', value => expect(safeReturnPath(value)).toBe('/dashboard'))
  it.each(['/', '/dashboard', '/dashboard?signup=1&q=a%20b', '/project/abc-123?github=connected', '/pricing#plans', '/oauth/authorize?client_id=x&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb', '/a@b'])(
    'keeps our own path %j', value => expect(safeReturnPath(value)).toBe(value))
  it('whatever it returns stays on our site, including encoded tricks', () => {
    for (const value of [...OFF_SITE, '/%2F%2Fevil.test', '/%5Cevil.test', '/%09/evil.test', '/@evil.test']) {
      expect(new URL(`https://wyberai.com${safeReturnPath(value)}`).host).toBe('wyberai.com')
      expect(new URL(safeReturnPath(value), 'https://wyberai.com').host).toBe('wyberai.com')
    }
  })
})

describe('sign-in and tracking links stay on our site', () => {
  const host = (res: Response) => new URL(res.headers.get('location')!).host
  it.each(OFF_SITE)('sign-in return with next=%j', async next => {
    const { GET } = await import('@/app/auth/callback/route')
    const res = await GET(new Request(`https://wyberai.com/auth/callback?code=c&next=${encodeURIComponent(next)}`))
    expect(host(res)).toBe('wyberai.com')
    expect(asked).toEqual(['/dashboard'])
  })
  it('sign-in still goes where it was headed', async () => {
    const { GET } = await import('@/app/auth/callback/route')
    const res = await GET(new Request('https://wyberai.com/auth/callback?code=c&next=%2Fproject%2Fp1%3Ftab%3Dcode'))
    expect(res.headers.get('location')).toBe('https://wyberai.com/project/p1?tab=code')
  })
  it('the typed-code path answers only with our own path', async () => {
    const { POST } = await import('@/app/api/auth/complete-otp/route')
    const send = async (next: unknown) => (await (await POST(new NextRequest('https://wyberai.com/api/auth/complete-otp', { method: 'POST', body: JSON.stringify({ next }) }))).json()).next
    expect(await send('//evil.test')).toBe('/dashboard')
    expect(await send('https://evil.test')).toBe('/dashboard')
    expect(await send('/credits')).toBe('/credits')
  })
  it.each(OFF_SITE)('/go with dest=%j', async dest => {
    const { GET } = await import('@/app/go/route')
    expect(host(await GET(new NextRequest(`https://wyberai.com/go?dest=${encodeURIComponent(dest)}`)))).toBe('wyberai.com')
  })
  it('every place that reads a return address from the address bar checks it', () => {
    expect(fs.readFileSync('src/app/mfa/page.tsx', 'utf8')).toContain("safeReturnPath(params.get('next'))")
    expect(fs.readFileSync('src/components/signal/AuthForm.tsx', 'utf8')).toContain("safeReturnPath(new URLSearchParams(window.location.search).get('next'))")
  })
})
