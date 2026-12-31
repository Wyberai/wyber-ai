import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  user: null as null | { email: string; email_confirmed_at: string; app_metadata: { providers: string[] } },
  amr: [] as { method: string }[],
  member: null as null | { name: string; role: string; active: boolean },
  signOut: vi.fn(),
  onboard: vi.fn(async () => ({ isFirstSignup: false })),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }), getClaims: async () => ({ data: { claims: { amr: state.amr } } }) } }),
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.member }) }) }) }) }),
}))
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { exchangeCodeForSession: async () => ({ data: { user: state.user }, error: null }), signOut: state.signOut } }),
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }) }))
vi.mock('@/lib/auth/onboard-user', () => ({ onboardUser: state.onboard }))
vi.mock('@/lib/supabase/keys', () => ({ publicSupabaseKey: () => 'key' }))

import { isOwnedEmail, isTestAddress, mayNotEmail } from '@/lib/crm/contact'
import { getDesk } from './server'
import { GET } from '@/app/auth/callback/route'

const staff = () => ({ email: 'Riya@wyberai.com', email_confirmed_at: '2026-12-30', app_metadata: { providers: ['google'] } })
const back = async (next: string) => (await GET(new Request(`https://wyberai.com/auth/callback?code=c&next=${next}`))).headers.get('location')

beforeEach(() => {
  state.user = staff()
  state.amr = [{ method: 'oauth' }]
  state.member = { name: 'Riya', role: 'sdr', active: true }
  state.signOut.mockClear()
  state.onboard.mockClear()
})

describe('who gets into the sales desk', () => {
  it('lets in someone on the team who signed in with Google', async () => {
    expect((await getDesk()).user).toEqual({ email: 'riya@wyberai.com', name: 'Riya', role: 'sdr' })
  })
  it('refuses an emailed code or password, even for someone on the team', async () => {
    state.amr = [{ method: 'otp' }]
    expect((await getDesk()).user).toBeNull()
    state.amr = [{ method: 'oauth' }]
    state.user!.app_metadata.providers = ['email']
    expect((await getDesk()).user).toBeNull()
  })
  it('refuses a Google account that was not added, or was switched off', async () => {
    state.member = null
    expect((await getDesk()).user).toBeNull()
    state.member = { name: 'Riya', role: 'sdr', active: false }
    expect((await getDesk()).user).toBeNull()
  })
})

describe('coming back from Google', () => {
  it('takes staff to the desk without treating them as a new customer', async () => {
    expect(await back('/desk')).toBe('https://wyberai.com/desk')
    expect(state.onboard).not.toHaveBeenCalled()
    expect(state.signOut).not.toHaveBeenCalled()
  })
  it('signs a stranger straight out', async () => {
    state.member = null
    expect(await back('/desk')).toBe('https://wyberai.com/desk/login?error=not_invited')
    expect(state.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(state.onboard).not.toHaveBeenCalled()
  })
  it('still onboards customers signing in elsewhere', async () => {
    await back('/dashboard')
    expect(state.onboard).toHaveBeenCalled()
  })
})

describe('test addresses on our own domains', () => {
  it('counts a listed sendkar.shop address as a test address, and never emails an unlisted one', () => {
    vi.stubEnv('DESK_TEST_EMAILS', 'hello@sendkar.shop')
    expect(isTestAddress('Hello@sendkar.shop')).toBe(true)
    expect(mayNotEmail('hello@sendkar.shop')).toBeNull()
    expect(mayNotEmail('other@sendkar.shop')).toBe('That is one of our own addresses')
    expect(isOwnedEmail('someone@notsendkar.shop')).toBe(false)
    vi.unstubAllEnvs()
  })
})
