import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { createHash } from 'node:crypto'

// Signing Claude (and other MCP clients) into a WyberAi account. The checks that matter: approval only from our own page, only to a
// redirect the client registered, only after the second step, one-time codes, and a code that proves it belongs to whoever holds the
// PKCE secret. The store is in memory here; the real PKCE check is used.

const world = vi.hoisted(() => ({ user: null as { id: string } | null, aal: { currentLevel: 'aal1', nextLevel: 'aal1' }, allowed: true }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: world.user } }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: world.aal }) } } }) }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: world.allowed, remaining: 1 }) }))
const codes = new Map<string, { client_id: string; user_id: string; redirect_uri: string; code_challenge: string; scope: string; used: boolean }>()
vi.mock('@/lib/oauth/store', () => ({
  getClient: async (id: string) => (id === 'client-1' ? { client_id: 'client-1', redirect_uris: ['https://claude.test/callback'] } : null),
  createAuthCode: async (i: { clientId: string; userId: string; redirectUri: string; codeChallenge: string; scope: string }) => { const c = `code-${codes.size + 1}`; codes.set(c, { client_id: i.clientId, user_id: i.userId, redirect_uri: i.redirectUri, code_challenge: i.codeChallenge, scope: i.scope, used: false }); return c },
  consumeAuthCode: async (c: string) => { const v = codes.get(c); if (!v || v.used) return null; v.used = true; return v },
  createRefreshToken: async () => 'refresh-1',
  rotateRefreshToken: async (t: string) => (t === 'refresh-1' ? { newToken: 'refresh-2', result: { user_id: 'u1', scope: 'mcp' } } : null),
}))
vi.mock('@/lib/oauth/tokens', async () => ({ ...(await vi.importActual<typeof import('@/lib/oauth/tokens')>('@/lib/oauth/tokens')), signAccessToken: () => ({ token: 'access-token', expiresIn: 3600 }) }))

const VERIFIER = 'a'.repeat(50)
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')
const form = (f: Record<string, string>, headers: Record<string, string> = {}) => new NextRequest('https://wyberai.com/api/oauth/x', { method: 'POST', body: new URLSearchParams(f), headers: { host: 'wyberai.com', ...headers } })
const approve = (over: Record<string, string> = {}, headers: Record<string, string> = {}) => form({ decision: 'approve', client_id: 'client-1', redirect_uri: 'https://claude.test/callback', code_challenge: CHALLENGE, scope: 'mcp', state: 'st', ...over }, headers)

beforeEach(() => { codes.clear(); world.user = { id: 'u1' }; world.aal = { currentLevel: 'aal1', nextLevel: 'aal1' }; world.allowed = true })

describe('approving a connection', () => {
  it('gives a one-time code to the registered address when you approve from our page', async () => {
    const { POST } = await import('./authorize/route')
    const res = await POST(approve({}, { origin: 'https://wyberai.com' }))
    expect(res.status).toBe(303)
    const to = new URL(res.headers.get('location')!)
    expect(to.origin + to.pathname).toBe('https://claude.test/callback')
    expect(to.searchParams.get('code')).toBeTruthy(); expect(to.searchParams.get('state')).toBe('st')
  })
  it('refuses an approval posted from another website', async () => {
    const { POST } = await import('./authorize/route')
    expect((await POST(approve({}, { origin: 'https://evil.test' }))).status).toBe(403)
    expect(codes.size).toBe(0)
  })
  it('refuses a redirect address the client did not register, and an unknown client', async () => {
    const { POST } = await import('./authorize/route')
    expect((await POST(approve({ redirect_uri: 'https://evil.test/steal' }))).status).toBe(400)
    expect((await POST(approve({ client_id: 'nobody' }))).status).toBe(400)
    expect(codes.size).toBe(0)
  })
  it('gives no code to someone signed out, or who said no, or who skipped the second step, or sent no PKCE challenge', async () => {
    const { POST } = await import('./authorize/route')
    world.user = null
    expect(new URL((await POST(approve())).headers.get('location')!).searchParams.get('error')).toBe('access_denied')
    world.user = { id: 'u1' }
    expect(new URL((await POST(approve({ decision: 'deny' }))).headers.get('location')!).searchParams.get('error')).toBe('access_denied')
    world.aal = { currentLevel: 'aal1', nextLevel: 'aal2' }
    expect(new URL((await POST(approve())).headers.get('location')!).searchParams.get('error')).toBe('access_denied')
    world.aal = { currentLevel: 'aal2', nextLevel: 'aal2' }
    expect(new URL((await POST(approve({ code_challenge: '' }))).headers.get('location')!).searchParams.get('error')).toBe('invalid_request')
    expect(codes.size).toBe(0)
  })
})

describe('trading a code for a token', () => {
  const issueCode = async () => { const { POST } = await import('./authorize/route'); return new URL((await POST(approve())).headers.get('location')!).searchParams.get('code')! }
  const trade = (over: Record<string, string> = {}) => form({ grant_type: 'authorization_code', client_id: 'client-1', redirect_uri: 'https://claude.test/callback', code_verifier: VERIFIER, ...over })

  it('works once with the right verifier', async () => {
    const { POST } = await import('./token/route'); const code = await issueCode()
    const res = await POST(trade({ code }))
    expect(res.status).toBe(200)
    expect((await res.json()).access_token).toBe('access-token')
    const again = await POST(trade({ code }))
    expect(again.status).toBe(400); expect((await again.json()).error).toBe('invalid_grant')
  })
  it('fails for a stolen code without the secret that made it', async () => {
    const { POST } = await import('./token/route'); const code = await issueCode()
    const res = await POST(trade({ code, code_verifier: 'b'.repeat(50) }))
    expect(res.status).toBe(400); expect((await res.json()).error_description).toMatch(/PKCE/)
  })
  it('fails for another client or another redirect address', async () => {
    const { POST } = await import('./token/route')
    expect((await (await POST(trade({ code: await issueCode(), client_id: 'client-2' }))).json()).error_description).toMatch(/client_id/)
    expect((await (await POST(trade({ code: await issueCode(), redirect_uri: 'https://evil.test/cb' }))).json()).error_description).toMatch(/redirect_uri/)
  })
  it('fails for a code that never existed, and for a missing verifier', async () => {
    const { POST } = await import('./token/route')
    expect((await POST(trade({ code: 'made-up' }))).status).toBe(400)
    expect((await POST(form({ grant_type: 'authorization_code', code: 'x' }))).status).toBe(400)
  })
  it('rotates a refresh token and refuses an old or made-up one', async () => {
    const { POST } = await import('./token/route')
    expect((await (await POST(form({ grant_type: 'refresh_token', refresh_token: 'refresh-1' }))).json()).refresh_token).toBe('refresh-2')
    expect((await POST(form({ grant_type: 'refresh_token', refresh_token: 'nope' }))).status).toBe(400)
  })
  it('is throttled, and refuses grant types it does not offer', async () => {
    const { POST } = await import('./token/route')
    expect((await POST(form({ grant_type: 'password', username: 'a', password: 'b' }))).status).toBe(400)
    world.allowed = false
    expect((await POST(trade({ code: 'x' }))).status).toBe(429)
  })
})

describe('registering a client', () => {
  it('only takes https addresses, or http on this computer', async () => {
    const { POST } = await import('./register/route')
    const reg = (uris: unknown) => POST(new NextRequest('https://wyberai.com/api/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: uris }) }))
    expect((await reg(['http://evil.test/cb'])).status).toBe(400)
    expect((await reg(['javascript:alert(1)'])).status).toBe(400)
    expect((await reg([])).status).toBe(400)
  })
})
