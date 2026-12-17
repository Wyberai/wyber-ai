import { describe, it, expect } from 'vitest'
import { redactSecrets, redactDeep, isSecretFileName } from './redact-secrets'
import { publicConnector, isPrivateSupabaseKey } from './public-connector'

// Built from parts so no scanner mistakes these made-up values for real keys.
const rand = 'a1B2c3D4e5F6g7H8i9J0kLmN'
const keys = {
  stripeLive: 'sk_' + 'live_' + rand,
  stripeTest: 'sk_' + 'test_' + rand,
  anthropic: 'sk-' + 'ant-api03-' + rand,
  openai: 'sk-' + 'proj-' + rand,
  webhook: 'whsec_' + rand + 'xyz',
  google: 'AIza' + 'Sy0123456789abcdefghijklmnopqrstuvw',
  postgres: 'postgresql://admin:Pa55word99@db.host.com:5432/app',
}
const jwt = (role: string) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ iss: 'supabase', role })).toString('base64url'), 'sigsigsig123'].join('.')

describe('hiding keys in typed text', () => {
  it.each(Object.entries(keys))('hides a %s key', (_n, key) => {
    const r = redactSecrets(`use this ${key} for payments`)
    expect(r.text).not.toContain(key)
    expect(r.text).toContain('[hidden:')
    expect(r.found.length).toBeGreaterThan(0)
  })
  it('hides a key introduced in words, even with no known shape', () => {
    for (const s of ['my razorpay secret is Xk29dLmQ81ZpTr55', 'API_KEY=Xk29dLmQ81ZpTr55', 'password: Hunter2Hunter2']) {
      expect(redactSecrets(s).text).not.toMatch(/Xk29dLmQ81ZpTr55|Hunter2Hunter2/)
    }
  })
  it('hides every copy, not just the first', () => {
    expect(redactSecrets(`${keys.stripeLive} and ${keys.stripeLive}`).text).not.toContain(keys.stripeLive)
  })
  it('hides a whole private key block', () => {
    const r = redactSecrets('-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg\n-----END PRIVATE KEY-----')
    expect(r.text).not.toContain('MIIEvQIBADANBg')
  })
  it('leaves ordinary requests and placeholders alone', () => {
    for (const s of ['Add a password reset page', 'The secret of our success is quality', 'token: required', 'Use sk-proj-your-key-here as the example', 'API key = process.env.STRIPE_KEY', 'password is stored by Supabase']) {
      expect(redactSecrets(s)).toEqual({ text: s, found: [] })
    }
  })
  it('cleans chat history without changing its shape', () => {
    const out = redactDeep([{ role: 'user', content: keys.stripeLive }])
    expect(out[0].role).toBe('user')
    expect(out[0].content).not.toContain(keys.stripeLive)
  })
  it('knows which files must never be uploaded', () => {
    for (const n of ['.env', '.env.local', 'server.pem', 'id_rsa', 'service-account-prod.json']) expect(isSecretFileName(n)).toBe(true)
    for (const n of ['notes.txt', 'environment.md', 'keyboard.png']) expect(isSecretFileName(n)).toBe(false)
  })
})

describe('what a saved connection sends to the browser', () => {
  const row = (service: string, config: Record<string, unknown> = {}) => ({ id: '1', project_id: 'p', service, api_key: 'enc', config })
  it('never sends back a key for anything but the public Supabase key', () => {
    for (const s of ['supabase-oauth', 'cloud-database', 'stripe', 'openai']) {
      const out = publicConnector(row(s, { refresh_token: 'r', url: 'postgres://x' }), () => 'topsecret')
      expect(out.api_key).toBeNull()
      expect(out.config).toEqual({})
    }
  })
  it('sends the anon key, which is public by design', () => {
    const out = publicConnector(row('supabase', { url: 'https://a.supabase.co', refresh_token: 'r' }), () => jwt('anon'))
    expect(out.api_key).toBe(jwt('anon'))
    expect(JSON.stringify(out)).not.toContain('refresh_token')
  })
  it('holds back a service role or secret key saved in that place', () => {
    expect(publicConnector(row('supabase'), () => jwt('service_role')).api_key).toBeNull()
    expect(isPrivateSupabaseKey('sb_secret_abc')).toBe(true)
    expect(isPrivateSupabaseKey('sb_publishable_abc')).toBe(false)
  })
})
