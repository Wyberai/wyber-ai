import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { authAddressChange, CONFIRMED_PAGE } from './auth-address'
import { hasSignIn } from './has-sign-in'

const LIVE = 'https://wyberai.com/app/pune-tiffin'

describe('where sign-up email links lead', () => {
  it('never leaves a new project pointing at localhost', () => {
    expect(authAddressChange({ site_url: 'http://localhost:3000' }, null).siteUrl).toBe(CONFIRMED_PAGE)
    expect(authAddressChange({ site_url: 'http://localhost:3000' }, LIVE).siteUrl).toBe(LIVE)
    expect(authAddressChange({}, null).siteUrl).toBe(CONFIRMED_PAGE)
  })
  it('moves to the app when it is published, and stays there on a later connect', () => {
    expect(authAddressChange({ site_url: CONFIRMED_PAGE }, LIVE).siteUrl).toBe(LIVE)
    expect(authAddressChange({ site_url: LIVE }, null).siteUrl).toBe(LIVE)
  })
  it("keeps an owner's own address and every address already allowed", () => {
    const out = authAddressChange({ site_url: 'https://myshop.in', uri_allow_list: 'https://myshop.in/**,myapp://login' }, LIVE)
    expect(out.siteUrl).toBe('https://myshop.in')
    expect(out.allowList).toEqual(['https://myshop.in/**', 'myapp://login', LIVE, `${LIVE}/**`])
  })
  it('is set when a database is connected and waited for at publish', () => {
    expect(readFileSync('src/app/api/connectors/supabase/projects/route.ts', 'utf8')).toContain('await syncSupabaseAuthUrl(')
    expect(readFileSync('src/app/api/publish/route.ts', 'utf8')).toContain('signInWarning')
  })
  it('keeps trackers off the page the link lands on', () => {
    expect(readFileSync('src/components/shared/PlatformChrome.tsx', 'utf8')).toContain("'/email-confirmed'")
  })
})

describe('an app that already has sign-in', () => {
  it('is recognised from the added login or from its own code', () => {
    expect(hasSignIn({ 'src/wyber-login/LoginGate.tsx': { content: '' }, 'src/main.tsx': { content: "import LoginGate from './wyber-login/LoginGate'" } })).toBe(true)
    // Files left behind and not used are not sign-in.
    expect(hasSignIn({ 'src/wyber-login/LoginGate.tsx': { content: '' }, 'src/main.tsx': { content: '<App />' } })).toBe(false)
    expect(hasSignIn({ 'src/components/AuthScreen.tsx': { content: 'await supabase.auth.signUp({ email, password })' } })).toBe(true)
    expect(hasSignIn({ 'src/App.tsx': { content: 'export default () => <button>Sign in</button>' } })).toBe(false)
  })
  it('is not offered sign-in again', () => {
    expect(readFileSync('src/components/editor/SupabaseConnector.tsx', 'utf8')).toContain('hasSignIn(')
    expect(readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')).toContain('hasSignIn(')
  })
})
