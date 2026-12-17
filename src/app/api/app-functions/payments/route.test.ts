import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

let userId = 'collab'
const upserts: unknown[] = []
let vault: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: userId } } }) } }),
  createAdminClient: async () => ({
    from: (t: string) => {
      const q: Record<string, unknown> = {}
      q.select = () => q; q.eq = () => q; q.in = () => q
      q.maybeSingle = async () => ({ data: t === 'projects' ? { id: 'p', user_id: 'owner', files: {}, project_type: 'webapp' } : null })
      q.upsert = (row: unknown) => { upserts.push(row); return Promise.resolve({ error: null }) }
      q.update = () => ({ eq: async () => ({ error: null }) })
      if (t === 'user_secrets') q.then = (res: (v: unknown) => unknown) => res({ data: vault.map(name => ({ name })) })
      return q
    },
  }),
}))
vi.mock('@/lib/secrets-crypto', () => ({ encrypt: (v: string) => `enc:${v}` }))
vi.mock('@/lib/app-functions/providers', async () => ({ ...(await vi.importActual<object>('@/lib/app-functions/providers')), checkKeys: async () => 'yes' }))

const body = { projectId: 'p', provider: 'stripe', currency: 'USD', items: { pro: { name: 'Pro', amount: 2900 } }, secrets: { PAY_STRIPE_SECRET_KEY: 'sk_test_abc' } }
const post = (b: unknown) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/app-functions/payments', { method: 'POST', body: JSON.stringify(b) })))
const original = process.env.NEXT_PUBLIC_APP_FUNCTIONS
beforeEach(() => { process.env.NEXT_PUBLIC_APP_FUNCTIONS = 'on'; userId = 'collab'; upserts.length = 0; vault = [] })
afterEach(() => { if (original === undefined) delete process.env.NEXT_PUBLIC_APP_FUNCTIONS; else process.env.NEXT_PUBLIC_APP_FUNCTIONS = original })

describe('connecting payments', () => {
  it('only the project owner can set the keys, not a collaborator who can edit the app', async () => {
    expect((await post(body)).status).toBe(404)
    expect(upserts).toEqual([])
  })
  it('the owner saves the keys encrypted in the vault, and gets the webhook address back', async () => {
    userId = 'owner'
    const r = await post(body)
    expect(r.status).toBe(200)
    expect(upserts).toEqual([expect.objectContaining({ user_id: 'owner', name: 'PAY_STRIPE_SECRET_KEY', value_encrypted: 'enc:sk_test_abc' })])
    const j = await r.json()
    expect(j.webhookUrl).toBe('https://wyberai.com/api/app-fn/webhook/stripe/p')
    expect(JSON.stringify(j)).not.toContain('sk_test_abc')
  })
  it('refuses a price list that is not valid, before touching any key', async () => {
    userId = 'owner'
    expect((await post({ ...body, items: { pro: { name: 'Pro', amount: 12.5 } } })).status).toBe(400)
    expect(upserts).toEqual([])
  })

  it('prices can change without typing the keys again when they are already saved', async () => {
    userId = 'owner'; vault = ['PAY_STRIPE_SECRET_KEY']
    const { secrets: _s, ...noKeys } = body
    const r = await post(noKeys)
    expect(r.status).toBe(200)
    expect(upserts).toEqual([])
  })
  it('asks for the keys when none are typed and none are saved', async () => {
    userId = 'owner'
    const { secrets: _s, ...noKeys } = body
    const r = await post(noKeys)
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('Add your payment keys first.')
  })
})
