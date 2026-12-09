import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { framePage } from '@/lib/rnw-preview/share-page'
import { GET as composioCallback } from './composio/callback/route'
import { GET as customDomain } from './serve-custom-domain/route'

// Pages made by customers, and values taken from a link, must never run with a visitor's WyberAi sign-in.
describe('customer code is kept away from wyberai.com', () => {
  it('the shared phone preview runs the app in a frame without our origin', () => {
    const html = framePage({ name: 'x', inner: '<html><head></head><body><script>1</script></body></html>' })
    const sandbox = html.match(/<iframe[^>]*sandbox="([^"]*)"/)?.[1] ?? ''
    expect(sandbox).toContain('allow-scripts')
    expect(sandbox).not.toContain('allow-same-origin')
  })
  it('a custom-domain page is never served on our own hosts, whatever the query says', async () => {
    for (const host of ['wyberai.com', 'www.wyberai.com', 'x.vercel.app', 'localhost']) {
      const res = await customDomain(new NextRequest(`https://${host}/api/serve-custom-domain?domain=evil.example.com`, { headers: { host } }))
      expect(res.status).toBe(404)
    }
  })
  it('a sign-in return link cannot add its own script', async () => {
    const evil = encodeURIComponent('</script><script>alert(1)</script>')
    const html = await (await composioCallback(new NextRequest(`https://wyberai.com/api/composio/callback?toolkit=${evil}&connectionId=${evil}`))).text()
    expect(html).not.toContain('<script>alert(1)')
    expect(html.match(/<\/script>/g)).toHaveLength(1)
  })
  it('the guard on credits and plan covers both money columns', () => {
    const sql = readFileSync('supabase/migrations/20261207120000_protect_money_columns.sql', 'utf8')
    expect(sql).toContain("'credits', 'plan'")
    expect(sql).toContain('before insert or update or delete on public.profiles')
  })
})
