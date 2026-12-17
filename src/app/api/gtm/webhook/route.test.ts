import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const touched: string[] = []
let user: { id: string } | null = { id: 'u1' }

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createServiceClient: () => ({
    from: (table: string) => {
      touched.push(table)
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { id: 'x' } }) }
      return q
    },
  }),
}))

import { GET, POST } from './route'

const post = (url: string) => POST(new NextRequest(url, { method: 'POST', body: JSON.stringify({}) }))

beforeEach(() => { touched.length = 0; user = { id: 'u1' }; process.env.MCP_INTERNAL_SECRET = 'test-secret'; process.env.NEXT_PUBLIC_APP_URL = 'https://wyberai.com' })

describe('outreach webhook', () => {
  it('refuses a call with no signature before reading or writing anything', async () => {
    expect((await post('https://wyberai.com/api/gtm/webhook?provider=instantly&user=u1')).status).toBe(401)
    expect(touched).toEqual([])
  })
  it('accepts the address made for that user and provider, and only that one', async () => {
    const { urls } = await (await GET(new NextRequest('https://wyberai.com/api/gtm/webhook'))).json()
    expect((await post(urls.instantly)).status).toBe(200)
    expect((await post(urls.instantly.replace('user=u1', 'user=u2'))).status).toBe(401)
    expect((await post(urls.instantly.replace('provider=instantly', 'provider=smartlead'))).status).toBe(401)
  })
  it('gives no address to someone who is not signed in', async () => {
    user = null
    expect((await GET(new NextRequest('https://wyberai.com/api/gtm/webhook'))).status).toBe(401)
  })
  it('accepts nothing when the server has no secret to sign with', async () => {
    delete process.env.MCP_INTERNAL_SECRET
    delete process.env.CRON_SECRET
    expect((await post('https://wyberai.com/api/gtm/webhook?provider=instantly&user=u1&sig=abc')).status).toBe(401)
  })
})
