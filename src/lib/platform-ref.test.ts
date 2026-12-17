import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isPlatformRef, platformRef } from './platform-ref'

// A signed token has three dot-separated parts; only the middle one (the claims) matters here. Built at run time so no key-shaped text is in the file.
const jwt = (claims: object) => ['h', Buffer.from(JSON.stringify(claims)).toString('base64url'), 's'].join('.')
const REF = 'abcdefghijklmnopqrst'

describe('which Supabase project is the platform’s own', () => {
  it('reads it from a supabase.co address', () => {
    expect(platformRef({ NEXT_PUBLIC_SUPABASE_URL: `https://${REF}.supabase.co` })).toBe(REF)
  })
  it('reads it from the public key when the platform is served from its own domain', () => {
    expect(platformRef({ NEXT_PUBLIC_SUPABASE_URL: 'https://api.example.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ iss: 'supabase', ref: REF, role: 'anon' }) })).toBe(REF)
  })
  it('is empty when it cannot be told, and a bad or odd key never invents one', () => {
    expect(platformRef({})).toBe('')
    expect(platformRef({ NEXT_PUBLIC_SUPABASE_ANON_KEY: 'not-a-token' })).toBe('')
    expect(platformRef({ NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: 'x' }) })).toBe('')
    expect(platformRef({ NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: '../../etc' }) })).toBe('')
  })
  it('matches only that project, and an unknown platform matches nothing', () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://api.example.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: REF }) }
    expect(isPlatformRef(REF, env)).toBe(true)
    expect(isPlatformRef('zzzzzzzzzzzzzzzzzzzz', env)).toBe(false)
    expect(isPlatformRef(REF, {})).toBe(false)
    expect(isPlatformRef('', env)).toBe(false)
    expect(isPlatformRef(null, env)).toBe(false)
  })
  it('every guard uses it, and none still matches the address by hand', () => {
    for (const f of ['src/app/api/connectors/supabase/apply-schema/route.ts', 'src/app/api/connectors/supabase/health/route.ts', 'src/app/api/connectors/supabase/projects/route.ts', 'src/app/api/connectors/supabase/booking-backend/route.ts', 'src/lib/rls-scan-project.ts']) {
      const s = readFileSync(f, 'utf8')
      expect(s, f).toContain("platform-ref'")
      expect(s, f).not.toMatch(/NEXT_PUBLIC_SUPABASE_URL \|\| ''\)\.match/)
    }
  })
})
