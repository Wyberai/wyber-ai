// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const seen: unknown[] = []
const told: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: async () => ({
    from: (name: string) => {
      const chain: Record<string, unknown> = {}
      const self = () => chain
      Object.assign(chain, {
        select: self, eq: self, lte: self, order: self,
        contains: (_c: string, v: unknown) => { seen.push(v); return chain },
        limit: async () => ({ data: name === 'social_studio' ? [{ project_id: 'p', cards: [{ id: 'c', status: 'approved', network: 'x', text: 't', at: '', due: new Date().toISOString().slice(0, 10) }] }] : [] }),
        maybeSingle: async () => ({ data: { name: 'Shop', user_id: 'u' } }),
      })
      return chain
    },
  }),
}))
vi.mock('@/lib/push', () => ({ notify: async (_a: unknown, _u: string, type: string) => { told.push(type) } }))

const run = async (secret: string) => (await import('./route')).GET(new NextRequest('https://x.test/a', { headers: { authorization: `Bearer ${secret}` } }))

describe('the daily competitor run', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('refuses a caller without the secret', async () => {
    vi.stubEnv('CRON_SECRET', 's')
    expect((await run('wrong')).status).toBe(401)
  })
  it('reminds the owner of a post planned for today, asking the database in JSON', async () => {
    vi.stubEnv('CRON_SECRET', 's'); vi.stubEnv('NEXT_PUBLIC_SOCIAL_STUDIO', 'on')
    expect((await (await run('s')).json()).reminded).toBe(1)
    expect(told).toEqual(['post_due'])
    expect(typeof seen[0]).toBe('string')
  })
})
